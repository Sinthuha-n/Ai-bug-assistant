package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.DraftBugReportRequest;
import com.planora.bugassistant.dto.DraftBugReportResponse;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/bug-reports")
public class BugReportController {

    private static final DraftBugReportResponse SAMPLE_DRAFT = new DraftBugReportResponse(
            "Task returns to To Do after refreshing the Kanban board",
            "After moving a task to In Progress, refreshing the board shows it in To Do again.",
            "The task should stay in In Progress after refreshing.",
            List.of("Which browser were you using?", "Does this happen every time?")
    );

    @PostMapping("/draft")
    public DraftBugReportResponse generateDraft(@Valid @RequestBody DraftBugReportRequest request) {
        return SAMPLE_DRAFT;
    }
}
