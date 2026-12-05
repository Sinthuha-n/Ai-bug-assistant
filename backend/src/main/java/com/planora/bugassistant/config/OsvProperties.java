package com.planora.bugassistant.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "osv")
public record OsvProperties(
        String baseUrl,
        int timeoutSeconds,
        boolean enabled
) {
}
