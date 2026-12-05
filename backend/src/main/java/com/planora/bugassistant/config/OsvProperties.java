package com.planora.bugassistant.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;

@ConfigurationProperties(prefix = "osv")
public record OsvProperties(
        String baseUrl,
        int timeoutSeconds,
        boolean enabled,
        long cacheTtlSeconds
) {
    @ConstructorBinding
    public OsvProperties(String baseUrl, int timeoutSeconds, boolean enabled, long cacheTtlSeconds) {
        this.baseUrl = baseUrl;
        this.timeoutSeconds = timeoutSeconds;
        this.enabled = enabled;
        this.cacheTtlSeconds = cacheTtlSeconds;
    }

    public OsvProperties(String baseUrl, int timeoutSeconds, boolean enabled) {
        this(baseUrl, timeoutSeconds, enabled, 0L);
    }
}
