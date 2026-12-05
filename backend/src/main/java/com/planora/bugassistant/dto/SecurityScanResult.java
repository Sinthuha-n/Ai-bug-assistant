package com.planora.bugassistant.dto;

import java.util.List;
import java.util.Map;

public record SecurityScanResult(
        String status,
        String note,
        String commitSha,
        int scannedFiles,
        int totalEligibleFiles,
        int totalFindings,
        Map<String, Integer> severityCounts,
        List<String> unsupportedFiles,
        List<ParseFailureEntry> skippedOrFailedFiles,
        List<SecurityFinding> findings
) {
}
