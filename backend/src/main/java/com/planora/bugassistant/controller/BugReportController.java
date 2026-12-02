package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.DraftBugReportRequest;
import com.planora.bugassistant.dto.DraftBugReportResponse;
import com.planora.bugassistant.dto.RefineDraftRequest;
import com.planora.bugassistant.service.BugReportDraftService;
import com.planora.bugassistant.service.QuotaService;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/bug-reports")
public class BugReportController {

    private final BugReportDraftService draftService;
    private final QuotaService quotaService;

    public BugReportController(BugReportDraftService draftService, QuotaService quotaService) {
        this.draftService = draftService;
        this.quotaService = quotaService;
    }

    @PostMapping("/draft")
    public DraftBugReportResponse generateDraft(
            @Valid @RequestBody DraftBugReportRequest request,
            Authentication authentication
    ) {
        return quotaService.executeWithQuota(
                authentication,
                "draft",
                () -> draftService.generateDraft(request.reportText())
        );
    }

    @PostMapping("/refine")
    public DraftBugReportResponse refineDraft(
            @Valid @RequestBody RefineDraftRequest request,
            Authentication authentication
    ) {
        return quotaService.executeWithQuota(
                authentication,
                "refine",
                () -> draftService.refineDraft(request)
        );
    }
}
