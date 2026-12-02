package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.ComplexityCategoryScore;
import com.planora.bugassistant.dto.ComplexityScoreResult;
import com.planora.bugassistant.dto.RepositoryMetric;
import com.planora.bugassistant.dto.TestObservation;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

@Service
public class ComplexityScoringService {

    public static final String SCORING_VERSION = "v1.0.0";
    private static final int MIN_MEASURED_WEIGHT_FOR_OVERALL = 40;

    public ComplexityScoreResult score(String commitSha, List<RepositoryMetric> metrics) {
        Map<String, RepositoryMetric> byId = metrics.stream()
                .collect(Collectors.toMap(RepositoryMetric::id, m -> m, (a, b) -> a));

        ComplexityCategoryScore size = scoreCodebaseSize(byId.get("source_files"), byId.get("nonblank_source_lines"));
        ComplexityCategoryScore architecture = scoreArchitecture(byId.get("modules"));
        ComplexityCategoryScore dependencies = scoreDependencies(byId.get("runtime_dependencies"), byId.get("dev_dependencies"));
        ComplexityCategoryScore apiSurface = scoreApiSurface(byId.get("spring_routes"));
        ComplexityCategoryScore database = scoreDatabase(byId.get("sql_tables"));

        List<ComplexityCategoryScore> categories = List.of(size, architecture, dependencies, apiSurface, database);

        int measuredWeight = 0;
        long weightedSum = 0;
        for (ComplexityCategoryScore category : categories) {
            if ("MEASURED".equals(category.status()) && category.score() != null) {
                measuredWeight += category.weight();
                weightedSum += (long) category.score() * category.weight();
            }
        }

        Integer overallScore = null;
        String difficultyBand = null;
        String status;
        boolean provisional;
        String summary;

        if (measuredWeight < MIN_MEASURED_WEIGHT_FOR_OVERALL) {
            status = "UNAVAILABLE";
            provisional = false;
            summary = "Insufficient measured evidence (" + measuredWeight + "% weight coverage; at least "
                    + MIN_MEASURED_WEIGHT_FOR_OVERALL + "% required).";
        } else {
            overallScore = (int) Math.round(weightedSum / (double) measuredWeight);
            difficultyBand = toDifficultyBand(overallScore);
            provisional = measuredWeight < 100;
            status = provisional ? "PROVISIONAL" : "MEASURED";
            summary = provisional
                    ? "Provisional score based on " + measuredWeight + "% measured weight coverage (partial or unavailable categories excluded)."
                    : "Complete score across 100% of rubric weight.";
        }

        RepositoryMetric testMetric = byId.get("test_files");
        TestObservation testObservation = testMetric != null
                ? new TestObservation(
                        testMetric.value(),
                        testMetric.status(),
                        "Observation only: test file counts are reported separately and do not affect complexity scoring.",
                        testMetric.evidencePaths()
                )
                : new TestObservation(null, "NOT_MEASURED", "No test file metric available.", List.of());

        return new ComplexityScoreResult(
                SCORING_VERSION,
                commitSha,
                overallScore,
                difficultyBand,
                status,
                provisional,
                measuredWeight,
                summary,
                categories,
                testObservation
        );
    }

    static String toDifficultyBand(int score) {
        if (score < 30) {
            return "Beginner";
        }
        if (score < 55) {
            return "Intermediate";
        }
        if (score < 80) {
            return "Advanced";
        }
        return "Expert";
    }

    private ComplexityCategoryScore scoreCodebaseSize(RepositoryMetric filesMetric, RepositoryMetric linesMetric) {
        Map<String, Object> inputs = new LinkedHashMap<>();
        inputs.put("sourceFiles", filesMetric != null && filesMetric.value() != null ? filesMetric.value() : "Not measured");
        inputs.put("nonblankSourceLines", linesMetric != null && linesMetric.value() != null ? linesMetric.value() : "Not measured");

        if (!isMeasured(filesMetric) || !isMeasured(linesMetric)) {
            String status = isAnyPartial(filesMetric, linesMetric) ? "PARTIAL" : "NOT_MEASURED";
            return new ComplexityCategoryScore(
                    "codebase_size",
                    "Codebase Size",
                    25,
                    null,
                    status,
                    inputs,
                    "Excluded because source file count or nonblank line count is " + status.toLowerCase().replace('_', ' ') + ".",
                    linesMetric != null ? linesMetric.evidencePaths() : List.of()
            );
        }

        int fileScore = scoreThreshold(filesMetric.value(), new int[] {0, 10, 30, 75}, new int[] {0, 25, 50, 75, 100});
        int lineScore = scoreThreshold(linesMetric.value(), new int[] {0, 500, 2000, 5000}, new int[] {0, 25, 50, 75, 100});
        int combined = (int) Math.round((fileScore + lineScore) / 2.0);

        return new ComplexityCategoryScore(
                "codebase_size",
                "Codebase Size",
                25,
                combined,
                "MEASURED",
                inputs,
                "Averaged source-file tier (" + fileScore + ") and nonblank-line tier (" + lineScore + ").",
                linesMetric.evidencePaths()
        );
    }

