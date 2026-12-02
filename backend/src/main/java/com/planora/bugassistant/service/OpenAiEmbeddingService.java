package com.planora.bugassistant.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.OpenAiProperties;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Service
public class OpenAiEmbeddingService implements EmbeddingService {

    private static final Logger log = LoggerFactory.getLogger(OpenAiEmbeddingService.class);

    private final RestClient openAiRestClient;
    private final OpenAiProperties properties;
    private final ObjectMapper objectMapper;
    private final boolean semanticEnabled;

    public OpenAiEmbeddingService(
            RestClient openAiRestClient,
            OpenAiProperties properties,
            ObjectMapper objectMapper,
            @Value("${issue-search.semantic-enabled:true}") boolean semanticEnabled
    ) {
        this.openAiRestClient = openAiRestClient;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.semanticEnabled = semanticEnabled;
    }

    @Override
    public Optional<float[]> embed(String text) {
        if (!semanticEnabled
                || text == null || text.isBlank()
                || properties.apiKey() == null || properties.apiKey().isBlank()
                || properties.embeddingModel() == null || properties.embeddingModel().isBlank()) {
            return Optional.empty();
        }

        try {
            String rawResponse = openAiRestClient.post()
                    .uri("/v1/embeddings")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.apiKey().trim())
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of(
                            "model", properties.embeddingModel().trim(),
                            "input", text.trim()
                    ))
                    .retrieve()
                    .body(String.class);

            if (rawResponse == null || rawResponse.isBlank()) {
                return Optional.empty();
            }

            JsonNode embeddingNode = objectMapper.readTree(rawResponse)
                    .path("data")
                    .path(0)
                    .path("embedding");
            if (!embeddingNode.isArray() || embeddingNode.isEmpty()) {
                return Optional.empty();
            }

            float[] vector = new float[embeddingNode.size()];
            for (int i = 0; i < embeddingNode.size(); i++) {
                vector[i] = (float) embeddingNode.get(i).asDouble();
            }
            return Optional.of(vector);
        } catch (RestClientException | java.io.IOException ex) {
            log.warn("Embedding generation unavailable; falling back to full-text search ({})", ex.getClass().getSimpleName());
            return Optional.empty();
        }
    }
}
