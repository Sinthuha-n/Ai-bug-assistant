package com.planora.bugassistant.dto;

import java.util.List;

public record DependencyEntry(
        String name,
        String ecosystem,
        String declaredVersion,
        String resolvedVersion,
        boolean versionResolved,
        String relation,
        String scope,
        List<DependencyEvidence> evidence
) {
}
