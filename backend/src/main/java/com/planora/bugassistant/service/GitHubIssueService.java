package com.planora.bugassistant.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.GitHubProperties;
import com.planora.bugassistant.dto.PublishGitHubIssueRequest;
import com.planora.bugassistant.dto.PublishGitHubIssueResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

@Service
public class GitHubIssueService {

    private static final Logger log = LoggerFactory.getLogger(GitHubIssueService.class);

    private final RestClient githubRestClient;
    private final GitHubProperties properties;
    private final ObjectMapper objectMapper;

    public GitHubIssueService(
            RestClient githubRestClient,
            GitHubProperties properties,
            ObjectMapper objectMapper
    ) {
        this.githubRestClient = githubRestClient;
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public List<String> getAllowedRepositories() {
        if (properties.allowedRepositories() == null) {
            return List.of();
        }
        return properties.allowedRepositories().stream()
                .filter(repo -> repo != null && !repo.isBlank())
                .map(String::trim)
                .distinct()
                .toList();
    }

    public PublishGitHubIssueResponse publishIssue(PublishGitHubIssueRequest request) {
        String targetRepo = request.repository().trim();
        List<String> allowed = getAllowedRepositories();
        if (!allowed.contains(targetRepo)) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "Selected repository is not in the allowed repositories list."
            );
        }

        String[] parts = targetRepo.split("/", -1);
        if (parts.length != 2 || parts[0].isBlank() || parts[1].isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_REQUEST,
                    "Repository must be in owner/repo format."
            );
        }

        if (properties.token() == null || properties.token().isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "GitHub token is not configured on the backend."
            );
        }

        Map<String, Object> payload = Map.of(
                "title", request.title().trim(),
                "body", request.body() != null ? request.body().trim() : ""
        );

        String rawResponse;
        try {
            rawResponse = githubRestClient.post()
                    .uri("/repos/{owner}/{repo}/issues", parts[0], parts[1])
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + properties.token().trim())
                    .header(HttpHeaders.ACCEPT, "application/vnd.github+json")
                    .header("X-GitHub-Api-Version", "2022-11-28")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(payload)
                    .retrieve()
                    .body(String.class);
        } catch (RestClientResponseException ex) {
            log.warn("GitHub API returned HTTP {}", ex.getStatusCode().value());
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "GitHub returned an error (" + ex.getStatusCode().value() + "). Check token permissions and repository access."
            );
        } catch (ResourceAccessException ex) {
            if (isTimeout(ex)) {
                log.warn("GitHub API request timed out");
                throw new DraftGenerationException(
                        HttpStatus.GATEWAY_TIMEOUT,
                        "GitHub request timed out and the outcome is uncertain. Please check GitHub before retrying.",
                        ex
                );
            }
            log.warn("Failed to reach GitHub API: {}", ex.getMessage());
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "Could not reach GitHub. Please try again.",
                    ex
            );
        }

        return parseGitHubResponse(rawResponse, targetRepo);
    }

    private PublishGitHubIssueResponse parseGitHubResponse(String rawResponse, String targetRepo) {
        if (rawResponse == null || rawResponse.isBlank()) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "GitHub returned an empty response."
            );
        }

        try {
            JsonNode root = objectMapper.readTree(rawResponse);
            int issueNumber = root.path("number").asInt(0);
            String htmlUrl = root.path("html_url").asText(null);
            if (issueNumber <= 0 || htmlUrl == null || htmlUrl.isBlank()) {
                throw new DraftGenerationException(
                        HttpStatus.BAD_GATEWAY,
                        "GitHub returned an unexpected issue response."
                );
            }
            return new PublishGitHubIssueResponse(issueNumber, htmlUrl, targetRepo);
        } catch (JsonProcessingException ex) {
            throw new DraftGenerationException(
                    HttpStatus.BAD_GATEWAY,
                    "GitHub returned an invalid JSON response.",
                    ex
            );
        }
    }

    private boolean isTimeout(Throwable throwable) {
        Throwable current = throwable;
        while (current != null) {
            if (current instanceof SocketTimeoutException || current instanceof TimeoutException) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }
}
