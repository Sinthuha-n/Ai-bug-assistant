package com.planora.bugassistant.dto;

public record SecurityRiskTrendPoint(
        String repository,
        String commitSha,
        String shortSha,
        String scannedAt,
        Integer dependencyRiskScore,
        String riskLevel,
        Double vulnerableDependencyPercent,
        boolean provisional,
        int totalFindings
) {
}
