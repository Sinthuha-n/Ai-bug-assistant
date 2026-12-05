package com.planora.bugassistant.dto;

public record SecurityFinding(
        String ruleId,
        String category,
        String severity,
        String confidence,
        String filePath,
        int startLine,
        int endLine,
        String evidence,
        String explanation,
        String remediation
) {
}
