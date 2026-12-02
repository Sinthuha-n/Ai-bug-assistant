package com.planora.bugassistant.dto;

import java.util.List;
import java.util.Map;

public record ComplexityCategoryScore(
        String id,
        String name,
        int weight,
        Integer score,
        String status,
        Map<String, Object> inputs,
        String explanation,
        List<String> evidencePaths
) {
}
