package com.planora.bugassistant.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.config.SecurityConfig;
import com.planora.bugassistant.dto.DraftBugReportResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.service.BugReportDraftService;
import com.planora.bugassistant.service.QuotaService;
import java.util.List;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(BugReportController.class)
@Import(SecurityConfig.class)
@EnableConfigurationProperties(HostedProperties.class)
class BugReportControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private BugReportDraftService draftService;

    @MockitoBean
    private QuotaService quotaService;

    @BeforeEach
    void setUpQuotaPassthrough() {
        when(quotaService.executeWithQuota(any(), any(), any()))
                .thenAnswer(invocation -> {
                    Supplier<?> supplier = invocation.getArgument(2);
                    return supplier.get();
                });
    }

    @Test
    void generateDraft_returnsDraftFromServiceForValidReportText() throws Exception {
        String reportText = "moved card to in progress, refreshed page, went back to todo";
        DraftBugReportResponse response = new DraftBugReportResponse(
                "Task returns to To Do after refreshing board",
                "Moving a task to In Progress reverts to To Do after a page refresh.",
                "The task should remain in In Progress after refreshing.",
                List.of("Which browser were you using?")
        );
        when(draftService.generateDraft(reportText)).thenReturn(response);

        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reportText":"moved card to in progress, refreshed page, went back to todo"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Task returns to To Do after refreshing board"))
                .andExpect(jsonPath("$.actualBehaviour").value("Moving a task to In Progress reverts to To Do after a page refresh."))
                .andExpect(jsonPath("$.expectedBehaviour").value("The task should remain in In Progress after refreshing."))
                .andExpect(jsonPath("$.missingQuestions[0]").value("Which browser were you using?"));
    }

    @Test
    void generateDraft_returnsBadRequestForMissingReportText() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("reportText must not be blank"));

        verifyNoInteractions(draftService);
    }

    @Test
    void generateDraft_returnsBadRequestForWhitespaceOnlyReportText() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reportText\":\"   \\n\\t  \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("reportText must not be blank"));

        verifyNoInteractions(draftService);
    }

    @Test
    void generateDraft_returnsBadRequestForEmptyBody() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Request body is missing or malformed JSON."));

        verifyNoInteractions(draftService);
    }

    @Test
    void generateDraft_returnsErrorStatusAndMessageWhenServiceFails() throws Exception {
        when(draftService.generateDraft("Board work aagala"))
                .thenThrow(new DraftGenerationException(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "OpenAI API key is not configured on the backend."
                ));

        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reportText\":\"Board work aagala\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.message").value("OpenAI API key is not configured on the backend."));
    }

    @Test
    void refineDraft_returnsRefinedDraftForValidRequest() throws Exception {
        DraftBugReportResponse refined = new DraftBugReportResponse(
                "Task reverts to To Do on Chrome after refreshing board",
                "Moving a task to In Progress reverts to To Do after refreshing in Chrome.",
                "The task should remain in In Progress after refreshing.",
                List.of("Does this happen every time?")
        );
        when(draftService.refineDraft(any())).thenReturn(refined);

        mockMvc.perform(post("/api/bug-reports/refine")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reportText": "moved card to in progress, refreshed page",
                                  "currentDraft": {
                                    "title": "Task reverts to To Do",
                                    "actualBehaviour": "Moving a task to In Progress reverts to To Do.",
                                    "expectedBehaviour": "The task should remain in In Progress after refreshing.",
                                    "missingQuestions": ["Which browser were you using?", "Does this happen every time?"]
                                  },
                                  "answers": [
                                    {"question": "Which browser were you using?", "answer": "Chrome 131"}
                                  ]
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Task reverts to To Do on Chrome after refreshing board"))
                .andExpect(jsonPath("$.missingQuestions.length()").value(1))
                .andExpect(jsonPath("$.missingQuestions[0]").value("Does this happen every time?"));
    }

    @Test
    void refineDraft_returnsBadRequestWhenAnswersAreEmpty() throws Exception {
        mockMvc.perform(post("/api/bug-reports/refine")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reportText": "moved card to in progress",
                                  "currentDraft": {
                                    "title": "Task reverts to To Do",
                                    "actualBehaviour": "Moving a task to In Progress reverts to To Do.",
                                    "expectedBehaviour": "",
                                    "missingQuestions": ["Which browser were you using?"]
                                  },
                                  "answers": []
                                }
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("answers must not be empty"));

        verifyNoInteractions(draftService);
    }
}
