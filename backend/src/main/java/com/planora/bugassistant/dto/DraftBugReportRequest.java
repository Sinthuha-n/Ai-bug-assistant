package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record DraftBugReportRequest(
        @NotBlank(message = "reportText must not be blank")
        String reportText
) {
}
