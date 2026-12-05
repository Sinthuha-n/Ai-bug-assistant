package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.planora.bugassistant.config.OpenAiProperties;
import com.planora.bugassistant.dto.SecurityFixTicketResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.service.RepositoryAnalysisStore.VerifiedFindingContext;
import java.util.List;
import org.hamcrest.Matchers;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class SecurityTicketServiceTest {

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final OpenAiProperties props = new OpenAiProperties("test-key", "gpt-4o-mini", "text-embedding-3-small", "https://api.openai.com", 20);

    @Test
    void generateTicket_preservesEvidenceMasksSecretsAndLabelsHeuristicFindings() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        SecurityTicketService service = new SecurityTicketService(builder.build(), props, objectMapper);

        String rawSecret = "sk-proj1234567890abcdef123456";
        VerifiedFindingContext ctx = new VerifiedFindingContext(
                "SEC-SECRET-001",
                "SOURCE_CODE",
                "Hardcoded Secrets",
                "CRITICAL",
                "HIGH",
                "src/client/api.ts",
                12,
                12,
                null,
                null,
                List.of(),
                List.of(),
                List.of(),
                "const apiKey = \"" + rawSecret + "\";",
                "Potential hardcoded API key"
        );

        String aiResponse = """
                {
                  "choices": [
                    {
                      "message": {
                        "content": "{\\"title\\":\\"Remove hardcoded API key in src/client/api.ts\\",\\"problemDescription\\":\\"A hardcoded API key was detected at line 12.\\",\\"securityImpact\\":\\"Exposed credentials allow unauthorized API usage.\\",\\"recommendedRemediation\\":\\"Load the key from environment variables.\\",\\"acceptanceCriteria\\":[\\"No literal API key in src/client/api.ts\\"],\\"verificationChecklist\\":[\\"Re-run security scan\\"],\\"limitationsAndNotes\\":[]}"
                      }
                    }
                  ]
                }
                """;

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andExpect(content().string(not(Matchers.containsString(rawSecret))))
                .andRespond(withSuccess(aiResponse, MediaType.APPLICATION_JSON));

        SecurityFixTicketResponse ticket = service.generateTicket("octocat/Hello-World", "abc1234", ctx);

        assertThat(ticket.originalSeverity()).isEqualTo("CRITICAL");
        assertThat(ticket.affectedLocationsSummary()).isEqualTo("src/client/api.ts (L12)");
        assertThat(ticket.sanitizedEvidence()).doesNotContain(rawSecret);
        assertThat(ticket.sanitizedEvidence()).contains("sk-****");
        assertThat(ticket.limitationsAndNotes())
                .anyMatch(note -> note.contains("Heuristic static analysis finding"));
        assertThat(ticket.aiGenerated()).isTrue();
        server.verify();
    }

    @Test
    void generateTicket_handlesRateLimitFailure() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.openai.com");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        SecurityTicketService service = new SecurityTicketService(builder.build(), props, objectMapper);

        VerifiedFindingContext ctx = new VerifiedFindingContext(
                "GHSA-1", "DEPENDENCY", "Dependency Vulnerability", "HIGH", "CONFIRMED",
                "package-lock.json", null, null, "lodash", "4.17.20",
                List.of("4.17.21"), List.of(), List.of(), "lodash@4.17.20", "Vuln"
        );

        server.expect(requestTo("https://api.openai.com/v1/chat/completions"))
                .andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS));

        assertThatThrownBy(() -> service.generateTicket("octocat/Hello-World", "abc1234", ctx))
                .isInstanceOf(DraftGenerationException.class)
                .satisfies(ex -> assertThat(((DraftGenerationException) ex).getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
    }
}
