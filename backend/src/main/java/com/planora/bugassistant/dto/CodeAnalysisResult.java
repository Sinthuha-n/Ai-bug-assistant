package com.planora.bugassistant.dto;

import java.util.List;

public record CodeAnalysisResult(
        String status,
        String note,
        int analyzedFiles,
        List<FunctionComplexityEntry> topFunctions,
        List<RepeatedCodeBlock> repeatedBlocks,
        List<DetectedPattern> patterns,
        List<ParseFailureEntry> parseFailures
) {
}
