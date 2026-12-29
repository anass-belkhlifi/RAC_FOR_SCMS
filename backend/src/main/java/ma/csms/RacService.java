package ma.csms;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Duration;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

@Service
class RacService {
    private final RestClient rac;
    private final JdbcClient db;
    private final String expectedProvider;

    RacService(JdbcClient db, @Value("${rac.url}") String url,
               @Value("${RAC_PORTAL_MODE:groq}") String mode) {
        this.db = db;
        expectedProvider = "offline".equals(mode) ? "rules" : "groq";
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(2));
        // Groq's configured timeout is 120s. Allow time for retrieval and serialization.
        factory.setReadTimeout(Duration.ofSeconds(140));
        rac = RestClient.builder().baseUrl(url).requestFactory(factory).build();
    }

    JsonNode ontology() {
        return rac.get().uri("/ontology").retrieve().body(JsonNode.class);
    }

    record Route(String administration, String service, String complaint_type) {
        boolean allowed(JsonNode ontology) {
            if (administration == null || service == null || complaint_type == null || ontology == null)
                return false;
            var types = ontology.path(administration).path(service);
            if (types.isArray()) {
                for (var type : types) if (complaint_type.equals(type.textValue())) return true;
            }
            return false;
        }
    }

    record Task(long id, String description, int attempts) {}

    // One atomic lease per worker. Expired leases become available again after a restart.
    @Scheduled(fixedDelay = 1000)
    void classifyNext() {
        db.sql("""
            update complaints set retry_at=now()+interval '5 minutes', attempts=attempts+1
            where id=(select id from complaints where status='PENDING' and retry_at <= now()
                      order by retry_at, id limit 1 for update skip locked)
            returning id, description, attempts
            """).query(Task.class).optional().ifPresent(this::classify);
    }

    void classify(Task task) {
        JsonNode result;
        try {
            result = rac.post().uri("/classify").body(Map.of("text",task.description))
                .retrieve().body(JsonNode.class);
            if (result == null || !result.path("decision").isObject()
                    || !expectedProvider.equals(result.path("classifier").path("provider").asText())) {
                defer(task);
                return;
            }
            var decision = result.path("decision");
            Route route = new Route(decision.path("administration").textValue(),
                decision.path("service").textValue(), decision.path("complaint_type").textValue());
            boolean accepted = "accepted".equals(decision.path("status").textValue())
                && result.path("valid_ontology").isBoolean() && result.path("valid_ontology").booleanValue()
                && route.allowed(ontology());
            // Discard raw retrieved texts, which may belong to other citizens.
            var summary = Map.of("route",route, "confidence",decision.path("confidence").asDouble(),
                                 "classifier",result.path("classifier"));
            String prediction = new com.fasterxml.jackson.databind.ObjectMapper().valueToTree(summary).toString();
            if (accepted) {
                db.sql("""
                    update complaints set status='ROUTED', prediction=?::jsonb, administration=?,
                    service=?, complaint_type=?, routed_at=now(), retry_at=null
                    where id=? and status='PENDING' and attempts=?
                    """).params(prediction, route.administration,route.service,route.complaint_type,
                                 task.id, task.attempts).update();
            } else {
                db.sql("""
                    update complaints set status='REVIEW', prediction=?::jsonb, retry_at=null
                    where id=? and status='PENDING' and attempts=?
                    """).params(prediction,task.id,task.attempts).update();
            }
        } catch (org.springframework.web.client.RestClientException e) {
            defer(task);
        }
    }

    private void defer(Task task) {
        db.sql("""
            update complaints set status=case when attempts>=3 then 'REVIEW' else 'PENDING' end,
            retry_at=now()+interval '30 seconds'
            where id=? and status='PENDING' and attempts=?
            """).params(task.id,task.attempts).update();
    }
}
