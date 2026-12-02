package com.planora.bugassistant.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "github")
public record GitHubProperties(
        String token,
        String readToken,
        List<String> allowedRepositories,
        String baseUrl,
        int timeoutSeconds
) {
}
