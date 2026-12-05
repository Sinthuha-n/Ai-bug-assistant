package com.planora.bugassistant.dto;

import java.util.List;

public record PrioritySecurityFinding(
        String id,
        String sourceType,
        String title,
        String severity,
        String confidence,
        String target,
        List<String> evidencePaths,
        String evidenceSummary
) {
}
