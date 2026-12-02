package com.planora.bugassistant.controller;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.dto.PublishGitHubIssueRequest;
import com.planora.bugassistant.dto.PublishGitHubIssueResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.service.GitHubIssueService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/github")
public class GitHubController {

    private final GitHubIssueService gitHubIssueService;
    private final HostedProperties hostedProperties;

    public GitHubController(GitHubIssueService gitHubIssueService, HostedProperties hostedProperties) {
        this.gitHubIssueService = gitHubIssueService;
        this.hostedProperties = hostedProperties;
    }

    @GetMapping("/repositories")
    public List<String> listAllowedRepositories() {
        ensureLocalMode();
        return gitHubIssueService.getAllowedRepositories();
    }

    @PostMapping("/issues")
    public PublishGitHubIssueResponse publishIssue(@Valid @RequestBody PublishGitHubIssueRequest request) {
        ensureLocalMode();
        return gitHubIssueService.publishIssue(request);
    }

    private void ensureLocalMode() {
        if (hostedProperties.enabled()) {
            throw new DraftGenerationException(
                    HttpStatus.FORBIDDEN,
                    "GitHub publishing is disabled in hosted mode."
            );
        }
    }
}
