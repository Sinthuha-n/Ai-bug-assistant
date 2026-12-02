package com.planora.bugassistant.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(BugReportController.class)
class BugReportControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void generateDraft_returnsSampleDraftForValidReportText() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"reportText":"moved card to in progress, refreshed page, went back to todo"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Task returns to To Do after refreshing the Kanban board"))
                .andExpect(jsonPath("$.actualBehaviour").value("After moving a task to In Progress, refreshing the board shows it in To Do again."))
                .andExpect(jsonPath("$.expectedBehaviour").value("The task should stay in In Progress after refreshing."))
                .andExpect(jsonPath("$.missingQuestions[0]").value("Which browser were you using?"))
                .andExpect(jsonPath("$.missingQuestions[1]").value("Does this happen every time?"));
    }

    @Test
    void generateDraft_returnsBadRequestForMissingReportText() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void generateDraft_returnsBadRequestForWhitespaceOnlyReportText() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reportText\":\"   \\n\\t  \"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void generateDraft_returnsBadRequestForEmptyBody() throws Exception {
        mockMvc.perform(post("/api/bug-reports/draft")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(""))
                .andExpect(status().isBadRequest());
    }
}
