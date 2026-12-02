package com.planora.bugassistant.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import java.util.List;

public record RefineDraftRequest(
        @NotBlank(message = "reportText must not be blank")
        String reportText,
        @NotNull(message = "currentDraft must not be null")
        @Valid
        DraftBugReportResponse currentDraft,
        @NotEmpty(message = "answers must not be empty")
        @Valid
        List<QuestionAnswer> answers
) {
}
