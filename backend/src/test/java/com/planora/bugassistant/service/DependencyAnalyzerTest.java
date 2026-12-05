package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.dto.DependencyAnalysisResult;
import com.planora.bugassistant.dto.DependencyEntry;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class DependencyAnalyzerTest {

    private final DependencyAnalyzer analyzer = new DependencyAnalyzer(new ObjectMapper());

    @Test
    void analyze_parsesNpmManifestAndLockfileV3WithDeduplicationAndTypes() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("frontend/package.json", 200L),
                new RepositoryFileEntry("frontend/package-lock.json", 500L),
                new RepositoryFileEntry("admin/package.json", 180L),
                new RepositoryFileEntry("admin/package-lock.json", 400L)
        );
        Map<String, String> contents = Map.of(
                "frontend/package.json", """
                        {
                          "dependencies": {
                            "react": "^19.0.0"
                          },
                          "devDependencies": {
                            "vitest": "^3.0.0"
                          }
                        }
                        """,
                "frontend/package-lock.json", """
                        {
                          "lockfileVersion": 3,
                          "packages": {
                            "": { "name": "frontend" },
                            "node_modules/react": { "version": "19.0.0" },
                            "node_modules/vitest": { "version": "3.0.1", "dev": true },
                            "node_modules/js-tokens": { "version": "4.0.0" },
                            "node_modules/vitest/node_modules/tinybench": { "version": "2.9.0", "dev": true }
                          }
                        }
                        """,
                "admin/package.json", """
                        {
                          "dependencies": {
                            "react": "^19.0.0",
                            "lodash": ""
                          }
                        }
                        """,
                "admin/package-lock.json", """
                        {
                          "lockfileVersion": 3,
                          "packages": {
                            "": { "name": "admin" },
                            "node_modules/react": { "version": "19.0.0" }
                          }
                        }
                        """
        );

        DependencyAnalysisResult result = analyzer.analyze(files, contents, false, false);

        assertThat(result.status()).isEqualTo("MEASURED");
        assertThat(result.totalDependencies()).isEqualTo(5); // react, vitest, js-tokens, tinybench, lodash
        assertThat(result.directCount()).isEqualTo(3); // react, vitest, lodash
        assertThat(result.transitiveCount()).isEqualTo(2); // js-tokens, tinybench
        assertThat(result.runtimeCount()).isEqualTo(3); // react, js-tokens, lodash
        assertThat(result.devCount()).isEqualTo(2); // vitest, tinybench
        assertThat(result.unresolvedVersionCount()).isEqualTo(1); // lodash
        assertThat(result.ecosystemCounts()).containsEntry("npm", 5);

        DependencyEntry react = result.dependencies().stream()
                .filter(d -> d.name().equals("react"))
                .findFirst()
                .orElseThrow();
        assertThat(react.resolvedVersion()).isEqualTo("19.0.0");
        assertThat(react.versionResolved()).isTrue();
        assertThat(react.evidence()).extracting("sourceFile")
                .containsExactlyInAnyOrder(
                        "frontend/package.json",
                        "frontend/package-lock.json",
                        "admin/package.json",
                        "admin/package-lock.json"
                );

        DependencyEntry lodash = result.dependencies().stream()
                .filter(d -> d.name().equals("lodash"))
                .findFirst()
                .orElseThrow();
        assertThat(lodash.versionResolved()).isFalse();
        assertThat(lodash.resolvedVersion()).isNull();
    }

    @Test
    void analyze_parsesMavenPomXmlWithPropertiesAndMissingVersions() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("service-a/pom.xml", 450L),
                new RepositoryFileEntry("service-b/pom.xml", 300L)
        );
        Map<String, String> contents = Map.of(
                "service-a/pom.xml", """
                        <project>
                          <properties>
                            <jackson.version>2.18.2</jackson.version>
                          </properties>
                          <dependencies>
                            <dependency>
                              <groupId>com.fasterxml.jackson.core</groupId>
                              <artifactId>jackson-databind</artifactId>
                              <version>${jackson.version}</version>
                            </dependency>
                            <dependency>
                              <groupId>org.springframework.boot</groupId>
                              <artifactId>spring-boot-starter-web</artifactId>
                            </dependency>
                            <dependency>
                              <groupId>org.junit.jupiter</groupId>
                              <artifactId>junit-jupiter</artifactId>
                              <version>5.11.4</version>
                              <scope>test</scope>
                            </dependency>
                          </dependencies>
                        </project>
                        """,
                "service-b/pom.xml", """
                        <project>
                          <dependencies>
                            <dependency>
                              <groupId>org.junit.jupiter</groupId>
                              <artifactId>junit-jupiter</artifactId>
                              <version>5.11.4</version>
                              <scope>test</scope>
                            </dependency>
                          </dependencies>
                        </project>
                        """
        );

        DependencyAnalysisResult result = analyzer.analyze(files, contents, false, false);

        assertThat(result.status()).isEqualTo("MEASURED");
        assertThat(result.totalDependencies()).isEqualTo(3);
        assertThat(result.directCount()).isEqualTo(3);
        assertThat(result.runtimeCount()).isEqualTo(2);
        assertThat(result.devCount()).isEqualTo(1);
        assertThat(result.unresolvedVersionCount()).isEqualTo(1); // spring-boot-starter-web
        assertThat(result.ecosystemCounts()).containsEntry("Maven", 3);

        DependencyEntry jackson = result.dependencies().stream()
                .filter(d -> d.name().equals("com.fasterxml.jackson.core:jackson-databind"))
                .findFirst()
                .orElseThrow();
        assertThat(jackson.declaredVersion()).isEqualTo("${jackson.version}");
        assertThat(jackson.resolvedVersion()).isEqualTo("2.18.2");
        assertThat(jackson.versionResolved()).isTrue();

        DependencyEntry junit = result.dependencies().stream()
                .filter(d -> d.name().equals("org.junit.jupiter:junit-jupiter"))
                .findFirst()
                .orElseThrow();
        assertThat(junit.scope()).isEqualTo("DEV");
        assertThat(junit.evidence()).extracting("sourceFile")
                .containsExactlyInAnyOrder("service-a/pom.xml", "service-b/pom.xml");
    }

    @Test
    void analyze_reportsMalformedManifestsUnsupportedFormatsAndPartialSnapshots() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("package.json", 120L),
                new RepositoryFileEntry("broken/package.json", 40L),
                new RepositoryFileEntry("backend/pom.xml", 80L),
                new RepositoryFileEntry("unreadable/pom.xml", 90L),
                new RepositoryFileEntry("yarn.lock", 1200L),
                new RepositoryFileEntry("python/requirements.txt", 90L)
        );
        Map<String, String> contents = Map.of(
                "package.json", "{\"dependencies\":{\"axios\":\"^1.7.0\"}}",
                "broken/package.json", "{not-valid-json",
                "backend/pom.xml", "<project><dependencies><dependency></project>"
        );

        DependencyAnalysisResult result = analyzer.analyze(files, contents, true, true);

        assertThat(result.status()).isEqualTo("PARTIAL");
        assertThat(result.totalDependencies()).isEqualTo(1);
        assertThat(result.manifestFiles()).containsExactly("package.json");
        assertThat(result.unsupportedFormats()).containsExactlyInAnyOrder("yarn.lock", "python/requirements.txt");
        assertThat(result.parseFailures()).hasSize(3);
        assertThat(result.parseFailures()).extracting("filePath")
                .containsExactlyInAnyOrder("broken/package.json", "backend/pom.xml", "unreadable/pom.xml");
    }

    @Test
    void analyze_returnsNotMeasuredWhenNoSupportedManifestsExist() {
        List<RepositoryFileEntry> files = List.of(
                new RepositoryFileEntry("README.md", 100L),
                new RepositoryFileEntry("go.mod", 200L)
        );

        DependencyAnalysisResult result = analyzer.analyze(files, Map.of(), false, false);

        assertThat(result.status()).isEqualTo("NOT_MEASURED");
        assertThat(result.totalDependencies()).isZero();
        assertThat(result.unsupportedFormats()).containsExactly("go.mod");
        assertThat(result.note()).contains("go.mod");
    }
}
