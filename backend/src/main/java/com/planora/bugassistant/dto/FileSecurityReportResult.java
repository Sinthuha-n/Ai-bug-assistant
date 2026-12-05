package com.planora.bugassistant.dto;

import java.util.List;

public record FileSecurityReportResult(
        String status,
        String note,
        String commitSha,
        int totalAffectedFiles,
        int totalFindings,
        List<FileSecurityEntry> files
) {
}
