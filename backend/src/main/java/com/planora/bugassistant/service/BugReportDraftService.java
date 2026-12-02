package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.DraftBugReportResponse;
import com.planora.bugassistant.dto.RefineDraftRequest;

public interface BugReportDraftService {

    DraftBugReportResponse generateDraft(String reportText);

    DraftBugReportResponse refineDraft(RefineDraftRequest request);
}
