package com.planora.bugassistant.dto;

import java.util.List;

public record DraftBugReportResponse(
        String title,
        String actualBehaviour,
        String expectedBehaviour,
        List<String> missingQuestions
) {
}
