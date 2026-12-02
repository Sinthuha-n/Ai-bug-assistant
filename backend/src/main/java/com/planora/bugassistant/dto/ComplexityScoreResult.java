package com.planora.bugassistant.dto;

import java.util.List;

public record ComplexityScoreResult(
        String scoringVersion,
        String commitSha,
        Integer overallScore,
        String difficultyBand,
        String status,
        boolean provisional,
        int measuredWeightCoverage,
        String summary,
        List<ComplexityCategoryScore> categories,
        TestObservation testObservation
) {
}
