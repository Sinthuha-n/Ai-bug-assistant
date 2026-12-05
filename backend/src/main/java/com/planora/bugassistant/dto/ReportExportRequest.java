package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record ReportExportRequest(
        @NotBlank(message = "repository must not be blank") String repository,
        @NotBlank(message = "commitSha must not be blank") String commitSha,
        @NotBlank(message = "reportType must not be blank") String reportType,
        @NotBlank(message = "format must not be blank") String format,
        String comparisonBaselineRepository,
        String comparisonBaselineCommitSha
) {
}
