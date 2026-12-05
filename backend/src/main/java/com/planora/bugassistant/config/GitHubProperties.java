package com.planora.bugassistant.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

@ConfigurationProperties(prefix = "github")
public record GitHubProperties(
        String token,
        String readToken,
        List<String> allowedRepositories,
        String baseUrl,
        int timeoutSeconds,
        int readConcurrency
) {
    @ConstructorBinding
    public GitHubProperties(
            String token,
            String readToken,
            List<String> allowedRepositories,
            String baseUrl,
            int timeoutSeconds,
            int readConcurrency
    ) {
        this.token = token;
        this.readToken = readToken;
        this.allowedRepositories = allowedRepositories;
        this.baseUrl = baseUrl;
        this.timeoutSeconds = timeoutSeconds;
        this.readConcurrency = readConcurrency;
    }

    public GitHubProperties(
            String token,
            String readToken,
            List<String> allowedRepositories,
            String baseUrl,
            int timeoutSeconds
    ) {
        this(token, readToken, allowedRepositories, baseUrl, timeoutSeconds, 1);
    }
}