    private ComplexityCategoryScore scoreArchitecture(RepositoryMetric modulesMetric) {
        Map<String, Object> inputs = new LinkedHashMap<>();
        inputs.put("modules", modulesMetric != null && modulesMetric.value() != null ? modulesMetric.value() : "Not measured");

        if (!isMeasured(modulesMetric)) {
            String status = modulesMetric != null ? modulesMetric.status() : "NOT_MEASURED";
            return new ComplexityCategoryScore(
                    "architecture_signals",
                    "Architecture Signals",
                    20,
                    null,
                    status,
                    inputs,
                    "Excluded because module count is " + status.toLowerCase().replace('_', ' ') + ".",
                    modulesMetric != null ? modulesMetric.evidencePaths() : List.of()
            );
        }

        int score = scoreThreshold(modulesMetric.value(), new int[] {1, 3, 6, 12}, new int[] {15, 40, 65, 85, 100});
        return new ComplexityCategoryScore(
                "architecture_signals",
                "Architecture Signals",
                20,
                score,
                "MEASURED",
                inputs,
                "Scored " + modulesMetric.value() + " detected module(s) against rubric tiers (<=1: 15, <=3: 40, <=6: 65, <=12: 85, 13+: 100).",
                modulesMetric.evidencePaths()
        );
    }

    private ComplexityCategoryScore scoreDependencies(RepositoryMetric runtimeMetric, RepositoryMetric devMetric) {
        Map<String, Object> inputs = new LinkedHashMap<>();
        inputs.put("runtimeDependencies", runtimeMetric != null && runtimeMetric.value() != null ? runtimeMetric.value() : "Not measured");
        inputs.put("devDependencies", devMetric != null && devMetric.value() != null ? devMetric.value() : "Not measured");

        if (!isMeasured(runtimeMetric)) {
            String status = runtimeMetric != null ? runtimeMetric.status() : "NOT_MEASURED";
            return new ComplexityCategoryScore(
                    "dependencies",
                    "Dependencies",
                    20,
                    null,
                    status,
                    inputs,
                    "Excluded because runtime dependency count is " + status.toLowerCase().replace('_', ' ') + ".",
                    runtimeMetric != null ? runtimeMetric.evidencePaths() : List.of()
            );
        }

        int score = scoreThreshold(runtimeMetric.value(), new int[] {0, 5, 15, 30}, new int[] {0, 25, 50, 75, 100});
        return new ComplexityCategoryScore(
                "dependencies",
                "Dependencies",
                20,
                score,
                "MEASURED",
                inputs,
                "Scored " + runtimeMetric.value() + " runtime dependency(ies) (0: 0, <=5: 25, <=15: 50, <=30: 75, 31+: 100).",
                runtimeMetric.evidencePaths()
        );
    }

    private ComplexityCategoryScore scoreApiSurface(RepositoryMetric routesMetric) {
        Map<String, Object> inputs = new LinkedHashMap<>();
        inputs.put("springRoutes", routesMetric != null && routesMetric.value() != null ? routesMetric.value() : "Not measured");

        if (!isMeasured(routesMetric)) {
            String status = routesMetric != null ? routesMetric.status() : "NOT_MEASURED";
            return new ComplexityCategoryScore(
                    "api_surface",
                    "API Surface",
                    20,
                    null,
                    status,
                    inputs,
                    "Excluded because Spring MVC route detection is " + status.toLowerCase().replace('_', ' ') + ".",
                    routesMetric != null ? routesMetric.evidencePaths() : List.of()
            );
        }

        int score = scoreThreshold(routesMetric.value(), new int[] {0, 5, 15, 30}, new int[] {0, 30, 60, 85, 100});
        return new ComplexityCategoryScore(
                "api_surface",
                "API Surface",
                20,
                score,
                "MEASURED",
                inputs,
                "Scored " + routesMetric.value() + " Spring MVC route(s) (0: 0, <=5: 30, <=15: 60, <=30: 85, 31+: 100).",
                routesMetric.evidencePaths()
        );
    }

    private ComplexityCategoryScore scoreDatabase(RepositoryMetric sqlMetric) {
        Map<String, Object> inputs = new LinkedHashMap<>();
        inputs.put("sqlTables", sqlMetric != null && sqlMetric.value() != null ? sqlMetric.value() : "Not measured");

        if (!isMeasured(sqlMetric)) {
            String status = sqlMetric != null ? sqlMetric.status() : "NOT_MEASURED";
            return new ComplexityCategoryScore(
                    "database_structure",
                    "Database Structure",
                    15,
                    null,
                    status,
                    inputs,
                    "Excluded because SQL table detection is " + status.toLowerCase().replace('_', ' ') + ".",
                    sqlMetric != null ? sqlMetric.evidencePaths() : List.of()
            );
        }

        int score = scoreThreshold(sqlMetric.value(), new int[] {0, 2, 6, 12}, new int[] {0, 35, 65, 85, 100});
        return new ComplexityCategoryScore(
                "database_structure",
                "Database Structure",
                15,
                score,
                "MEASURED",
                inputs,
                "Scored " + sqlMetric.value() + " SQL CREATE TABLE declaration(s) (0: 0, <=2: 35, <=6: 65, <=12: 85, 13+: 100).",
                sqlMetric.evidencePaths()
        );
    }

    private boolean isMeasured(RepositoryMetric metric) {
        return metric != null && "MEASURED".equals(metric.status()) && metric.value() != null;
    }

    private boolean isAnyPartial(RepositoryMetric a, RepositoryMetric b) {
        return (a != null && "PARTIAL".equals(a.status())) || (b != null && "PARTIAL".equals(b.status()));
    }

    private int scoreThreshold(int value, int[] upperBounds, int[] scores) {
        for (int i = 0; i < upperBounds.length; i++) {
            if (value <= upperBounds[i]) {
                return scores[i];
            }
        }
        return scores[scores.length - 1];
    }
}
