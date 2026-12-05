package com.planora.bugassistant.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.config.SecurityConfig;
import com.planora.bugassistant.dto.ExplainSecurityFindingResponse;
import com.planora.bugassistant.dto.RepositoryFileEntry;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.RepositoryMetric;
import com.planora.bugassistant.dto.SecurityCompareResponse;
import com.planora.bugassistant.dto.SecurityFixTicketResponse;
import com.planora.bugassistant.service.GitHubRepositoryInspectService;
import com.planora.bugassistant.service.OpenAiSecurityExplanationService;
import com.planora.bugassistant.service.QuotaService;
import com.planora.bugassistant.service.ReportExportService;
import com.planora.bugassistant.service.RepositoryAnalysisStore;
import com.planora.bugassistant.service.RepositoryAnalysisStore.VerifiedFindingContext;
import com.planora.bugassistant.service.SecurityComparisonService;
import com.planora.bugassistant.service.SecurityTicketService;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(RepositoryController.class)
@Import(SecurityConfig.class)
@EnableConfigurationProperties(HostedProperties.class)
class RepositoryControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private GitHubRepositoryInspectService inspectService;

    @MockitoBean
    private RepositoryAnalysisStore analysisStore;

    @MockitoBean
    private OpenAiSecurityExplanationService explanationService;

    @MockitoBean
    private SecurityTicketService securityTicketService;

    @MockitoBean
    private SecurityComparisonService securityComparisonService;

    @MockitoBean
    private ReportExportService reportExportService;

    @MockitoBean
    private QuotaService quotaService;

    private RepositoryInspectResponse minimalSnapshot(String repo) {
        return new RepositoryInspectResponse(
                repo,
                "main",
                "abc123456789",
                "abc1234",
                1,
                false,
                null,
                List.of(new RepositoryFileEntry("README.md", 512L)),
                List.of(new RepositoryMetric("source_files", "Source Files", 1, "MEASURED", "files", "ok", List.of("README.md"))),
                null,
                null,
                null,
                null,
                null,
                null,
                null
        );
    }

    @Test
    void inspectRepository_returnsSnapshot() throws Exception {
        when(inspectService.inspectRepository("https://github.com/octocat/Hello-World", null))
                .thenReturn(minimalSnapshot("octocat/Hello-World"));

        mockMvc.perform(post("/api/repositories/inspect")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repositoryUrl\":\"https://github.com/octocat/Hello-World\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repository").value("octocat/Hello-World"))
                .andExpect(jsonPath("$.shortSha").value("abc1234"))
                .andExpect(jsonPath("$.files[0].path").value("README.md"));
    }

    @Test
    void inspectRepository_allowsLocalViteOriginInLocalMode() throws Exception {
        when(inspectService.inspectRepository("https://github.com/Sinthuha-n/Ai-bug-assistant", null))
                .thenReturn(minimalSnapshot("Sinthuha-n/Ai-bug-assistant"));

        mockMvc.perform(post("/api/repositories/inspect")
                        .header("Origin", "http://localhost:5173")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repositoryUrl\":\"https://github.com/Sinthuha-n/Ai-bug-assistant\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.repository").value("Sinthuha-n/Ai-bug-assistant"));
    }

    @Test
    void inspectRepository_returnsBadRequestForBlankUrl() throws Exception {
        mockMvc.perform(post("/api/repositories/inspect")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repositoryUrl\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("repositoryUrl must not be blank"));

        verifyNoInteractions(inspectService);
    }

    @Test
    void explainSecurityFinding_returnsExplanationFromAuthorizedAnalysis() throws Exception {
        RepositoryInspectResponse snapshot = minimalSnapshot("octocat/Hello-World");
        when(analysisStore.find("local", "octocat/Hello-World", "abc123456789")).thenReturn(Optional.of(snapshot));
        when(analysisStore.getCachedExplanation(eq("local"), any())).thenReturn(Optional.empty());
        when(analysisStore.resolveVerifiedFinding(eq(snapshot), any())).thenReturn(Optional.of(
                new VerifiedFindingContext(
                        "SEC-SQLI-001", "SOURCE_CODE", "SQL Injection", "HIGH", "MEDIUM",
                        "src/Dao.java", 10, 10, null, null, List.of(), List.of(), List.of(),
                        "SELECT * FROM users WHERE id = " + "id", "Potential SQLi"
                )
        ));
        when(quotaService.executeWithQuota(any(), eq("security-explain"), any()))
                .thenAnswer(inv -> ((Supplier<?>) inv.getArgument(2)).get());
        when(explanationService.explain(any())).thenReturn(new ExplainSecurityFindingResponse(
                "SEC-SQLI-001", "SOURCE_CODE", "SQL Injection", "HIGH", "MEDIUM",
                "src/Dao.java", 10, 10, null, null, List.of(), List.of(), List.of(),
                "SELECT * FROM users WHERE id = id",
                "Concatenating user input into SQL.",
                "Attackers can read or modify database data.",
                "Detected '+' concatenation in SQL string.",
                List.of("Use PreparedStatement."),
                "jdbcTemplate.query(\"SELECT * FROM users WHERE id = ?\", id);",
                List.of("Run integration tests."),
                List.of("Heuristic finding."),
                true, false
        ));

        mockMvc.perform(post("/api/repositories/security/explain")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "repository": "octocat/Hello-World",
                                  "commitSha": "abc123456789",
                                  "findingType": "SOURCE_CODE",
                                  "findingId": "SEC-SQLI-001",
                                  "filePath": "src/Dao.java",
                                  "startLine": 10
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.findingId").value("SEC-SQLI-001"))
                .andExpect(jsonPath("$.severity").value("HIGH"))
                .andExpect(jsonPath("$.aiGenerated").value(true));
    }

    @Test
    void explainSecurityFinding_returnsNotFoundWhenAnalysisMissing() throws Exception {
        when(analysisStore.find("local", "octocat/Hello-World", "missing")).thenReturn(Optional.empty());

        mockMvc.perform(post("/api/repositories/security/explain")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "repository": "octocat/Hello-World",
                                  "commitSha": "missing",
                                  "findingType": "SOURCE_CODE",
                                  "findingId": "SEC-SQLI-001"
                                }
                                """))
                .andExpect(status().isNotFound());
    }

    @Test
    void generateSecurityFixTicket_returnsStructuredTicketFromAuthorizedAnalysis() throws Exception {
        RepositoryInspectResponse snapshot = minimalSnapshot("octocat/Hello-World");
        when(analysisStore.find("local", "octocat/Hello-World", "abc123456789")).thenReturn(Optional.of(snapshot));
        when(analysisStore.resolveVerifiedFinding(eq(snapshot), any())).thenReturn(Optional.of(
                new VerifiedFindingContext(
                        "GHSA-jf85-cpcp-j695", "DEPENDENCY", "Dependency Vulnerability", "HIGH", "CONFIRMED",
                        "frontend/package-lock.json", null, null, "lodash", "4.17.20",
                        List.of("4.17.21"), List.of("CVE-2021-23337"), List.of("https://github.com/advisories/GHSA-jf85-cpcp-j695"),
                        "lodash@4.17.20", "Command injection"
                )
        ));
        when(quotaService.executeWithQuota(any(), eq("security-ticket"), any()))
                .thenAnswer(inv -> ((Supplier<?>) inv.getArgument(2)).get());
        when(securityTicketService.generateTicket(eq("octocat/Hello-World"), eq("abc123456789"), any()))
                .thenReturn(new SecurityFixTicketResponse(
                        "octocat/Hello-World", "abc123456789", "GHSA-jf85-cpcp-j695", "DEPENDENCY",
                        "Dependency Vulnerability", "HIGH", "CONFIRMED", "lodash", "4.17.20",
                        List.of("4.17.21"), List.of("https://github.com/advisories/GHSA-jf85-cpcp-j695"),
                        "frontend/package-lock.json", null, null, "lodash@4.17.20",
                        "Upgrade lodash to 4.17.21 to fix GHSA-jf85-cpcp-j695",
                        "lodash@4.17.20 is vulnerable to command injection.",
                        "Remote code execution if untrusted template options are evaluated.",
                        "frontend/package-lock.json",
                        "Upgrade lodash to 4.17.21.",
                        List.of("lodash resolves to 4.17.21"),
                        List.of("Run npm test"),
                        List.of(),
                        true
                ));

        mockMvc.perform(post("/api/repositories/security/ticket")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "repository": "octocat/Hello-World",
                                  "commitSha": "abc123456789",
                                  "findingType": "DEPENDENCY",
                                  "findingId": "GHSA-jf85-cpcp-j695",
                                  "packageName": "lodash"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.findingId").value("GHSA-jf85-cpcp-j695"))
                .andExpect(jsonPath("$.originalSeverity").value("HIGH"))
                .andExpect(jsonPath("$.title").value("Upgrade lodash to 4.17.21 to fix GHSA-jf85-cpcp-j695"));
    }

    @Test
    void compareSecuritySnapshots_returnsComparisonFromAuthorizedAnalyses() throws Exception {
        RepositoryInspectResponse base = minimalSnapshot("octocat/Hello-World");
        RepositoryInspectResponse target = minimalSnapshot("octocat/Hello-World");
        when(analysisStore.find("local", "octocat/Hello-World", "aaa1111")).thenReturn(Optional.of(base));
        when(analysisStore.find("local", "octocat/Hello-World", "bbb2222")).thenReturn(Optional.of(target));
        when(securityComparisonService.compare(eq(base), eq(target), any())).thenReturn(new SecurityCompareResponse(
                true, "SAME_REPOSITORY",
                "octocat/Hello-World", "aaa1111", "2026-12-01T00:00:00Z",
                "octocat/Hello-World", "bbb2222", "2026-12-05T00:00:00Z",
                true, "Comparable snapshots.",
                40, 15, -25,
                50.0, 25.0, -25.0,
                100, 100, 100, 100,
                Map.of(), Map.of(), Map.of(), Map.of("RESOLVED", 1),
                List.of(), List.of()
        ));

        mockMvc.perform(post("/api/repositories/security/compare")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "baselineRepository": "octocat/Hello-World",
                                  "baselineCommitSha": "aaa1111",
                                  "targetRepository": "octocat/Hello-World",
                                  "targetCommitSha": "bbb2222"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sameRepository").value(true))
                .andExpect(jsonPath("$.riskScoreDelta").value(-25));
    }

    @Test
    void exportReport_returnsPdfAndRejectsMissingAnalysis() throws Exception {
        RepositoryInspectResponse snapshot = minimalSnapshot("octocat/Hello-World");
        when(analysisStore.find("local", "octocat/Hello-World", "abc123456789")).thenReturn(Optional.of(snapshot));
        when(analysisStore.getAllCachedExplanations("local", "octocat/Hello-World", "abc123456789")).thenReturn(List.of());
        when(reportExportService.generatePdf(eq(snapshot), eq("COMPLETE"), any(), any()))
                .thenReturn("%PDF-1.4\n".getBytes());

        mockMvc.perform(post("/api/repositories/report/export")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "repository": "octocat/Hello-World",
                                  "commitSha": "abc123456789",
                                  "reportType": "COMPLETE",
                                  "format": "PDF"
                                }
                                """))
                .andExpect(status().isOk());

        when(analysisStore.find("local", "octocat/Hello-World", "missing")).thenReturn(Optional.empty());
        mockMvc.perform(post("/api/repositories/report/export")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "repository": "octocat/Hello-World",
                                  "commitSha": "missing",
                                  "reportType": "SECURITY",
                                  "format": "MARKDOWN"
                                }
                                """))
                .andExpect(status().isNotFound());
    }
}
