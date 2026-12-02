package com.planora.bugassistant.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.hosted")
public record HostedProperties(
        boolean enabled,
        int dailyQuota,
        List<String> allowedOrigins,
        boolean duplicateSearchEnabled,
        List<String> allowedProjects
) {
    public List<String> normalizedAllowedOrigins() {
        return normalize(allowedOrigins);
    }

    public List<String> normalizedAllowedProjects() {
        return normalize(allowedProjects);
    }

    private static List<String> normalize(List<String> values) {
        if (values == null) {
            return List.of();
        }
        return values.stream()
                .filter(v -> v != null && !v.isBlank())
                .map(String::trim)
                .distinct()
                .toList();
    }
}
