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
import com.planora.bugassistant.dto.IssueImportResponse;
import com.planora.bugassistant.dto.SimilarIssueMatch;
import com.planora.bugassistant.dto.SimilarIssuesResponse;
import com.planora.bugassistant.service.IssueSearchService;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(IssueController.class)
@Import(SecurityConfig.class)
@EnableConfigurationProperties(HostedProperties.class)
class IssueControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private IssueSearchService issueSearchService;

    @Test
    void listProjects_returnsDistinctProjects() throws Exception {
        when(issueSearchService.listProjects()).thenReturn(List.of("planora-mobile", "planora-web"));

        mockMvc.perform(get("/api/projects"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0]").value("planora-mobile"))
                .andExpect(jsonPath("$[1]").value("planora-web"));
    }

    @Test
    void importIssues_returnsCountsForValidPayload() throws Exception {
        when(issueSearchService.importIssues(any())).thenReturn(new IssueImportResponse(2, 0));

        mockMvc.perform(post("/api/issues/import")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "issues": [
                                    {
                                      "projectId": "planora-web",
                                      "issueId": "WEB-1",
                                      "title": "Board refresh bug",
                                      "description": "Task returns to To Do after refresh",
                                      "url": "https://example.com/issues/WEB-1"
                                    },
                                    {
                                      "projectId": "planora-web",
                                      "issueId": "WEB-2",
                                      "title": "Invoice 404",
                                      "description": "Download invoice returns 404"
                                    }
                                  ]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.importedCount").value(2))
                .andExpect(jsonPath("$.embeddedCount").value(0));
    }

    @Test
    void importIssues_returnsBadRequestForEmptyIssuesList() throws Exception {
        mockMvc.perform(post("/api/issues/import")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"issues\":[]}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("issues must not be empty"));

        verifyNoInteractions(issueSearchService);
    }

    @Test
    void findSimilarIssues_returnsTopMatches() throws Exception {
        when(issueSearchService.findSimilarIssues(any())).thenReturn(new SimilarIssuesResponse(
                "full_text",
                List.of(new SimilarIssueMatch(
                        "planora-web",
                        "WEB-1",
                        "Board refresh bug",
                        "https://example.com/issues/WEB-1",
                        0.75
                ))
        ));

        mockMvc.perform(post("/api/issues/similar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "projectId": "planora-web",
                                  "title": "Task reverts on refresh",
                                  "actualBehaviour": "Board resets task status after reload",
                                  "expectedBehaviour": ""
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.searchMode").value("full_text"))
                .andExpect(jsonPath("$.matches[0].issueId").value("WEB-1"));
    }

    @Test
    void findSimilarIssues_returnsBadRequestWhenProjectIdBlank() throws Exception {
        mockMvc.perform(post("/api/issues/similar")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "projectId": "  ",
                                  "title": "Task reverts on refresh"
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("projectId must not be blank"));

        verifyNoInteractions(issueSearchService);
    }
}
