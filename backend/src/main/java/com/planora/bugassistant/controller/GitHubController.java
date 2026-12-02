package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.PublishGitHubIssueRequest;
import com.planora.bugassistant.dto.PublishGitHubIssueResponse;
import com.planora.bugassistant.service.GitHubIssueService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/github")
public class GitHubController {

    private final GitHubIssueService gitHubIssueService;

    public GitHubController(GitHubIssueService gitHubIssueService) {
        this.gitHubIssueService = gitHubIssueService;
    }

    @GetMapping("/repositories")
    public List<String> listAllowedRepositories() {
        return gitHubIssueService.getAllowedRepositories();
    }

    @PostMapping("/issues")
    public PublishGitHubIssueResponse publishIssue(@Valid @RequestBody PublishGitHubIssueRequest request) {
        return gitHubIssueService.publishIssue(request);
    }
}
