package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.IssueImportRequest;
import com.planora.bugassistant.dto.IssueImportResponse;
import com.planora.bugassistant.dto.SimilarIssuesRequest;
import com.planora.bugassistant.dto.SimilarIssuesResponse;
import com.planora.bugassistant.service.IssueSearchService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class IssueController {

    private final IssueSearchService issueSearchService;

    public IssueController(IssueSearchService issueSearchService) {
        this.issueSearchService = issueSearchService;
    }

    @GetMapping("/projects")
    public List<String> listProjects() {
        return issueSearchService.listProjects();
    }

    @PostMapping("/issues/import")
    public IssueImportResponse importIssues(@Valid @RequestBody IssueImportRequest request) {
        return issueSearchService.importIssues(request);
    }

    @PostMapping("/issues/similar")
    public SimilarIssuesResponse findSimilarIssues(@Valid @RequestBody SimilarIssuesRequest request) {
        return issueSearchService.findSimilarIssues(request);
    }
}
