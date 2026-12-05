package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withResourceNotFound;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.GitHubProperties;
import com.planora.bugassistant.config.OsvProperties;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.RepositoryMetric;
import com.planora.bugassistant.exception.DraftGenerationException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpRequest;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.mock.http.client.MockClientHttpRequest;
import org.springframework.mock.http.client.MockClientHttpResponse;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class GitHubRepositoryInspectServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final RepositoryMetricsAnalyzer metricsAnalyzer = new RepositoryMetricsAnalyzer(objectMapper);
    private final ComplexityScoringService scoringService = new ComplexityScoringService();
    private final DeepCodeAnalyzer deepCodeAnalyzer = new DeepCodeAnalyzer();
    private final DependencyAnalyzer dependencyAnalyzer = new DependencyAnalyzer(objectMapper);
    private final SecurityCodeScanner securityCodeScanner = new SecurityCodeScanner();
    private final SecurityDashboardService securityDashboardService = new SecurityDashboardService();
    private final FileSecurityReportService fileSecurityReportService = new FileSecurityReportService();
    private final VulnerabilityScannerService disabledVulnerabilityScanner = new VulnerabilityScannerService(
            RestClient.builder().baseUrl("https://api.osv.dev").build(),
            new OsvProperties("https://api.osv.dev", 15, false),
            objectMapper
    );

    private GitHubRepositoryInspectService createService(RestClient.Builder builder, GitHubProperties properties) {
        return new GitHubRepositoryInspectService(
                builder.build(),
                properties,
                objectMapper,
                metricsAnalyzer,
                scoringService,
                deepCodeAnalyzer,
                dependencyAnalyzer,
                disabledVulnerabilityScanner,
                securityCodeScanner,
                securityDashboardService,
                fileSecurityReportService
        );
    }

    @Test
    void inspectRepository_measuresKnownCountsAtExactCommitAndExcludesGeneratedPaths() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service = createService(builder, properties);

        String commitSha = "abc1234567890def";

        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(headerDoesNotExist(HttpHeaders.AUTHORIZATION))
                .andRespond(withSuccess(
                        "{\"full_name\":\"octocat/Hello-World\",\"default_branch\":\"main\"}",
                        MediaType.APPLICATION_JSON
                ));

        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/branches/main"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        "{\"commit\":{\"sha\":\"" + commitSha + "\"}}",
                        MediaType.APPLICATION_JSON
                ));

        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/git/trees/" + commitSha + "?recursive=1"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        """
                        {
                          "truncated": false,
                          "tree": [
                            {"path": "frontend/package.json", "type": "blob", "size": 180},
                            {"path": "frontend/package-lock.json", "type": "blob", "size": 9000},
                            {"path": "frontend/src/App.tsx", "type": "blob", "size": 120},
                            {"path": "frontend/src/App.test.tsx", "type": "blob", "size": 90},
                            {"path": "frontend/node_modules/react/index.js", "type": "blob", "size": 999},
                            {"path": "frontend/dist/index.html", "type": "blob", "size": 200},
                            {"path": "backend/pom.xml", "type": "blob", "size": 450},
                            {"path": "backend/src/main/java/com/acme/ApiController.java", "type": "blob", "size": 240},
                            {"path": "backend/src/main/resources/schema.sql", "type": "blob", "size": 110},
                            {"path": "backend/src/test/java/com/acme/ApiControllerTest.java", "type": "blob", "size": 120},
                            {"path": "backend/target/app.jar", "type": "blob", "size": 50000}
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));

        // Eligible files must be read from the exact commitSha, never test files or generated paths.
        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/contents/frontend/package.json?ref=" + commitSha))
                .andRespond(withSuccess(
                        "{\"dependencies\":{\"react\":\"^19.0.0\",\"react-dom\":\"^19.0.0\"},\"devDependencies\":{\"vite\":\"^6.0.0\"}}",
                        MediaType.TEXT_PLAIN
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/contents/frontend/package-lock.json?ref=" + commitSha))
                .andRespond(withSuccess(
                        """
                        {
                          "lockfileVersion": 3,
                          "packages": {
                            "": {"name": "frontend"},
                            "node_modules/react": {"version": "19.0.0"},
                            "node_modules/react-dom": {"version": "19.0.0"},
                            "node_modules/vite": {"version": "6.2.0", "dev": true},
                            "node_modules/scheduler": {"version": "0.25.0"}
                          }
                        }
                        """,
                        MediaType.TEXT_PLAIN
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/contents/frontend/src/App.tsx?ref=" + commitSha))
                .andRespond(withSuccess(
                        "// comment\nexport function App() {\n  return <div>Hi</div>\n}\n",
                        MediaType.TEXT_PLAIN
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/contents/backend/pom.xml?ref=" + commitSha))
                .andRespond(withSuccess(
                        """
                        <project>
                          <dependencies>
                            <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId></dependency>
                            <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-test</artifactId><scope>test</scope></dependency>
                          </dependencies>
                        </project>
                        """,
                        MediaType.TEXT_PLAIN
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/contents/backend/src/main/java/com/acme/ApiController.java?ref=" + commitSha))
                .andRespond(withSuccess(
                        "@RestController\nclass ApiController {\n  @GetMapping(\"/a\") String a() { return \"a\"; }\n  @PostMapping(\"/b\") String b() { return \"b\"; }\n}\n",
                        MediaType.TEXT_PLAIN
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/contents/backend/src/main/resources/schema.sql?ref=" + commitSha))
                .andRespond(withSuccess(
                        "CREATE TABLE IF NOT EXISTS users (id INT);\nCREATE TABLE items (id INT);\n",
                        MediaType.TEXT_PLAIN
                ));

        RepositoryInspectResponse response =
                service.inspectRepository("https://github.com/octocat/Hello-World.git/");

        assertThat(response.repository()).isEqualTo("octocat/Hello-World");
        assertThat(response.shortSha()).isEqualTo("abc1234");
        assertThat(response.files()).extracting("path")
                .doesNotContain("frontend/node_modules/react/index.js", "frontend/dist/index.html", "backend/target/app.jar");

        Map<String, RepositoryMetric> byId = response.metrics().stream()
                .collect(Collectors.toMap(RepositoryMetric::id, m -> m));

        assertThat(byId.get("source_files").value()).isEqualTo(3);
        assertThat(byId.get("source_files").status()).isEqualTo("MEASURED");

        assertThat(byId.get("nonblank_source_lines").value()).isEqualTo(11); // 4 (App.tsx) + 5 (ApiController.java) + 2 (schema.sql)
        assertThat(byId.get("nonblank_source_lines").status()).isEqualTo("MEASURED");

        assertThat(byId.get("runtime_dependencies").value()).isEqualTo(3); // 2 npm + 1 maven
        assertThat(byId.get("dev_dependencies").value()).isEqualTo(2); // 1 npm dev + 1 maven test
        assertThat(byId.get("spring_routes").value()).isEqualTo(2);
        assertThat(byId.get("sql_tables").value()).isEqualTo(2);
        assertThat(byId.get("test_files").value()).isEqualTo(2);

        assertThat(response.complexity()).isNotNull();
        assertThat(response.complexity().scoringVersion()).isEqualTo("v1.0.0");
        assertThat(response.complexity().commitSha()).isEqualTo(commitSha);
        assertThat(response.complexity().measuredWeightCoverage()).isEqualTo(100);
        assertThat(response.complexity().overallScore()).isEqualTo(31);
        assertThat(response.complexity().difficultyBand()).isEqualTo("Intermediate");
        assertThat(response.complexity().testObservation().testFileCount()).isEqualTo(2);

        assertThat(response.codeAnalysis()).isNotNull();
        assertThat(response.codeAnalysis().status()).isEqualTo("MEASURED");
        assertThat(response.codeAnalysis().analyzedFiles()).isEqualTo(2);
        assertThat(response.codeAnalysis().topFunctions()).isNotEmpty();
        assertThat(response.codeAnalysis().patterns())
                .anyMatch(p -> "controller_layer".equals(p.id()) && p.detected());

        assertThat(response.dependencies()).isNotNull();
        assertThat(response.dependencies().status()).isEqualTo("MEASURED");
        assertThat(response.dependencies().totalDependencies()).isEqualTo(6); // react, react-dom, vite, scheduler, spring-boot-starter-web, spring-boot-starter-test
        assertThat(response.dependencies().ecosystemCounts()).containsEntry("npm", 4).containsEntry("Maven", 2);
        assertThat(response.dependencies().dependencies())
                .anySatisfy(dep -> {
                    assertThat(dep.name()).isEqualTo("react");
                    assertThat(dep.declaredVersion()).isEqualTo("^19.0.0");
                    assertThat(dep.resolvedVersion()).isEqualTo("19.0.0");
                    assertThat(dep.relation()).isEqualTo("DIRECT");
                    assertThat(dep.scope()).isEqualTo("RUNTIME");
                });
        server.verify();
    }

    @Test
    void inspectRepository_marksMetricsPartialWhenSourceReadFails() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service = createService(builder, properties);

        server.expect(requestTo("https://api.github.com/repos/octocat/partial"))
                .andRespond(withSuccess("{\"full_name\":\"octocat/partial\",\"default_branch\":\"main\"}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/partial/branches/main"))
                .andRespond(withSuccess("{\"commit\":{\"sha\":\"deadbeef1234567\"}}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/partial/git/trees/deadbeef1234567?recursive=1"))
                .andRespond(withSuccess(
                        """
                        {
                          "truncated": false,
                          "tree": [
                            {"path": "src/a.ts", "type": "blob", "size": 50},
                            {"path": "src/b.ts", "type": "blob", "size": 50}
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/partial/contents/src/a.ts?ref=deadbeef1234567"))
                .andRespond(withSuccess("const a = 1;\n", MediaType.TEXT_PLAIN));
        server.expect(requestTo("https://api.github.com/repos/octocat/partial/contents/src/b.ts?ref=deadbeef1234567"))
                .andRespond(withServerError());

        RepositoryInspectResponse response = service.inspectRepository("https://github.com/octocat/partial");
        Map<String, RepositoryMetric> byId = response.metrics().stream()
                .collect(Collectors.toMap(RepositoryMetric::id, m -> m));

        assertThat(byId.get("nonblank_source_lines").value()).isEqualTo(1);
        assertThat(byId.get("nonblank_source_lines").status()).isEqualTo("PARTIAL");
        assertThat(byId.get("spring_routes").status()).isEqualTo("NOT_MEASURED");
        assertThat(byId.get("spring_routes").value()).isNull();
        server.verify();
    }

    @Test
    void inspectRepository_rejectsMalformedAndNonRootUrlsWithoutOutgoingRequests() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service = createService(builder, properties);

        List<String> invalidUrls = List.of(
                "https://gitlab.com/owner/repo",
                "https://github.com/owner/repo/tree/main",
                "https://github.com/owner/repo/blob/main/README.md",
                "not a url",
                "https://github.com/only-owner"
        );

        for (String url : invalidUrls) {
            assertThatThrownBy(() -> service.inspectRepository(url))
                    .isInstanceOf(DraftGenerationException.class)
                    .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus())
                            .isEqualTo(HttpStatus.BAD_REQUEST));
        }

        server.verify();
    }

    @Test
    void inspectRepository_mapsMissingRepoTo404() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service = createService(builder, properties);

        server.expect(requestTo("https://api.github.com/repos/octocat/missing"))
                .andRespond(withResourceNotFound());

        assertThatThrownBy(() -> service.inspectRepository("https://github.com/octocat/missing"))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus())
                        .isEqualTo(HttpStatus.NOT_FOUND));
        server.verify();
    }

    @Test
    void inspectRepository_mapsRateLimitTo429() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service = createService(builder, properties);

        HttpHeaders rateLimitHeaders = new HttpHeaders();
        rateLimitHeaders.set("X-RateLimit-Remaining", "0");
        server.expect(requestTo("https://api.github.com/repos/octocat/limited"))
                .andRespond(withStatus(HttpStatus.FORBIDDEN).headers(rateLimitHeaders));

        assertThatThrownBy(() -> service.inspectRepository("https://github.com/octocat/limited"))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus())
                        .isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
        server.verify();
    }

    @Test
    void inspectRepository_flagsIncompleteTree() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service = createService(builder, properties);

        server.expect(requestTo("https://api.github.com/repos/octocat/huge"))
                .andRespond(withSuccess("{\"full_name\":\"octocat/huge\",\"default_branch\":\"main\"}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/huge/branches/main"))
                .andRespond(withSuccess("{\"commit\":{\"sha\":\"1234567890\"}}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/huge/git/trees/1234567890?recursive=1"))
                .andRespond(withSuccess(
                        "{\"truncated\":true,\"tree\":[{\"path\":\"README.md\",\"type\":\"blob\",\"size\":42}]}",
                        MediaType.APPLICATION_JSON
                ));

        RepositoryInspectResponse huge = service.inspectRepository("https://github.com/octocat/huge");
        assertThat(huge.truncated()).isTrue();
        assertThat(huge.truncationNotice()).contains("truncated");
        server.verify();
    }

    @Test
    void inspectRepository_handlesTemplateBracesAndBracketsInFilePaths() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service = createService(builder, properties);

        String commitSha = "deadbeef1234567";

        server.expect(requestTo("https://api.github.com/repos/octocat/braces"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("{\"full_name\":\"octocat/braces\",\"default_branch\":\"main\"}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/braces/branches/main"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("{\"commit\":{\"sha\":\"" + commitSha + "\"}}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/braces/git/trees/" + commitSha + "?recursive=1"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        """
                        {
                          "truncated": false,
                          "tree": [
                            {"path": "src/routes/{id}.ts", "type": "blob", "size": 32},
                            {"path": "src/app/[slug]/page.tsx", "type": "blob", "size": 36}
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/braces/contents/src/routes/%7Bid%7D.ts?ref=" + commitSha))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("export const id = 1;\n", MediaType.TEXT_PLAIN));
        server.expect(requestTo("https://api.github.com/repos/octocat/braces/contents/src/app/%5Bslug%5D/page.tsx?ref=" + commitSha))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess("export function Page() { return null; }\n", MediaType.TEXT_PLAIN));

        RepositoryInspectResponse response = service.inspectRepository("https://github.com/octocat/braces");

        assertThat(response.repository()).isEqualTo("octocat/braces");
        assertThat(response.totalFilesReturned()).isEqualTo(2);
        Map<String, RepositoryMetric> byId = response.metrics().stream()
                .collect(Collectors.toMap(RepositoryMetric::id, m -> m));
        assertThat(byId.get("source_files").value()).isEqualTo(2);
        assertThat(byId.get("source_files").status()).isEqualTo("MEASURED");
        server.verify();
    }

    @Test
    void inspectRepository_reusesCachedSnapshotForSameRepoAndCommit() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15, 1);
        OsvProperties cachedOsv = new OsvProperties("https://api.osv.dev", 15, false, 1800L);
        GitHubRepositoryInspectService service = new GitHubRepositoryInspectService(
                builder.build(),
                properties,
                objectMapper,
                metricsAnalyzer,
                scoringService,
                deepCodeAnalyzer,
                dependencyAnalyzer,
                disabledVulnerabilityScanner,
                securityCodeScanner,
                securityDashboardService,
                fileSecurityReportService,
                cachedOsv
        );

        String commitSha = "abcdef1234567890";
        server.expect(requestTo("https://api.github.com/repos/octocat/cached"))
                .andRespond(withSuccess("{\"full_name\":\"octocat/cached\",\"default_branch\":\"main\"}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/cached/branches/main"))
                .andRespond(withSuccess("{\"commit\":{\"sha\":\"" + commitSha + "\"}}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/cached/git/trees/" + commitSha + "?recursive=1"))
                .andRespond(withSuccess(
                        "{\"truncated\":false,\"tree\":[{\"path\":\"src/a.ts\",\"type\":\"blob\",\"size\":20}]}",
                        MediaType.APPLICATION_JSON
                ));
        server.expect(requestTo("https://api.github.com/repos/octocat/cached/contents/src/a.ts?ref=" + commitSha))
                .andRespond(withSuccess("export const x = 1;\n", MediaType.TEXT_PLAIN));

        // Second call only resolves repo + branch HEAD, then hits snapshot cache (no tree or contents calls).
        server.expect(requestTo("https://api.github.com/repos/octocat/cached"))
                .andRespond(withSuccess("{\"full_name\":\"octocat/cached\",\"default_branch\":\"main\"}", MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.github.com/repos/octocat/cached/branches/main"))
                .andRespond(withSuccess("{\"commit\":{\"sha\":\"" + commitSha + "\"}}", MediaType.APPLICATION_JSON));

        RepositoryInspectResponse first = service.inspectRepository("https://github.com/octocat/cached");
        RepositoryInspectResponse second = service.inspectRepository("https://github.com/octocat/cached");

        assertThat(first.commitSha()).isEqualTo(commitSha);
        assertThat(second).isEqualTo(first);
        server.verify();
    }

    @Test
    void inspectRepository_boundedConcurrencyReducesMultiFileReadLatency() {
        String commitSha = "1122334455667788";
        AtomicInteger contentRequests = new AtomicInteger();
        ClientHttpRequestFactory delayedFactory = new ClientHttpRequestFactory() {
            @Override
            public ClientHttpRequest createRequest(URI uri, HttpMethod httpMethod) {
                return new MockClientHttpRequest(httpMethod, uri) {
                    @Override
                    protected ClientHttpResponse executeInternal() throws IOException {
                        String path = uri.getPath();
                        String body;
                        MediaType contentType = MediaType.APPLICATION_JSON;
                        if (path.endsWith("/repos/octocat/perf")) {
                            body = "{\"full_name\":\"octocat/perf\",\"default_branch\":\"main\"}";
                        } else if (path.endsWith("/branches/main")) {
                            body = "{\"commit\":{\"sha\":\"" + commitSha + "\"}}";
                        } else if (path.contains("/git/trees/")) {
                            body = """
                                    {
                                      "truncated": false,
                                      "tree": [
                                        {"path": "src/f1.ts", "type": "blob", "size": 25},
                                        {"path": "src/f2.ts", "type": "blob", "size": 25},
                                        {"path": "src/f3.ts", "type": "blob", "size": 25},
                                        {"path": "src/f4.ts", "type": "blob", "size": 25},
                                        {"path": "src/f5.ts", "type": "blob", "size": 25},
                                        {"path": "src/f6.ts", "type": "blob", "size": 25}
                                      ]
                                    }
                                    """;
                        } else {
                            contentRequests.incrementAndGet();
                            try {
                                Thread.sleep(60L);
                            } catch (InterruptedException ex) {
                                Thread.currentThread().interrupt();
                            }
                            body = "export const val = 1;\n";
                            contentType = MediaType.TEXT_PLAIN;
                        }
                        MockClientHttpResponse response = new MockClientHttpResponse(
                                new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)),
                                HttpStatus.OK
                        );
                        response.getHeaders().setContentType(contentType);
                        return response;
                    }
                };
            }
        };

        RestClient restClient = RestClient.builder()
                .baseUrl("https://api.github.com")
                .requestFactory(delayedFactory)
                .build();

        GitHubRepositoryInspectService seqService = new GitHubRepositoryInspectService(
                restClient,
                new GitHubProperties("", "", List.of(), "https://api.github.com", 15, 1),
                objectMapper, metricsAnalyzer, scoringService, deepCodeAnalyzer,
                dependencyAnalyzer, disabledVulnerabilityScanner, securityCodeScanner,
                securityDashboardService, fileSecurityReportService
        );
        GitHubRepositoryInspectService concService = new GitHubRepositoryInspectService(
                restClient,
                new GitHubProperties("", "", List.of(), "https://api.github.com", 15, 4),
                objectMapper, metricsAnalyzer, scoringService, deepCodeAnalyzer,
                dependencyAnalyzer, disabledVulnerabilityScanner, securityCodeScanner,
                securityDashboardService, fileSecurityReportService
        );

        long seqStart = System.nanoTime();
        RepositoryInspectResponse seqResp = seqService.inspectRepository("https://github.com/octocat/perf");
        long seqMs = (System.nanoTime() - seqStart) / 1_000_000L;

        long concStart = System.nanoTime();
        RepositoryInspectResponse concResp = concService.inspectRepository("https://github.com/octocat/perf");
        long concMs = (System.nanoTime() - concStart) / 1_000_000L;

        System.out.println("PERF_BENCHMARK sequentialMs=" + seqMs + " concurrent4Ms=" + concMs);
        assertThat(contentRequests.get()).isEqualTo(12);
        assertThat(concResp.totalFilesReturned()).isEqualTo(seqResp.totalFilesReturned());
        assertThat(concResp.metrics()).isEqualTo(seqResp.metrics());
        assertThat(concMs).isLessThan(seqMs);
    }
}
