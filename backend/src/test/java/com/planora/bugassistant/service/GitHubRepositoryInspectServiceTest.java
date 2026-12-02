package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.headerDoesNotExist;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withResourceNotFound;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.GitHubProperties;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class GitHubRepositoryInspectServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void inspectRepository_fetchesSnapshotAndExcludesGeneratedPaths() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service =
                new GitHubRepositoryInspectService(builder.build(), properties, objectMapper);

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
                        "{\"commit\":{\"sha\":\"abc1234567890def\"}}",
                        MediaType.APPLICATION_JSON
                ));

        server.expect(requestTo("https://api.github.com/repos/octocat/Hello-World/git/trees/abc1234567890def?recursive=1"))
                .andExpect(method(HttpMethod.GET))
                .andRespond(withSuccess(
                        """
                        {
                          "truncated": false,
                          "tree": [
                            {"path": "src", "type": "tree"},
                            {"path": "README.md", "type": "blob", "size": 512},
                            {"path": "src/App.tsx", "type": "blob", "size": 1024},
                            {"path": "frontend/node_modules/react/index.js", "type": "blob", "size": 999},
                            {"path": "frontend/dist/index.html", "type": "blob", "size": 200},
                            {"path": "backend/target/app.jar", "type": "blob", "size": 50000}
                          ]
                        }
                        """,
                        MediaType.APPLICATION_JSON
                ));

        RepositoryInspectResponse response =
                service.inspectRepository("https://github.com/octocat/Hello-World.git/");

        assertThat(response.repository()).isEqualTo("octocat/Hello-World");
        assertThat(response.defaultBranch()).isEqualTo("main");
        assertThat(response.commitSha()).isEqualTo("abc1234567890def");
        assertThat(response.shortSha()).isEqualTo("abc1234");
        assertThat(response.truncated()).isFalse();
        assertThat(response.files()).extracting("path")
                .containsExactly("README.md", "src/App.tsx");
        server.verify();
    }

    @Test
    void inspectRepository_rejectsMalformedAndNonRootUrlsWithoutOutgoingRequests() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service =
                new GitHubRepositoryInspectService(builder.build(), properties, objectMapper);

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

        // Confirm zero outgoing HTTP requests were made.
        server.verify();
    }

    @Test
    void inspectRepository_mapsMissingRepoTo404() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("", "", List.of(), "https://api.github.com", 15);
        GitHubRepositoryInspectService service =
                new GitHubRepositoryInspectService(builder.build(), properties, objectMapper);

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
        GitHubRepositoryInspectService service =
                new GitHubRepositoryInspectService(builder.build(), properties, objectMapper);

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
        GitHubRepositoryInspectService service =
                new GitHubRepositoryInspectService(builder.build(), properties, objectMapper);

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
}
