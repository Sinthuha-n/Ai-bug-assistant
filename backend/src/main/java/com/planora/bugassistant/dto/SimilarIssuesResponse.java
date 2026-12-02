package com.planora.bugassistant.dto;

import java.util.List;

public record SimilarIssuesResponse(
        String searchMode,
        List<SimilarIssueMatch> matches
) {
}
