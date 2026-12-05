package com.planora.bugassistant.dto;

import java.util.List;

public record FileFindingEntry(
        String findingType,
        String id,
        String category,
        String severity,
        String confidence,
        Integer startLine,
        Integer endLine,
        String githubLineUrl,
        String packageName,
        String affectedVersion,
        List<String> fixedVersions,
        List<String> aliases,
        List<String> references,
        String description,
        String sanitizedEvidence,
        String remediation
) {
}
