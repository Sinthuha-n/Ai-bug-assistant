package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record SimilarIssuesRequest(
        @NotBlank(message = "projectId must not be blank")
        String projectId,
        String title,
        String actualBehaviour,
        String expectedBehaviour
) {
}
