package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;

public record RepositoryInspectRequest(
        @NotBlank(message = "repositoryUrl must not be blank")
        String repositoryUrl
) {
}
