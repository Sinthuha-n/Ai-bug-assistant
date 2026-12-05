package com.planora.bugassistant.dto;

import java.util.List;
import java.util.Map;

public record DependencyAnalysisResult(
        String status,
        String note,
        int totalDependencies,
        int directCount,
        int transitiveCount,
        int runtimeCount,
        int devCount,
        int unresolvedVersionCount,
        Map<String, Integer> ecosystemCounts,
        List<String> manifestFiles,
        List<String> unsupportedFormats,
        List<ParseFailureEntry> parseFailures,
        List<DependencyEntry> dependencies
) {
}
