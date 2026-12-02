package com.planora.bugassistant.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "openai")
public record OpenAiProperties(
        String apiKey,
        String model,
        String embeddingModel,
        String baseUrl,
        int timeoutSeconds
) {
}
