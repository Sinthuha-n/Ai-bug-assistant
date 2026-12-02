package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.OpenAiProperties;
import com.planora.bugassistant.dto.DraftBugReportResponse;
import com.planora.bugassistant.dto.QuestionAnswer;
import com.planora.bugassistant.dto.RefineDraftRequest;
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

class OpenAiBugReportDraftServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();

    @Test
    void generateDraft_parsesValidStructuredOutput() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiProperties properties = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiBugReportDraftService service = new OpenAiBugReportDraftService(builder.build(), properties, objectMapper);

        String draftJson = """
                {
                  "title": "Board fails to load or respond",
                  "actualBehaviour": "The board does not work as reported by the user.",
                  "expectedBehaviour": "",
                  "missingQuestions": ["What specific action fails on the board?", "What did you expect to happen?"]
                }
                """;
        String openAiPayload = objectMapper.writeValueAsString(
                java.util.Map.of("choices", java.util.List.of(
                        java.util.Map.of("message", java.util.Map.of("content", draftJson))
                ))
        );

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer test-key"))
                .andExpect(content().string(containsString("\"type\":\"json_schema\"")))
                .andExpect(content().string(containsString("Board work aagala")))
                .andRespond(withSuccess(openAiPayload, MediaType.APPLICATION_JSON));

        DraftBugReportResponse result = service.generateDraft("Board work aagala");

        assertThat(result.title()).isEqualTo("Board fails to load or respond");
        assertThat(result.actualBehaviour()).isEqualTo("The board does not work as reported by the user.");
        assertThat(result.expectedBehaviour()).isEmpty();
        assertThat(result.missingQuestions()).containsExactly(
                "What specific action fails on the board?",
                "What did you expect to happen?"
        );
        server.verify();
    }

    @Test
    void generateDraft_allowsEmptyExpectedBehaviourAndEmptyMissingQuestions() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiProperties properties = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiBugReportDraftService service = new OpenAiBugReportDraftService(builder.build(), properties, objectMapper);

        String draftJson = """
                {
                  "title": "Save button stays disabled after editing title",
                  "actualBehaviour": "The Save button remains disabled after changing the ticket title.",
                  "expectedBehaviour": "The Save button should become enabled when the title changes.",
                  "missingQuestions": []
                }
                """;
        String openAiPayload = objectMapper.writeValueAsString(
                java.util.Map.of("choices", java.util.List.of(
                        java.util.Map.of("message", java.util.Map.of("content", draftJson))
                ))
        );

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withSuccess(openAiPayload, MediaType.APPLICATION_JSON));

        DraftBugReportResponse result = service.generateDraft("Save button stays disabled");

        assertThat(result.missingQuestions()).isEmpty();
        server.verify();
    }

    @Test
    void generateDraft_throwsServiceUnavailableWhenApiKeyMissing() {
        RestClient client = RestClient.builder().baseUrl("https://api.openai.com").build();
        OpenAiProperties properties = new OpenAiProperties("", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiBugReportDraftService service = new OpenAiBugReportDraftService(client, properties, objectMapper);

        assertThatThrownBy(() -> service.generateDraft("Board work aagala"))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> {
                    DraftGenerationException dge = (DraftGenerationException) ex;
                    assertThat(dge.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(dge.getMessage()).contains("OpenAI API key is not configured");
                });
    }

    @Test
    void generateDraft_throwsBadGatewayOnProviderHttpError() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiProperties properties = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiBugReportDraftService service = new OpenAiBugReportDraftService(builder.build(), properties, objectMapper);

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withServerError());

        assertThatThrownBy(() -> service.generateDraft("Board work aagala"))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> {
                    DraftGenerationException dge = (DraftGenerationException) ex;
                    assertThat(dge.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(dge.getMessage()).contains("500");
                });
        server.verify();
    }

    @Test
    void generateDraft_throwsGatewayTimeoutOnSocketTimeout() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiProperties properties = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiBugReportDraftService service = new OpenAiBugReportDraftService(builder.build(), properties, objectMapper);

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(request -> {
                    throw new ResourceAccessException("Read timed out", new SocketTimeoutException("Read timed out"));
                });

        assertThatThrownBy(() -> service.generateDraft("Board work aagala"))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> {
                    DraftGenerationException dge = (DraftGenerationException) ex;
                    assertThat(dge.getStatus()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT);
                    assertThat(dge.getMessage()).contains("timed out");
                });
        server.verify();
    }

    @Test
    void generateDraft_throwsBadGatewayWhenProviderReturnsBlankTitle() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiProperties properties = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiBugReportDraftService service = new OpenAiBugReportDraftService(builder.build(), properties, objectMapper);

        String invalidDraftJson = """
                {
                  "title": "   ",
                  "actualBehaviour": "Board does not load.",
                  "expectedBehaviour": "",
                  "missingQuestions": []
                }
                """;
        String openAiPayload = objectMapper.writeValueAsString(
                java.util.Map.of("choices", java.util.List.of(
                        java.util.Map.of("message", java.util.Map.of("content", invalidDraftJson))
                ))
        );

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withSuccess(openAiPayload, MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> service.generateDraft("Board work aagala"))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> {
                    DraftGenerationException dge = (DraftGenerationException) ex;
                    assertThat(dge.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(dge.getMessage()).contains("incomplete draft");
                });
        server.verify();
    }

    @Test
    void refineDraft_sendsReportCurrentDraftAndAnswersAndParsesRefinedResponse() throws Exception {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiProperties properties = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiBugReportDraftService service = new OpenAiBugReportDraftService(builder.build(), properties, objectMapper);

        String refinedJson = """
                {
                  "title": "Board fails to load in Chrome",
                  "actualBehaviour": "The Kanban board fails to load in Chrome 131.",
                  "expectedBehaviour": "",
                  "missingQuestions": ["Does this happen every time?"]
                }
                """;
        String openAiPayload = objectMapper.writeValueAsString(
                java.util.Map.of("choices", java.util.List.of(
                        java.util.Map.of("message", java.util.Map.of("content", refinedJson))
                ))
        );

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().string(containsString("Board work aagala")))
                .andExpect(content().string(containsString("Edited draft title")))
                .andExpect(content().string(containsString("Chrome 131")))
                .andRespond(withSuccess(openAiPayload, MediaType.APPLICATION_JSON));

        RefineDraftRequest request = new RefineDraftRequest(
                "Board work aagala",
                new DraftBugReportResponse(
                        "Edited draft title",
                        "The board does not work.",
                        "",
                        List.of("Which browser were you using?", "Does this happen every time?")
                ),
                List.of(new QuestionAnswer("Which browser were you using?", "Chrome 131"))
        );

        DraftBugReportResponse result = service.refineDraft(request);

        assertThat(result.title()).isEqualTo("Board fails to load in Chrome");
        assertThat(result.missingQuestions()).containsExactly("Does this happen every time?");
        server.verify();
    }
}
