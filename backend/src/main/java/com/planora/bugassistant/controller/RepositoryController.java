package com.planora.bugassistant.controller;

import com.planora.bugassistant.dto.ExplainSecurityFindingRequest;
import com.planora.bugassistant.dto.ExplainSecurityFindingResponse;
import com.planora.bugassistant.dto.ReportExportRequest;
import com.planora.bugassistant.dto.RepositoryInspectRequest;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.SecurityCompareRequest;
import com.planora.bugassistant.dto.SecurityCompareResponse;
import com.planora.bugassistant.dto.SecurityFixTicketResponse;
import com.planora.bugassistant.exception.DraftGenerationException;
import com.planora.bugassistant.service.GitHubRepositoryInspectService;
import com.planora.bugassistant.service.OpenAiSecurityExplanationService;
import com.planora.bugassistant.service.QuotaService;
import com.planora.bugassistant.service.ReportExportService;
import com.planora.bugassistant.service.RepositoryAnalysisStore;
import com.planora.bugassistant.service.RepositoryAnalysisStore.VerifiedFindingContext;
import com.planora.bugassistant.service.SecurityComparisonService;
import com.planora.bugassistant.service.SecurityTicketService;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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
    private final ReportExportService reportExportService;
    private final QuotaService quotaService;

    public RepositoryController(
            GitHubRepositoryInspectService inspectService,
            RepositoryAnalysisStore analysisStore,
            OpenAiSecurityExplanationService explanationService,
            SecurityTicketService securityTicketService,
            SecurityComparisonService securityComparisonService,
            ReportExportService reportExportService,
            QuotaService quotaService
    ) {
        this.inspectService = inspectService;
        this.analysisStore = analysisStore;
        this.explanationService = explanationService;
        this.securityTicketService = securityTicketService;
        this.securityComparisonService = securityComparisonService;
        this.reportExportService = reportExportService;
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

    @PostMapping("/report/export")
    public ResponseEntity<byte[]> exportReport(
            @Valid @RequestBody ReportExportRequest request,
            Authentication authentication
    ) {
        String userKey = resolveUserKey(authentication);
        RepositoryInspectResponse snapshot = analysisStore
                .find(userKey, request.repository(), request.commitSha())
                .orElseThrow(() -> new DraftGenerationException(
                        HttpStatus.NOT_FOUND,
                        "Authorized repository analysis not found for this commit. Please re-analyze the repository."
                ));

        SecurityCompareResponse comparison = null;
        if (request.comparisonBaselineRepository() != null && !request.comparisonBaselineRepository().isBlank()
                && request.comparisonBaselineCommitSha() != null && !request.comparisonBaselineCommitSha().isBlank()) {
            RepositoryInspectResponse baseline = analysisStore
                    .find(userKey, request.comparisonBaselineRepository(), request.comparisonBaselineCommitSha())
                    .orElseThrow(() -> new DraftGenerationException(
                            HttpStatus.NOT_FOUND,
                            "Authorized comparison baseline analysis not found."
                    ));
            comparison = securityComparisonService.compare(baseline, snapshot, List.of());
        }

        List<ExplainSecurityFindingResponse> cachedExplanations =
                analysisStore.getAllCachedExplanations(userKey, snapshot.repository(), snapshot.commitSha());

        String format = request.format().trim().toUpperCase(Locale.ROOT);
        String safeRepo = snapshot.repository().replace('/', '-');
        String baseName = safeRepo + "-" + snapshot.shortSha() + "-" + request.reportType().trim().toLowerCase(Locale.ROOT);

        if ("PDF".equals(format)) {
            byte[] pdfBytes = reportExportService.generatePdf(snapshot, request.reportType(), cachedExplanations, comparison);
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_PDF);
            headers.setContentDisposition(ContentDisposition.attachment().filename(baseName + ".pdf").build());
            return new ResponseEntity<>(pdfBytes, headers, HttpStatus.OK);
        }

        String markdown = reportExportService.generateMarkdown(snapshot, request.reportType(), cachedExplanations, comparison);
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(new MediaType("text", "markdown", StandardCharsets.UTF_8));
        headers.setContentDisposition(ContentDisposition.attachment().filename(baseName + ".md").build());
        return new ResponseEntity<>(markdown.getBytes(StandardCharsets.UTF_8), headers, HttpStatus.OK);
    }

    private static String resolveUserKey(Authentication authentication) {
        if (authentication != null && authentication.getName() != null && !authentication.getName().isBlank()) {
            return authentication.getName();
        }
        return "local";
    }
}
