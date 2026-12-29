package ma.csms;

import static ma.csms.Accounts.field;
import java.security.Principal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class Complaints {
    final JdbcClient db;

    Complaints(JdbcClient db) {
        this.db = db;
    }

    record Submission(UUID requestId, String subject, String description, String city) {}
    record Dossier(long id, String subject, String description, String city, String status,
                   OffsetDateTime createdAt, OffsetDateTime routedAt, String administration,
                   String service, String complaintType, String provider, String model, String prediction) {}

    static final String FIELDS = """
        id,subject,description,city,status,created_at,routed_at,administration,service,complaint_type,
        prediction->'classifier'->>'provider' as provider, prediction->'classifier'->>'model' as model
        """;
    static final String PUBLIC_FIELDS = FIELDS + ",null::text as prediction";

    @PostMapping("/reclamations")
    Dossier create(@RequestBody Submission form, Principal actor) {
        if (form.requestId == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String subject = field(form.subject,140);
        String description = field(form.description,20000);
        String city = field(form.city,100);
        db.sql("""
            insert into complaints(owner,request_id,subject,description,city) values (?,?,?,?,?)
            on conflict(owner,request_id) do nothing
            """).params(actor.getName(),form.requestId,subject,description,city).update();
        var item = db.sql("select "+PUBLIC_FIELDS+" from complaints where owner=? and request_id=?")
            .params(actor.getName(),form.requestId).query(Dossier.class).single();
        if (!subject.equals(item.subject) || !description.equals(item.description) || !city.equals(item.city))
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        return item;
    }

    @GetMapping("/reclamations")
    List<Dossier> list(Principal actor) {
        return db.sql("select "+PUBLIC_FIELDS+" from complaints where owner=? order by id desc")
            .param(actor.getName()).query(Dossier.class).list();
    }

    @GetMapping("/reclamations/{id}")
    Dossier detail(@PathVariable long id, Principal actor) {
        return db.sql("select "+PUBLIC_FIELDS+" from complaints where id=? and owner=?")
            .params(id,actor.getName()).query(Dossier.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

}
