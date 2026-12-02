package com.planora.bugassistant.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.config.SecurityConfig;
import com.planora.bugassistant.dto.PublishGitHubIssueResponse;
import com.planora.bugassistant.service.GitHubIssueService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(GitHubController.class)
@Import(SecurityConfig.class)
@EnableConfigurationProperties(HostedProperties.class)
class GitHubControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private GitHubIssueService gitHubIssueService;

    @Test
    void listAllowedRepositories_returnsConfiguredRepositories() throws Exception {
        when(gitHubIssueService.getAllowedRepositories()).thenReturn(List.of("acme/bug-test"));

        mockMvc.perform(get("/api/github/repositories"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value("acme/bug-test"));
    }

    @Test
    void publishIssue_returnsIssueNumberAndUrl() throws Exception {
        when(gitHubIssueService.publishIssue(any()))
                .thenReturn(new PublishGitHubIssueResponse(42, "https://github.com/acme/bug-test/issues/42", "acme/bug-test"));

        mockMvc.perform(post("/api/github/issues")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "repository": "acme/bug-test",
                                  "title": "Edited bug title",
                                  "body": "## Actual behaviour\\n\\nSomething broke."
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.issueNumber").value(42))
                .andExpect(jsonPath("$.url").value("https://github.com/acme/bug-test/issues/42"))
                .andExpect(jsonPath("$.repository").value("acme/bug-test"));
    }

    @Test
    void publishIssue_returnsBadRequestWhenTitleBlank() throws Exception {
        mockMvc.perform(post("/api/github/issues")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "repository": "acme/bug-test",
                                  "title": "   ",
                                  "body": "## Actual behaviour"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("title must not be blank"));

        verifyNoInteractions(gitHubIssueService);
    }
}
