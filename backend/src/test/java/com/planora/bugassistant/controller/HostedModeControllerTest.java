package com.planora.bugassistant.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.config.SecurityConfig;
import com.planora.bugassistant.dto.DraftBugReportResponse;
import com.planora.bugassistant.repository.QuotaRepository;
import com.planora.bugassistant.service.BugReportDraftService;
import com.planora.bugassistant.service.GitHubIssueService;
import com.planora.bugassistant.service.IssueSearchService;
import com.planora.bugassistant.service.QuotaService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest({BugReportController.class, GitHubController.class, IssueController.class})
@Import({SecurityConfig.class, QuotaService.class})
@EnableConfigurationProperties(HostedProperties.class)
@TestPropertySource(properties = {
        "app.hosted.enabled=true",
        "app.hosted.daily-quota=1",
        "app.hosted.duplicate-search-enabled=true",
        "app.hosted.allowed-projects=planora-web"
})
class HostedModeControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private BugReportDraftService draftService;

    @MockitoBean
    private GitHubIssueService gitHubIssueService;

    @MockitoBean
    private IssueSearchService issueSearchService;

    @MockitoBean
    private QuotaRepository quotaRepository;

    @Test
    void unauthenticatedRequestsToAiEndpointsAreRejected() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reportText\":\"Board broken\"}"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(post("/api/bug-reports/refine")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reportText\":\"Board broken\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void authenticatedUserCanGenerateAndHits429WhenQuotaExhausted() throws Exception {
        when(quotaRepository.tryConsumeDailyQuota("user-abc", 1)).thenReturn(true, false);
        when(draftService.generateDraft("Board broken")).thenReturn(new DraftBugReportResponse(
                "Board broken",
                "Board fails to load.",
                "",
                List.of("Which browser?")
        ));

        mockMvc.perform(post("/api/bug-reports/draft")
                        .with(jwt().jwt(jwt -> jwt.subject("user-abc")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reportText\":\"Board broken\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Board broken"));

        mockMvc.perform(post("/api/bug-reports/draft")
                        .with(jwt().jwt(jwt -> jwt.subject("user-abc")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reportText\":\"Board broken\"}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.message").value("Daily AI request limit (1) reached. Please try again tomorrow."));
    }

    @Test
    void githubPublishingIsDeniedInHostedMode() throws Exception {
        mockMvc.perform(get("/api/github/repositories")
                        .with(jwt().jwt(jwt -> jwt.subject("user-abc"))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/github/issues")
                        .with(jwt().jwt(jwt -> jwt.subject("user-abc")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"repository\":\"acme/test\",\"title\":\"Bug\",\"body\":\"Details\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void hostedDuplicateSearchEnforcesAllowedProjects() throws Exception {
        mockMvc.perform(post("/api/issues/similar")
                        .with(jwt().jwt(jwt -> jwt.subject("user-abc")))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"projectId\":\"forbidden-project\",\"title\":\"Bug\"}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Access to the selected project is not allowed in hosted mode."));
    }
}
