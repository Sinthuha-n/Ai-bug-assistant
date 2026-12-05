package com.planora.bugassistant.dto;

import java.util.List;

public record ExplainSecurityFindingResponse(
        String findingId,
        String findingType,
        String category,
        String severity,
        String confidence,
        String filePath,
        Integer startLine,
        Integer endLine,
        String packageName,
        String affectedVersion,
        List<String> verifiedFixedVersions,
        List<String> advisoryAliases,
        List<String> advisoryReferences,
        String sanitizedEvidence,
        String simpleExplanation,
        String securityImpact,
        String detectionReason,
        List<String> remediationSteps,
        String suggestedCorrection,
        List<String> verificationChecklist,
        List<String> limitationsAndQuestions,
        boolean aiGenerated,
        boolean cached
) {
}
