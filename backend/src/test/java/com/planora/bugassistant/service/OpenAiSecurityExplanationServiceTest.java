package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.OpenAiProperties;
import com.planora.bugassistant.dto.ExplainSecurityFindingResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.service.RepositoryAnalysisStore.VerifiedFindingContext;
import java.net.SocketTimeoutException;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

class OpenAiSecurityExplanationServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final OpenAiProperties props = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);

    @Test
    void explain_masksSecretsPreservesSeverityAndFlagsHallucinatedVersions() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiSecurityExplanationService service = new OpenAiSecurityExplanationService(builder.build(), props, objectMapper);

        String rawSecret = "sk-proj1234567890abcdef123456";
        VerifiedFindingContext ctx = new VerifiedFindingContext(
                "GHSA-jf85-cpcp-j695",
                "DEPENDENCY",
                "Dependency Vulnerability",
                "HIGH",
                "CONFIRMED",
                "frontend/package-lock.json",
                null,
                null,
                "lodash",
                "4.17.20",
                List.of("4.17.21"),
                List.of("CVE-2021-23337"),
                List.of("https://github.com/advisories/GHSA-jf85-cpcp-j695"),
                "const key = \"" + rawSecret + "\";",
                "Command injection in lodash"
        );

        String aiPayload = """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "{\\"simpleExplanation\\":\\"Lodash template allows command injection.\\",\\"securityImpact\\":\\"Arbitrary code execution.\\",\\"detectionReason\\":\\"Matched lodash@4.17.20 in OSV.\\",\\"remediationSteps\\":[\\"Upgrade lodash to 9.9.9 or 4.17.21.\\"],\\"suggestedCorrection\\":\\"npm install lodash@4.17.21\\",\\"verificationChecklist\\":[\\"Run npm test\\"],\\"limitationsAndQuestions\\":[\\"Check template usage.\\"]}"
                      }
                    }
                  ]
                }
                """;

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().string(not(Matchers.containsString(rawSecret))))
                .andRespond(withSuccess(aiPayload, MediaType.APPLICATION_JSON));

        ExplainSecurityFindingResponse response = service.explain(ctx);

        assertThat(response.severity()).isEqualTo("HIGH");
        assertThat(response.verifiedFixedVersions()).containsExactly("4.17.21");
        assertThat(response.sanitizedEvidence()).doesNotContain(rawSecret);
        assertThat(response.sanitizedEvidence()).contains("sk-****");
        assertThat(response.limitationsAndQuestions())
                .anyMatch(msg -> msg.contains("version outside verified OSV fixed versions"));
        server.verify();
    }

    @Test
    void explain_notesMissingEvidenceAndRejectsInvalidAiJson() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        OpenAiSecurityExplanationService service = new OpenAiSecurityExplanationService(builder.build(), props, objectMapper);

        VerifiedFindingContext ctx = new VerifiedFindingContext(
                "SEC-TLS-001", "SOURCE_CODE", "Insecure TLS", "CRITICAL", "HIGH",
                "src/net.ts", 5, 5, null, null, List.of(), List.of(), List.of(),
                "", "Disabled TLS verification"
        );

        String validNoEvidence = """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "{\\"simpleExplanation\\":\\"TLS checks disabled.\\",\\"securityImpact\\":\\"MITM risk.\\",\\"detectionReason\\":\\"Found rejectUnauthorized: false.\\",\\"remediationSteps\\":[\\"Remove override.\\"],\\"suggestedCorrection\\":\\"\\",\\"verificationChecklist\\":[\\"Test HTTPS connection.\\"],\\"limitationsAndQuestions\\":[]}"
                      }
                    }
                  ]
                }
                """;
        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withSuccess(validNoEvidence, MediaType.APPLICATION_JSON));
        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withSuccess("{\"choices\":[{\"message\":{\"content\":\"not-json\"}}]}", MediaType.APPLICATION_JSON));

        ExplainSecurityFindingResponse ok = service.explain(ctx);
        assertThat(ok.limitationsAndQuestions())
                .anyMatch(msg -> msg.contains("snippet evidence was unavailable"));

        assertThatThrownBy(() -> service.explain(ctx))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY));
        server.verify();
    }

    @Test
    void explain_handlesMissingKeyRateLimitAndTimeout() {
        VerifiedFindingContext ctx = new VerifiedFindingContext(
                "SEC-XSS-001", "SOURCE_CODE", "Unsafe HTML Rendering", "MEDIUM", "MEDIUM",
                "src/App.tsx", 12, 12, null, null, List.of(), List.of(), List.of(),
                "el.innerHTML = x;", "XSS risk"
        );

        OpenAiProperties missingKeyProps = new OpenAiProperties("", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);
        OpenAiSecurityExplanationService noKeyService = new OpenAiSecurityExplanationService(RestClient.builder().build(), missingKeyProps, objectMapper);
        assertThatThrownBy(() -> noKeyService.explain(ctx))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));

        RestClient.Builder rateLimitBuilder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer rateLimitServer = MockRestServiceServer.bindTo(rateLimitBuilder).build();
        rateLimitServer.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));
        OpenAiSecurityExplanationService rateLimitService = new OpenAiSecurityExplanationService(rateLimitBuilder.build(), props, objectMapper);
        assertThatThrownBy(() -> rateLimitService.explain(ctx))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

        RestClient.Builder timeoutBuilder = RestClient.builder()
                .baseUrl("https://api.openai.com")
                .requestFactory((uri, m) -> {
                    throw new ResourceAccessException("timeout", new SocketTimeoutException("Read timed out"));
                });
        OpenAiSecurityExplanationService timeoutService = new OpenAiSecurityExplanationService(timeoutBuilder.build(), props, objectMapper);
        assertThatThrownBy(() -> timeoutService.explain(ctx))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT));
    }
}
