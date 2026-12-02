package com.planora.bugassistant.dto;

public record SimilarIssueMatch(
        String projectId,
        String issueId,
        String title,
        String url,
        double score
) {
}
