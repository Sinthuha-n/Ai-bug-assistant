package com.planora.bugassistant.dto;

import java.util.List;

public record SecurityComparisonFinding(
        String id,
        String findingType,
        String category,
        String severity,
        String confidence,
        String status,
        String attribution,
        String title,
        String packageName,
        String previousVersion,
        String currentVersion,
        List<String> fixedVersions,
        List<String> advisoryAliases,
        List<String> advisoryReferences,
        List<String> baselineFiles,
        List<String> targetFiles,
        Integer baselineLine,
        Integer targetLine,
        String sanitizedEvidence
) {
}
