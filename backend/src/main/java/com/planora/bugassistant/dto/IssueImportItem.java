package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record IssueImportItem(
        @NotBlank(message = "projectId must not be blank")
        String projectId,
        @NotBlank(message = "issueId must not be blank")
        String issueId,
        @NotBlank(message = "title must not be blank")
        String title,
        @NotBlank(message = "description must not be blank")
        String description,
        String url
) {
}
