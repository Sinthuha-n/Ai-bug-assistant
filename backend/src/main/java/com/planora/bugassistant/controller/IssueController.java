package com.planora.bugassistant.controller;

import com.planora.bugassistant.config.HostedProperties;
import com.planora.bugassistant.dto.IssueImportRequest;
import com.planora.bugassistant.dto.IssueImportResponse;
import com.planora.bugassistant.dto.SimilarIssuesRequest;
import com.planora.bugassistant.dto.SimilarIssuesResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.service.IssueSearchService;
import jakarta.validation.Valid;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
public class IssueController {

    private final IssueSearchService issueSearchService;
    private final HostedProperties hostedProperties;

    public IssueController(IssueSearchService issueSearchService, HostedProperties hostedProperties) {
        this.issueSearchService = issueSearchService;
        this.hostedProperties = hostedProperties;
    }

    @GetMapping("/projects")
    public List<String> listProjects() {
        if (hostedProperties.enabled()) {
            if (!hostedProperties.duplicateSearchEnabled()) {
                throw new DraftGenerationException(
                        HttpStatus.FORBIDDEN,
                        "Duplicate search is disabled in hosted mode."
                );
            }
            List<String> allowed = hostedProperties.normalizedAllowedProjects();
            return issueSearchService.listProjects().stream()
                    .filter(allowed::contains)
                    .toList();
        }
        return issueSearchService.listProjects();
    }

    @PostMapping("/issues/import")
    public IssueImportResponse importIssues(@Valid @RequestBody IssueImportRequest request) {
        if (hostedProperties.enabled()) {
            throw new DraftGenerationException(
                    HttpStatus.FORBIDDEN,
                    "Issue import is disabled in hosted mode."
            );
        }
        return issueSearchService.importIssues(request);
    }

    @PostMapping("/issues/similar")
    public SimilarIssuesResponse findSimilarIssues(@Valid @RequestBody SimilarIssuesRequest request) {
        if (hostedProperties.enabled()) {
            if (!hostedProperties.duplicateSearchEnabled()) {
                throw new DraftGenerationException(
                        HttpStatus.FORBIDDEN,
                        "Duplicate search is disabled in hosted mode."
                );
            }
            List<String> allowed = hostedProperties.normalizedAllowedProjects();
            if (!allowed.contains(request.projectId().trim())) {
                throw new DraftGenerationException(
                        HttpStatus.FORBIDDEN,
                        "Access to the selected project is not allowed in hosted mode."
                );
            }
        }
        return issueSearchService.findSimilarIssues(request);
    }
}
