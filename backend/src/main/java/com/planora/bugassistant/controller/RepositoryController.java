package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.ExplainSecurityFindingRequest;
import com.planora.bugassistant.dto.ExplainSecurityFindingResponse;
import com.planora.bugassistant.dto.RepositoryInspectRequest;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.SecurityCompareRequest;
import com.planora.bugassistant.dto.SecurityCompareResponse;
import com.planora.bugassistant.dto.SecurityFixTicketResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.service.GitHubRepositoryInspectService;
import com.planora.bugassistant.service.OpenAiSecurityExplanationService;
import com.planora.bugassistant.service.QuotaService;
import com.planora.bugassistant.service.RepositoryAnalysisStore;
import com.planora.bugassistant.service.RepositoryAnalysisStore.VerifiedFindingContext;
import com.planora.bugassistant.service.SecurityComparisonService;
import com.planora.bugassistant.service.SecurityTicketService;
import jakarta.validation.Valid;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/repositories")
public class RepositoryController {

    private final GitHubRepositoryInspectService inspectService;
    private final RepositoryAnalysisStore analysisStore;
    private final OpenAiSecurityExplanationService explanationService;
    private final SecurityTicketService securityTicketService;
    private final SecurityComparisonService securityComparisonService;
    private final QuotaService quotaService;

    public RepositoryController(
            GitHubRepositoryInspectService inspectService,
            RepositoryAnalysisStore analysisStore,
            OpenAiSecurityExplanationService explanationService,
            SecurityTicketService securityTicketService,
            SecurityComparisonService securityComparisonService,
            QuotaService quotaService
    ) {
        this.inspectService = inspectService;
        this.analysisStore = analysisStore;
        this.explanationService = explanationService;
        this.securityTicketService = securityTicketService;
        this.securityComparisonService = securityComparisonService;
        this.quotaService = quotaService;
    }

    @PostMapping("/inspect")
    public RepositoryInspectResponse inspectRepository(
            @Valid @RequestBody RepositoryInspectRequest request,
            Authentication authentication
    ) {
        RepositoryInspectResponse response = inspectService.inspectRepository(
                request.repositoryUrl(),
                request.commitSha()
        );
        analysisStore.save(resolveUserKey(authentication), response);
        return response;
    }

    @PostMapping("/security/explain")
    public ExplainSecurityFindingResponse explainSecurityFinding(
            @Valid @RequestBody ExplainSecurityFindingRequest request,
            Authentication authentication
    ) {
        String userKey = resolveUserKey(authentication);
        RepositoryInspectResponse analysis = analysisStore.find(userKey, request.repository(), request.commitSha())
                .orElseThrow(() -> new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Authorized repository analysis not found for this commit. Please re-analyze the repository."
                ));

        Optional<ExplainSecurityFindingResponse> cached = analysisStore.getCachedExplanation(userKey, request);
        if (cached.isPresent()) {
            return cached.get();
        }

        VerifiedFindingContext context = analysisStore.resolveVerifiedFinding(analysis, request)
                .orElseThrow(() -> new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Security finding not found in the analyzed commit."
                ));

        return quotaService.executeWithQuota(authentication, "security-explain", () -> {
            ExplainSecurityFindingResponse explanation = explanationService.explain(context);
            analysisStore.cacheExplanation(userKey, request, explanation);
            return explanation;
        });
    }

    @PostMapping("/security/ticket")
    public SecurityFixTicketResponse generateSecurityFixTicket(
            @Valid @RequestBody ExplainSecurityFindingRequest request,
            Authentication authentication
    ) {
        String userKey = resolveUserKey(authentication);
        RepositoryInspectResponse analysis = analysisStore.find(userKey, request.repository(), request.commitSha())
                .orElseThrow(() -> new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Authorized repository analysis not found for this commit. Please re-analyze the repository."
                ));

        VerifiedFindingContext context = analysisStore.resolveVerifiedFinding(analysis, request)
                .orElseThrow(() -> new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Security finding not found in the analyzed commit."
                ));

        return quotaService.executeWithQuota(
                authentication,
                "security-ticket",
                () -> securityTicketService.generateTicket(analysis.repository(), analysis.commitSha(), context)
        );
    }

    @PostMapping("/security/compare")
    public SecurityCompareResponse compareSecuritySnapshots(
            @Valid @RequestBody SecurityCompareRequest request,
            Authentication authentication
    ) {
        String userKey = resolveUserKey(authentication);
        RepositoryInspectResponse baseline = analysisStore
                .find(userKey, request.baselineRepository(), request.baselineCommitSha())
                .orElseThrow(() -> new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Authorized baseline repository analysis not found."
                ));
        RepositoryInspectResponse target = analysisStore
                .find(userKey, request.targetRepository(), request.targetCommitSha())
                .orElseThrow(() -> new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Authorized target repository analysis not found."
                ));

        List<RepositoryInspectResponse> trendSnapshots = new ArrayList<>();
        if (request.trendSnapshots() != null) {
            for (SecurityCompareRequest.SnapshotRef ref : request.trendSnapshots()) {
                if (ref != null && ref.repository() != null && ref.commitSha() != null) {
                    analysisStore.find(userKey, ref.repository(), ref.commitSha())
                            .ifPresent(trendSnapshots::add);
                }
            }
        }

        return securityComparisonService.compare(baseline, target, trendSnapshots);
    }

    private static String resolveUserKey(Authentication authentication) {
        if (authentication != null && authentication.getName() != null && !authentication.getName().isBlank()) {
            return authentication.getName();
        }
        return "local";
    }
}
