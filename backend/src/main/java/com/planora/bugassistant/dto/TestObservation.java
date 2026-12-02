package com.planora.bugassistant.dto;

import java.util.List;

public record TestObservation(
        Integer testFileCount,
        String status,
        String note,
        List<String> evidencePaths
) {
}
