package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.DraftBugReportRequest;
import com.planora.bugassistant.dto.DraftBugReportResponse;
import com.planora.bugassistant.dto.RefineDraftRequest;
import com.planora.bugassistant.service.BugReportDraftService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/bug-reports")
public class BugReportController {

    private final BugReportDraftService draftService;

    public BugReportController(BugReportDraftService draftService) {
        this.draftService = draftService;
    }

    @PostMapping("/draft")
    public DraftBugReportResponse generateDraft(@Valid @RequestBody DraftBugReportRequest request) {
        return draftService.generateDraft(request.reportText());
    }

    @PostMapping("/refine")
    public DraftBugReportResponse refineDraft(@Valid @RequestBody RefineDraftRequest request) {
        return draftService.refineDraft(request);
    }
}
