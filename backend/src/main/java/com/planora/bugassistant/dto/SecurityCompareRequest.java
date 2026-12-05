package com.planora.bugassistant.dto;

import jakarta.validation.constraints.NotBlank;
import java.util.List;

public record SecurityCompareRequest(
        @NotBlank(message = "baselineRepository must not be blank") String baselineRepository,
        @NotBlank(message = "baselineCommitSha must not be blank") String baselineCommitSha,
        @NotBlank(message = "targetRepository must not be blank") String targetRepository,
        @NotBlank(message = "targetCommitSha must not be blank") String targetCommitSha,
        List<SnapshotRef> trendSnapshots
) {
    public record SnapshotRef(String repository, String commitSha) {
    }
}
