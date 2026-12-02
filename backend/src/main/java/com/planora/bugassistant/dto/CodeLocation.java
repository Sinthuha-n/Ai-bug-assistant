package com.planora.bugassistant.dto;

public record CodeLocation(
        String filePath,
        int startLine,
        int endLine
) {
}
