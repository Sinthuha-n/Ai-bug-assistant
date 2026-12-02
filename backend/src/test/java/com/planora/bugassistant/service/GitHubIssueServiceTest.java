package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.GitHubProperties;
import com.planora.bugassistant.dto.PublishGitHubIssueRequest;
import com.planora.bugassistant.dto.PublishGitHubIssueResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import java.net.SocketTimeoutException;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

class GitHubIssueServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void publishIssue_sendsEditedTitleAndBodyToAllowedRepo() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("ghp_test_secret", "", List.of("acme/bug-test"), "https://api.github.com", 15);
        GitHubIssueService service = new GitHubIssueService(builder.build(), properties, objectMapper);

        server.expect(requestTo("https://api.github.com/repos/acme/bug-test/issues"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer ghp_test_secret"))
                .andExpect(header("X-GitHub-Api-Version", "2022-11-28"))
                .andExpect(content().string(containsString("Edited bug title")))
                .andExpect(content().string(containsString("## Actual behaviour")))
                .andExpect(content().string(not(containsString("# Edited bug title"))))
                .andRespond(withSuccess(
                        "{\"number\": 17, \"html_url\": \"https://github.com/acme/bug-test/issues/17\"}",
                        MediaType.APPLICATION_JSON
                ));

        PublishGitHubIssueResponse response = service.publishIssue(new PublishGitHubIssueRequest(
                "acme/bug-test",
                "Edited bug title",
                "## Actual behaviour\n\nBoard reverts on refresh."
        ));

        assertThat(response.issueNumber()).isEqualTo(17);
        assertThat(response.url()).isEqualTo("https://github.com/acme/bug-test/issues/17");
        assertThat(response.repository()).isEqualTo("acme/bug-test");
        server.verify();
    }

    @Test
    void publishIssue_rejectsRepositoryOutsideAllowlist() {
        RestClient client = RestClient.builder().baseUrl("https://api.github.com").build();
        GitHubProperties properties = new GitHubProperties("ghp_test_secret", "", List.of("acme/bug-test"), "https://api.github.com", 15);
        GitHubIssueService service = new GitHubIssueService(client, properties, objectMapper);

        assertThatThrownBy(() -> service.publishIssue(new PublishGitHubIssueRequest(
                "other/unauthorized-repo",
                "Edited bug title",
                "## Actual behaviour"
        )))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> {
                    DraftGenerationException dge = (DraftGenerationException) ex;
                    assertThat(dge.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
                    assertThat(dge.getMessage()).contains("allowed repositories");
                });
    }

    @Test
    void publishIssue_returnsUncertainTimeoutMessageOnSocketTimeout() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.github.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        GitHubProperties properties = new GitHubProperties("ghp_test_secret", "", List.of("acme/bug-test"), "https://api.github.com", 15);
        GitHubIssueService service = new GitHubIssueService(builder.build(), properties, objectMapper);

        server.expect(requestTo("https://api.github.com/repos/acme/bug-test/issues"))
                .andRespond(request -> {
                    throw new ResourceAccessException("Read timed out", new SocketTimeoutException("Read timed out"));
                });

        assertThatThrownBy(() -> service.publishIssue(new PublishGitHubIssueRequest(
                "acme/bug-test",
                "Edited bug title",
                "## Actual behaviour"
        )))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> {
                    DraftGenerationException dge = (DraftGenerationException) ex;
                    assertThat(dge.getStatus()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
                    assertThat(dge.getMessage()).contains("outcome is uncertain");
                    assertThat(dge.getMessage()).contains("check GitHub before retrying");
                });
        server.verify();
    }
}
