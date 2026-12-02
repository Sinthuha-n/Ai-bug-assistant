package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record QuestionAnswer(
        @NotBlank(message = "question must not be blank")
        String question,
        @NotBlank(message = "answer must not be blank")
        String answer
) {
}
