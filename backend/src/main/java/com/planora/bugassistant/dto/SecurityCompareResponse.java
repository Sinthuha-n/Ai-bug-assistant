package com.planora.bugassistant.dto;

import java.util.List;
import java.util.Map;

public record SecurityCompareResponse(
        boolean sameRepository,
        String comparisonMode,
        String baselineRepository,
        String baselineCommitSha,
        String baselineScannedAt,
        String targetRepository,
        String targetCommitSha,
        String targetScannedAt,
        boolean scoresComparable,
        String scoreComparisonNote,
        Integer baselineRiskScore,
        Integer targetRiskScore,
        Integer riskScoreDelta,
        Double baselineVulnerablePercent,
        Double targetVulnerablePercent,
        Double vulnerablePercentDelta,
        int baselineDependencyCoverage,
        int targetDependencyCoverage,
        int baselineSourceCoverage,
        int targetSourceCoverage,
        Map<String, Integer> baselineSeverityCounts,
        Map<String, Integer> targetSeverityCounts,
        Map<String, Integer> severityDeltas,
        Map<String, Integer> findingStatusCounts,
        List<SecurityComparisonFinding> findings,
        List<SecurityRiskTrendPoint> trend
) {
}
