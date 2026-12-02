package com.planora.bugassistant.dto;

import java.util.List;

public record RepositoryMetric(
        String id,
        String label,
        Integer value,
        String status,
        String unit,
        String note,
        List<String> evidencePaths
) {
}
