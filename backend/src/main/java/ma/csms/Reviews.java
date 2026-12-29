package ma.csms;

import com.fasterxml.jackson.databind.JsonNode;
import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import static ma.csms.Accounts.field;
import static ma.csms.Complaints.Dossier;
import static ma.csms.Complaints.FIELDS;

@RestController
@RequestMapping("/api/review")
class Reviews {
    private final JdbcClient db;
    private final RacService rac;

    Reviews(JdbcClient db, RacService rac) {
        this.db = db;
        this.rac = rac;
    }

    // Existing queue endpoint for clients that only handle uncertain predictions.
    @GetMapping
    List<Dossier> queue() {
        return db.sql("select "+FIELDS+", prediction::text from complaints where status='REVIEW' order by id")
            .query(Dossier.class).list();
    }

    record Counts(long total, long review, long automatic, long history) {}
    record Summary(long id, String subject, String city, String status, OffsetDateTime occurredAt,
                   String administration, String service, String complaintType, boolean manual,
                   String actor, String action, int revision) {}
    record Dashboard(Counts counts, List<Summary> rows, long matches, long page, int pageSize) {}
    record Event(int revision, OffsetDateTime reviewedAt, String actor, String note,
                 String previousRoute, String chosenRoute, String action) {}
    record Case(Dossier dossier, List<Event> events) {}
    record Review(RacService.Route route, String note, Integer revision) {}

    private static final String ACTION = """
        case when previous_route is null then 'MANUAL'
             when chosen_route=previous_route then 'VALIDATED'
             else 'CORRECTED' end as action
        """;
    private static final int PAGE_SIZE = 10;

    @GetMapping("/dashboard")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Dashboard dashboard(@RequestParam(defaultValue="all") String tab,
                               @RequestParam(defaultValue="") String q,
                               @RequestParam(defaultValue="1") long page) {
        if (q.length() > 200) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String scope = switch (tab) {
            case "all" -> " from complaints c where true ";
            case "review" -> " from complaints c where c.status='REVIEW' ";
            case "auto" -> " from complaints c where c.status='ROUTED' and c.reviewer is null ";
            case "history" -> " from complaints c join review_events e on c.id=e.complaint_id where true ";
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        };
        var counts = db.sql("""
            select count(*) as total, count(*) filter(where status='REVIEW') as review,
                   count(*) filter(where status='ROUTED' and reviewer is null) as automatic,
                   (select count(*) from review_events) as history
            from complaints
            """).query(Counts.class).single();
        String filter = scope + """
            and strpos(lower(concat_ws(' ', 'RAC-' || lpad(c.id::text, greatest(6,length(c.id::text)), '0'),
                c.subject, c.city)),lower(?)) > 0
            """;
        String search = q.strip();
        long matches = db.sql("select count(*)" + filter).param(search).query(Long.class).single();
        long current = Math.max(1, Math.min(page, (matches + PAGE_SIZE - 1) / PAGE_SIZE));
        boolean history = tab.equals("history");
        String columns = history ? """
            e.reviewed_at as occurred_at, chosen_route->>'administration' as administration,
            chosen_route->>'service' as service, chosen_route->>'complaint_type' as complaint_type,
            true as manual, e.actor, e.revision,
            """ + ACTION : """
            c.created_at as occurred_at, c.administration, c.service, c.complaint_type,
            c.reviewer is not null as manual, null::text as actor, null::text as action,
            c.review_version as revision
            """;
        String order = tab.equals("review") ? " order by c.id asc " : " order by occurred_at desc, c.id desc ";
        var rows = db.sql("select c.id,c.subject,c.city,c.status, " + columns + filter + order + " limit ? offset ?")
            .params(search, PAGE_SIZE, (current-1)*PAGE_SIZE).query(Summary.class).list();
        return new Dashboard(counts, rows, matches, current, PAGE_SIZE);
    }

    @GetMapping("/{id}")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Case detail(@PathVariable long id) {
        var dossier = db.sql("select "+FIELDS+", prediction::text from complaints where id=?")
            .param(id).query(Dossier.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        var events = db.sql("""
            select revision, reviewed_at, actor, note, previous_route::text, chosen_route::text,
            """ + ACTION + " from review_events where complaint_id=? order by revision desc")
            .param(id).query(Event.class).list();
        return new Case(dossier, events);
    }

    @GetMapping("/ontology")
    JsonNode ontology() {
        try {
            var data = rac.ontology();
            if (data != null && data.isObject()) return data;
        } catch (RestClientException ignored) { }
        throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE);
    }

    @PostMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void route(@PathVariable long id, @RequestBody Review review, Principal actor) {
        String note = field(review.note,500);
        var r = review.route;
        if (r == null || !r.allowed(ontology())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        // Legacy requests without a version can only validate a pending review.
        int count = db.sql("""
            update complaints set administration=?, service=?, complaint_type=?, reviewer=?,
                review_note=?, routed_at=now(), status='ROUTED'
            where id=? and review_version=? and (status='REVIEW' or
                (status='ROUTED' and ? and (administration,service,complaint_type) is distinct from (?,?,?)))
            """).params(r.administration(),r.service(),r.complaint_type(),actor.getName(),note,
                        id,review.revision == null ? 0 : review.revision,review.revision != null,
                        r.administration(),r.service(),r.complaint_type()).update();
        if (count != 1) throw new ResponseStatusException(HttpStatus.CONFLICT);
    }
}
