package com.planora.bugassistant.dto;

public record RepeatedCodeBlock(
        int tokenCount,
        CodeLocation firstLocation,
        CodeLocation secondLocation
) {
}
