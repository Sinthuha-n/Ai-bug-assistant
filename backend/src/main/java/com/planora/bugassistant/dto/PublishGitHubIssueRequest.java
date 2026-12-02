package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record PublishGitHubIssueRequest(
        @NotBlank(message = "repository must not be blank")
        String repository,
        @NotBlank(message = "title must not be blank")
        String title,
        String body
) {
}
