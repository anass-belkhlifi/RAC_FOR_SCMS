package ma.csms;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
public class Application {
    // Only one worker is required when two local API instances share the same queue.
    @Configuration(proxyBeanMethods = false)
    @ConditionalOnProperty(name = "rac.worker.enabled", matchIfMissing = true)
    @EnableScheduling
    static class WorkerScheduling {}

    public static void main(String[] args) {
        SpringApplication.run(Application.class, args);
    }
}
