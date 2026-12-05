package com.planora.bugassistant.dto;

import java.util.List;

public record AffectedPackageEvidence(
        String name,
        String ecosystem,
        String version,
        List<String> sourceFiles
) {
}
