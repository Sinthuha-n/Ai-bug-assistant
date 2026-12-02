package com.planora.bugassistant.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;

public record IssueImportRequest(
        @NotEmpty(message = "issues must not be empty")
        @Valid
        List<IssueImportItem> issues
) {
}
