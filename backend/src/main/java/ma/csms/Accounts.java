package ma.csms;

import java.security.Principal;
import java.util.Locale;
import org.springframework.context.annotation.Bean;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class Accounts {
    private final JdbcClient db;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);

    Accounts(JdbcClient db) { this.db = db; }

    @Bean
    UserDetailsService users() {
        return login -> db.sql("select * from accounts where email = ?")
            .param(login.strip().toLowerCase(Locale.ROOT))
            .query((rs, n) -> User.withUsername(rs.getString("email"))
                .password("{bcrypt}" + rs.getString("password_hash"))
                .roles(rs.getString("role")).build())
            .optional().orElseThrow(() -> new UsernameNotFoundException("Unknown account"));
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/session", "/api/register", "/error").permitAll()
                .requestMatchers("/api/review/**").hasRole("REVIEWER")
                .requestMatchers("/api/reclamations/**").hasRole("CITIZEN")
                .anyRequest().denyAll())
            .requestCache(c -> c.disable())
            .exceptionHandling(e -> e.authenticationEntryPoint((req,res,ex) -> res.setStatus(401)))
            .formLogin(f -> f.loginProcessingUrl("/api/login")
                .successHandler((req,res,auth) -> res.setStatus(204))
                .failureHandler((req,res,ex) -> res.setStatus(401)).permitAll())
            .logout(l -> l.logoutUrl("/api/logout").logoutSuccessHandler((req,res,auth) -> res.setStatus(204)))
            .build();
    }

    record Profile(String name, String email, String role) {}
    record Session(String token, Profile account) {}

    @GetMapping("/api/session")
    Session session(CsrfToken token, Principal actor) {
        var profile = actor == null ? null : db.sql("select name,email,role from accounts where email=?")
            .param(actor.getName()).query(Profile.class).single();
        return new Session(token.getToken(), profile);
    }

    record Registration(String name, String email, String password) {}

    @PostMapping("/api/register")
    @ResponseStatus(HttpStatus.CREATED)
    void register(@RequestBody Registration input) {
        String email = field(input.email,254).toLowerCase(Locale.ROOT);
        String name = field(input.name,100);
        if (!email.matches("[^\\s@]+@[^\\s@]+\\.[^\\s@]+") || input.password == null ||
            input.password.isBlank() || input.password.length() < 10 ||
            input.password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        try {
            db.sql("insert into accounts (email,name,password_hash) values (?,?,?)")
                .params(email,name,encoder.encode(input.password)).update();
        } catch (DuplicateKeyException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }

    static String field(String value, int max) {
        if (value == null || value.isBlank() || value.length() > max || value.indexOf(0) >= 0)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return value.strip();
    }
}
