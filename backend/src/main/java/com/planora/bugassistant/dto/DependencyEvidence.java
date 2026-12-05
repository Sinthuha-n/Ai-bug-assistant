package com.planora.bugassistant.dto;

public record DependencyEvidence(
        String sourceFile,
        String declaredVersion,
        String resolvedVersion,
        String relation,
        String scope
) {
}
