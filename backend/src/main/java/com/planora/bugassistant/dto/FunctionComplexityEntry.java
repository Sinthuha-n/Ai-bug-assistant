package com.planora.bugassistant.dto;

public record FunctionComplexityEntry(
        String name,
        String language,
        int complexity,
        String filePath,
        int startLine,
        int endLine
) {
}
