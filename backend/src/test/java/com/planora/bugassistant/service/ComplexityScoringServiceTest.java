package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.planora.bugassistant.dto.ComplexityCategoryScore;
import com.planora.bugassistant.dto.ComplexityScoreResult;
import com.planora.bugassistant.dto.RepositoryMetric;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class ComplexityScoringServiceTest {

    private final ComplexityScoringService service = new ComplexityScoringService();

    @Test
    void score_computesExactDeterministicScoreForCompleteMetrics() {
        List<RepositoryMetric> metrics = List.of(
                new RepositoryMetric("source_files", "Source Files", 20, "MEASURED", "files", "", List.of("src/App.tsx")),
                new RepositoryMetric("nonblank_source_lines", "Nonblank Source Lines", 1200, "MEASURED", "lines", "", List.of("src/App.tsx")),
                new RepositoryMetric("modules", "Modules", 4, "MEASURED", "modules", "", List.of("src/components")),
                new RepositoryMetric("runtime_dependencies", "Runtime Dependencies", 10, "MEASURED", "deps", "", List.of("package.json")),
                new RepositoryMetric("dev_dependencies", "Dev & Test Dependencies", 5, "MEASURED", "deps", "", List.of("package.json")),
                new RepositoryMetric("spring_routes", "Spring MVC Routes", 8, "MEASURED", "routes", "", List.of("ApiController.java")),
                new RepositoryMetric("sql_tables", "SQL Tables", 3, "MEASURED", "tables", "", List.of("schema.sql")),
                new RepositoryMetric("test_files", "Test Files", 6, "MEASURED", "files", "", List.of("App.test.tsx"))
        );

        // Codebase Size: (50 + 50)/2 = 50 (w=25) -> 1250
        // Architecture: 4 -> 65 (w=20) -> 1300
        // Dependencies: 10 -> 50 (w=20) -> 1000
        // API Surface: 8 -> 60 (w=20) -> 1200
        // Database: 3 -> 65 (w=15) -> 975
        // Total = 5725 / 100 = 57.25 -> 57 (Advanced)
        ComplexityScoreResult first = service.score("abc1234567", metrics);
        ComplexityScoreResult second = service.score("abc1234567", metrics);

        assertThat(first).isEqualTo(second);
        assertThat(first.scoringVersion()).isEqualTo("v1.0.0");
        assertThat(first.commitSha()).isEqualTo("abc1234567");
        assertThat(first.overallScore()).isEqualTo(57);
        assertThat(first.difficultyBand()).isEqualTo("Advanced");
        assertThat(first.status()).isEqualTo("MEASURED");
        assertThat(first.provisional()).isFalse();
        assertThat(first.measuredWeightCoverage()).isEqualTo(100);
        assertThat(first.testObservation().testFileCount()).isEqualTo(6);
    }

    @Test
    void score_distinguishesMeasuredZeroFromUnavailableAndExcludesPartialCategories() {
        // spring_routes is MEASURED 0 (included, score=0, w=20), sql_tables is NOT_MEASURED (excluded, w=15),
        // nonblank_source_lines is PARTIAL (so Codebase Size w=25 is excluded).
        // Measured categories: Architecture (20) + Dependencies (20) + API Surface (20) = 60% coverage (>= 40%).
        List<RepositoryMetric> metrics = List.of(
                new RepositoryMetric("source_files", "Source Files", 12, "MEASURED", "files", "", List.of("src/a.ts")),
                new RepositoryMetric("nonblank_source_lines", "Nonblank Source Lines", 400, "PARTIAL", "lines", "", List.of("src/a.ts")),
                new RepositoryMetric("modules", "Modules", 2, "MEASURED", "modules", "", List.of("src")),
                new RepositoryMetric("runtime_dependencies", "Runtime Dependencies", 3, "MEASURED", "deps", "", List.of("package.json")),
                new RepositoryMetric("dev_dependencies", "Dev & Test Dependencies", 2, "MEASURED", "deps", "", List.of("package.json")),
                new RepositoryMetric("spring_routes", "Spring MVC Routes", 0, "MEASURED", "routes", "", List.of("Main.java")),
                new RepositoryMetric("sql_tables", "SQL Tables", null, "NOT_MEASURED", "tables", "", List.of()),
                new RepositoryMetric("test_files", "Test Files", 0, "MEASURED", "files", "", List.of())
        );

        // Architecture: 40*20 = 800; Dependencies: 25*20 = 500; API Surface (measured 0): 0*20 = 0
        // 1300 / 60 = 21.67 -> 22 (Beginner), PROVISIONAL
        ComplexityScoreResult result = service.score("deadbeef", metrics);
        Map<String, ComplexityCategoryScore> byId = result.categories().stream()
                .collect(Collectors.toMap(ComplexityCategoryScore::id, c -> c));

        assertThat(result.overallScore()).isEqualTo(22);
        assertThat(result.difficultyBand()).isEqualTo("Beginner");
        assertThat(result.status()).isEqualTo("PROVISIONAL");
        assertThat(result.provisional()).isTrue();
        assertThat(result.measuredWeightCoverage()).isEqualTo(60);
        assertThat(byId.get("api_surface").score()).isEqualTo(0);
        assertThat(byId.get("api_surface").status()).isEqualTo("MEASURED");
        assertThat(byId.get("codebase_size").score()).isNull();
        assertThat(byId.get("codebase_size").status()).isEqualTo("PARTIAL");
        assertThat(byId.get("database_structure").score()).isNull();
        assertThat(byId.get("database_structure").status()).isEqualTo("NOT_MEASURED");
    }

    @Test
    void score_leavesOverallUnavailableWhenMeasuredWeightBelowThreshold() {
        List<RepositoryMetric> metrics = List.of(
                new RepositoryMetric("source_files", "Source Files", 1, "PARTIAL", "files", "", List.of()),
                new RepositoryMetric("nonblank_source_lines", "Nonblank Source Lines", null, "NOT_MEASURED", "lines", "", List.of()),
                new RepositoryMetric("modules", "Modules", 1, "MEASURED", "modules", "", List.of(".")),
                new RepositoryMetric("runtime_dependencies", "Runtime Dependencies", null, "NOT_MEASURED", "deps", "", List.of()),
                new RepositoryMetric("spring_routes", "Spring MVC Routes", null, "NOT_MEASURED", "routes", "", List.of()),
                new RepositoryMetric("sql_tables", "SQL Tables", null, "NOT_MEASURED", "tables", "", List.of()),
                new RepositoryMetric("test_files", "Test Files", 0, "MEASURED", "files", "", List.of())
        );

        ComplexityScoreResult result = service.score("deadbeef", metrics);

        assertThat(result.measuredWeightCoverage()).isEqualTo(20);
        assertThat(result.overallScore()).isNull();
        assertThat(result.difficultyBand()).isNull();
        assertThat(result.status()).isEqualTo("UNAVAILABLE");
    }

    @Test
    void toDifficultyBand_matchesAllBoundaries() {
        assertThat(ComplexityScoringService.toDifficultyBand(0)).isEqualTo("Beginner");
        assertThat(ComplexityScoringService.toDifficultyBand(29)).isEqualTo("Beginner");
        assertThat(ComplexityScoringService.toDifficultyBand(30)).isEqualTo("Intermediate");
        assertThat(ComplexityScoringService.toDifficultyBand(54)).isEqualTo("Intermediate");
        assertThat(ComplexityScoringService.toDifficultyBand(55)).isEqualTo("Advanced");
        assertThat(ComplexityScoringService.toDifficultyBand(79)).isEqualTo("Advanced");
        assertThat(ComplexityScoringService.toDifficultyBand(80)).isEqualTo("Expert");
        assertThat(ComplexityScoringService.toDifficultyBand(100)).isEqualTo("Expert");
    }
}
