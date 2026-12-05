package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record ExplainSecurityFindingRequest(
        @NotBlank(message = "repository must not be blank") String repository,
        @NotBlank(message = "commitSha must not be blank") String commitSha,
        @NotBlank(message = "findingType must not be blank") String findingType,
        @NotBlank(message = "findingId must not be blank") String findingId,
        String filePath,
        Integer startLine,
        String packageName
) {
}
