package com.planora.bugassistant.dto;

public record PublishGitHubIssueResponse(
        int issueNumber,
        String url,
        String repository
) {
}
