package com.planora.bugassistant.dto;

import java.util.List;

public record SecurityFixTicketResponse(
        String repository,
        String commitSha,
        String findingId,
        String findingType,
        String category,
        String originalSeverity,
        String confidence,
        String packageName,
        String affectedVersion,
        List<String> verifiedFixedVersions,
        List<String> advisoryReferences,
        String filePath,
        Integer startLine,
        Integer endLine,
        String sanitizedEvidence,
        String title,
        String problemDescription,
        String securityImpact,
        String affectedLocationsSummary,
        String recommendedRemediation,
        List<String> acceptanceCriteria,
        List<String> verificationChecklist,
        List<String> limitationsAndNotes,
        boolean aiGenerated
) {
}
