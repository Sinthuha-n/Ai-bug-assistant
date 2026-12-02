package com.planora.bugassistant.dto;

import java.util.List;

public record DetectedPattern(
        String id,
        String name,
        boolean detected,
        List<CodeLocation> locations
) {
}
