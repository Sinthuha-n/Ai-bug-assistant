package com.planora.bugassistant.dto;

public record ParseFailureEntry(
        String filePath,
        String reason
) {
}
