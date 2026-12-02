package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.RepositoryInspectRequest;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.service.GitHubRepositoryInspectService;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/repositories")
public class RepositoryController {

    private final GitHubRepositoryInspectService inspectService;

    public RepositoryController(GitHubRepositoryInspectService inspectService) {
        this.inspectService = inspectService;
    }

    @PostMapping("/inspect")
    public RepositoryInspectResponse inspectRepository(@Valid @RequestBody RepositoryInspectRequest request) {
        return inspectService.inspectRepository(request.repositoryUrl());
    }
}
