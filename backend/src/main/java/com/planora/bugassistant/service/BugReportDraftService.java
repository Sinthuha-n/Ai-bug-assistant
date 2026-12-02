package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.DraftBugReportResponse;

public interface BugReportDraftService {

    DraftBugReportResponse generateDraft(String reportText);
}
