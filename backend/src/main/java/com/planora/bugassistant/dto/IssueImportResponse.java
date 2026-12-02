package com.planora.bugassistant.dto;

public record IssueImportResponse(
        int importedCount,
        int embeddedCount
) {
}
