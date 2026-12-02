package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.dto.CodeAnalysisResult;
import com.planora.bugassistant.dto.DetectedPattern;
import com.planora.bugassistant.dto.FunctionComplexityEntry;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class DeepCodeAnalyzerTest {

    private final RepositoryMetricsAnalyzer metricsAnalyzer = new RepositoryMetricsAnalyzer(new ObjectMapper());
    private final DeepCodeAnalyzer analyzer = new DeepCodeAnalyzer();

    @Test
    void analyze_measuresJavaAndTypeScriptComplexityIgnoringCommentsAndStrings() {
        String javaCode = """
                package com.acme;
                import org.springframework.web.bind.annotation.RestController;
                import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
                import org.springframework.security.web.SecurityFilterChain;

                @RestController
                @EnableWebSecurity
                class DemoController {
                    // if (a && b || c) should not count in comment
                    String text = "if (x && y || z) ? a : b";

                    int evaluate(int a, boolean b) {
                        if (a > 0 && b) {
                            for (int i = 0; i < a; i++) {
                                if (i == 2 || i == 3) {
                                    return i;
                                }
                            }
                        }
                        return b ? 1 : 0;
                    }
                }
                """;

        String tsCode = """
                // if (ignored && comment || branch)
                const msg = "while (ignored) { if (a && b) {} }";
                export function classify(x: number, ok: boolean): string {
                  if (x > 0 && ok) {
                    return "pos";
                  } else if (x < 0 || !ok) {
                    return "neg";
                  }
                  return x === 0 ? "zero" : "other";
                }
                """;

        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("src/DemoController.java", 500L),
                new RepositoryFileEntry("src/classify.ts", 300L)
        );
        Map<String, String> contents = Map.of(
                "src/DemoController.java", javaCode,
                "src/classify.ts", tsCode
        );

        CodeAnalysisResult result = analyzer.analyze(files, contents, false, false, metricsAnalyzer);

        assertThat(result.status()).isEqualTo("MEASURED");
        assertThat(result.analyzedFiles()).isEqualTo(2);
        assertThat(result.parseFailures()).isEmpty();

        // Java evaluate: base 1 + if(1) + &&(1) + for(1) + if(1) + ||(1) + ternary(1) = 7
        // TS classify: base 1 + if(1) + &&(1) + if(1) + ||(1) + ternary(1) = 6
        Map<String, FunctionComplexityEntry> fnByName = result.topFunctions().stream()
                .collect(Collectors.toMap(FunctionComplexityEntry::name, f -> f));

        assertThat(fnByName.get("evaluate").complexity()).isEqualTo(7);
        assertThat(fnByName.get("evaluate").filePath()).isEqualTo("src/DemoController.java");
        assertThat(fnByName.get("evaluate").startLine()).isGreaterThan(10);

        assertThat(fnByName.get("classify").complexity()).isEqualTo(6);
        assertThat(fnByName.get("classify").language()).isEqualTo("TypeScript");

        Map<String, DetectedPattern> patterns = result.patterns().stream()
                .collect(Collectors.toMap(DetectedPattern::id, p -> p));
        assertThat(patterns.get("controller_layer").detected()).isTrue();
        assertThat(patterns.get("spring_security").detected()).isTrue();
        assertThat(patterns.get("websocket_handlers").detected()).isFalse();
    }

    @Test
    void analyze_detectsRepeatedBlocksAcrossFiles() {
        String blockA = """
                export function processAlpha(items: string[]) {
                  const output: string[] = [];
                  for (const item of items) {
                    if (item.length > 0 && item !== "skip") {
                      output.push(item.trim());
                    }
                  }
                  return output;
                }
                """;
        String blockB = """
                export function processBeta(values: string[]) {
                  const collected: string[] = [];
                  for (const val of values) {
                    if (val.length > 0 && val !== "ignore") {
                      collected.push(val.trim());
                    }
                  }
                  return collected;
                }
                """;

        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("src/alpha.ts", 200L),
                new RepositoryFileEntry("src/beta.ts", 200L)
        );
        Map<String, String> contents = Map.of(
                "src/alpha.ts", blockA,
                "src/beta.ts", blockB
        );

        CodeAnalysisResult result = analyzer.analyze(files, contents, false, false, metricsAnalyzer);

        assertThat(result.repeatedBlocks()).isNotEmpty();
        assertThat(result.repeatedBlocks().get(0).tokenCount()).isEqualTo(20);
        assertThat(result.repeatedBlocks().get(0).firstLocation().filePath()).isEqualTo("src/alpha.ts");
        assertThat(result.repeatedBlocks().get(0).secondLocation().filePath()).isEqualTo("src/beta.ts");
    }

    @Test
    void analyze_reportsParseFailuresAndMarksResultPartial() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("src/Broken.java", 100L),
                new RepositoryFileEntry("src/Valid.ts", 100L)
        );
        Map<String, String> contents = Map.of(
                "src/Broken.java", "public class Broken { void bad( { }",
                "src/Valid.ts", "export function ok() { return 1; }"
        );

        CodeAnalysisResult result = analyzer.analyze(files, contents, false, false, metricsAnalyzer);

        assertThat(result.status()).isEqualTo("PARTIAL");
        assertThat(result.parseFailures()).hasSize(1);
        assertThat(result.parseFailures().get(0).filePath()).isEqualTo("src/Broken.java");
        assertThat(result.parseFailures().get(0).reason()).isNotBlank();
    }
}
