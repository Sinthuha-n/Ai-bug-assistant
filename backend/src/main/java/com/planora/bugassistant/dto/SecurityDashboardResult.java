package com.planora.bugassistant.dto;

import java.util.List;
import java.util.Map;

public record SecurityDashboardResult(
        String scoringVersion,
        String commitSha,
        String scannedAt,
        String scoreStatus,
        boolean provisional,
        Integer dependencyRiskScore,
        String riskLevel,
        String summary,
        Double vulnerableDependencyPercent,
        int dependencyScanCoveragePercent,
        int sourceScanCoveragePercent,
        String dependencyScanStatus,
        String sourceScanStatus,
        Map<String, Integer> dependencySeverityCounts,
        Map<String, Integer> sourceSeverityCounts,
        Map<String, Integer> combinedSeverityCounts,
        List<PrioritySecurityFinding> priorityFindings
) {
}
