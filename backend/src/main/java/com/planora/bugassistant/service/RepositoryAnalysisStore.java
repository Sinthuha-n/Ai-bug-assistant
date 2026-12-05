package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.ExplainSecurityFindingRequest;
import com.planora.bugassistant.dto.ExplainSecurityFindingResponse;
import com.planora.bugassistant.dto.FileFindingEntry;
import com.planora.bugassistant.dto.FileSecurityEntry;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Component;

@Component
public class RepositoryAnalysisStore {

    private static final int MAX_ANALYSES = 100;
    private static final int MAX_CACHED_EXPLANATIONS = 500;

    private final Map<AnalysisKey, RepositoryInspectResponse> analyses = Collections.synchronizedMap(
            new LinkedHashMap<>(MAX_ANALYSES, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<AnalysisKey, RepositoryInspectResponse> eldest) {
                    return size() > MAX_ANALYSES;
                }
            }
    );

    private final Map<ExplanationCacheKey, ExplainSecurityFindingResponse> explanations = Collections.synchronizedMap(
            new LinkedHashMap<>(MAX_CACHED_EXPLANATIONS, 0.75f, true) {
                @Override
                protected boolean removeEldestEntry(Map.Entry<ExplanationCacheKey, ExplainSecurityFindingResponse> eldest) {
                    return size() > MAX_CACHED_EXPLANATIONS;
                }
            }
    );

    public void save(String userKey, RepositoryInspectResponse response) {
        if (userKey == null || response == null || response.repository() == null || response.commitSha() == null) {
            return;
        }
        analyses.put(new AnalysisKey(userKey, normalize(response.repository()), response.commitSha()), response);
    }

    public Optional<RepositoryInspectResponse> find(String userKey, String repository, String commitSha) {
        if (userKey == null || repository == null || commitSha == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(analyses.get(new AnalysisKey(userKey, normalize(repository), commitSha.trim())));
    }

    public Optional<ExplainSecurityFindingResponse> getCachedExplanation(
            String userKey,
            ExplainSecurityFindingRequest request
    ) {
        ExplainSecurityFindingResponse cached = explanations.get(cacheKey(userKey, request));
        if (cached == null) {
            return Optional.empty();
        }
        return Optional.of(withCachedFlag(cached, true));
    }

    public void cacheExplanation(
            String userKey,
            ExplainSecurityFindingRequest request,
            ExplainSecurityFindingResponse response
    ) {
        explanations.put(cacheKey(userKey, request), withCachedFlag(response, false));
    }

    public List<ExplainSecurityFindingResponse> getAllCachedExplanations(
            String userKey,
            String repository,
            String commitSha
    ) {
        if (userKey == null || repository == null || commitSha == null) {
            return List.of();
        }
        String normRepo = normalize(repository);
        String trimmedSha = commitSha.trim();
        List<ExplainSecurityFindingResponse> result = new java.util.ArrayList<>();
        synchronized (explanations) {
            for (Map.Entry<ExplanationCacheKey, ExplainSecurityFindingResponse> entry : explanations.entrySet()) {
                ExplanationCacheKey k = entry.getKey();
                if (userKey.equals(k.userKey())
                        && normRepo.equals(k.repository())
                        && trimmedSha.equals(k.commitSha())) {
                    result.add(entry.getValue());
                }
            }
        }
        return List.copyOf(result);
    }

    public Optional<VerifiedFindingContext> resolveVerifiedFinding(
            RepositoryInspectResponse analysis,
            ExplainSecurityFindingRequest request
    ) {
        String type = request.findingType().trim().toUpperCase(Locale.ROOT);
        String id = request.findingId().trim();

        // 1. Prefer fileSecurityReport if present
        if (analysis.fileSecurityReport() != null && analysis.fileSecurityReport().files() != null) {
            for (FileSecurityEntry file : analysis.fileSecurityReport().files()) {
                if (request.filePath() != null && !request.filePath().isBlank()
                        && !file.filePath().equals(request.filePath().trim())) {
                    continue;
                }
                for (FileFindingEntry entry : file.findings()) {
                    if (!entry.findingType().equalsIgnoreCase(type) || !entry.id().equals(id)) {
                        continue;
                    }
                    if (request.startLine() != null && entry.startLine() != null
                            && !request.startLine().equals(entry.startLine())) {
                        continue;
                    }
                    if (request.packageName() != null && !request.packageName().isBlank()
                            && entry.packageName() != null
                            && !request.packageName().trim().equals(entry.packageName())) {
                        continue;
                    }
                    return Optional.of(new VerifiedFindingContext(
                            entry.id(),
                            entry.findingType(),
                            entry.category(),
                            entry.severity(),
                            entry.confidence(),
                            file.filePath(),
                            entry.startLine(),
                            entry.endLine(),
                            entry.packageName(),
                            entry.affectedVersion(),
                            entry.fixedVersions() != null ? entry.fixedVersions() : List.of(),
                            entry.aliases() != null ? entry.aliases() : List.of(),
                            entry.references() != null ? entry.references() : List.of(),
                            sanitizeEvidence(entry.sanitizedEvidence()),
                            entry.description()
                    ));
                }
            }
        }

        // 2. Fallback to vulnerabilities
        if ("DEPENDENCY".equals(type) && analysis.vulnerabilities() != null && analysis.vulnerabilities().findings() != null) {
            for (VulnerabilityFinding adv : analysis.vulnerabilities().findings()) {
                if (!adv.advisoryId().equals(id)) {
                    continue;
                }
                AffectedPackageEvidence matchedPkg = null;
                if (adv.affectedPackages() != null) {
                    for (AffectedPackageEvidence pkg : adv.affectedPackages()) {
                        if (request.packageName() == null || request.packageName().isBlank()
                                || pkg.name().equals(request.packageName().trim())) {
                            matchedPkg = pkg;
                            break;
                        }
                    }
                }
                String filePath = matchedPkg != null && !matchedPkg.sourceFiles().isEmpty()
                        ? matchedPkg.sourceFiles().get(0)
                        : request.filePath();
                String pkgName = matchedPkg != null ? matchedPkg.name() : request.packageName();
                String pkgVer = matchedPkg != null ? matchedPkg.version() : null;
                return Optional.of(new VerifiedFindingContext(
                        adv.advisoryId(),
                        "DEPENDENCY",
                        "Dependency Vulnerability",
                        adv.severity(),
                        "CONFIRMED",
                        filePath,
                        null,
                        null,
                        pkgName,
                        pkgVer,
                        adv.fixedVersions() != null ? adv.fixedVersions() : List.of(),
                        adv.aliases() != null ? adv.aliases() : List.of(),
                        adv.references() != null ? adv.references() : List.of(),
                        pkgName != null && pkgVer != null ? pkgName + "@" + pkgVer : "",
                        adv.details() != null && !adv.details().isBlank() ? adv.details() : adv.summary()
                ));
            }
        }

        // 3. Fallback to securityScan
        if ("SOURCE_CODE".equals(type) && analysis.securityScan() != null && analysis.securityScan().findings() != null) {
            for (SecurityFinding sec : analysis.securityScan().findings()) {
                if (!sec.ruleId().equals(id)) {
                    continue;
                }
                if (request.filePath() != null && !request.filePath().isBlank()
                        && !sec.filePath().equals(request.filePath().trim())) {
                    continue;
                }
                if (request.startLine() != null && sec.startLine() > 0 && !request.startLine().equals(sec.startLine())) {
                    continue;
                }
                Integer startLine = sec.startLine() > 0 ? sec.startLine() : null;
                Integer endLine = sec.endLine() > 0 ? Integer.valueOf(sec.endLine()) : startLine;
                return Optional.of(new VerifiedFindingContext(
                        sec.ruleId(),
                        "SOURCE_CODE",
                        sec.category(),
                        sec.severity(),
                        sec.confidence(),
                        sec.filePath(),
                        startLine,
                        endLine,
                        null,
                        null,
                        List.of(),
                        List.of(),
                        List.of(),
                        sanitizeEvidence(sec.evidence()),
                        sec.explanation()
                ));
            }
        }

        return Optional.empty();
    }

    private static String sanitizeEvidence(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        return SecurityCodeScanner.sanitizeLine(raw);
    }

    private static ExplainSecurityFindingResponse withCachedFlag(ExplainSecurityFindingResponse r, boolean cached) {
        return new ExplainSecurityFindingResponse(
                r.findingId(), r.findingType(), r.category(), r.severity(), r.confidence(),
                r.filePath(), r.startLine(), r.endLine(), r.packageName(), r.affectedVersion(),
                r.verifiedFixedVersions(), r.advisoryAliases(), r.advisoryReferences(), r.sanitizedEvidence(),
                r.simpleExplanation(), r.securityImpact(), r.detectionReason(), r.remediationSteps(),
                r.suggestedCorrection(), r.verificationChecklist(), r.limitationsAndQuestions(),
                r.aiGenerated(), cached
        );
    }

    private static ExplanationCacheKey cacheKey(String userKey, ExplainSecurityFindingRequest req) {
        return new ExplanationCacheKey(
                userKey,
                normalize(req.repository()),
                req.commitSha().trim(),
                req.findingType().trim().toUpperCase(Locale.ROOT),
                req.findingId().trim(),
                req.filePath() != null ? req.filePath().trim() : "",
                req.startLine() != null ? req.startLine() : 0,
                req.packageName() != null ? req.packageName().trim() : ""
        );
    }

    private static String normalize(String s) {
        return s.trim().toLowerCase(Locale.ROOT);
    }

    private record AnalysisKey(String userKey, String repository, String commitSha) {
    }

    private record ExplanationCacheKey(
            String userKey,
            String repository,
            String commitSha,
            String findingType,
            String findingId,
            String filePath,
            int startLine,
            String packageName
    ) {
    }

    public record VerifiedFindingContext(
            String findingId,
            String findingType,
            String category,
            String severity,
            String confidence,
            String filePath,
            Integer startLine,
            Integer endLine,
            String packageName,
            String affectedVersion,
            List<String> verifiedFixedVersions,
            List<String> advisoryAliases,
            List<String> advisoryReferences,
            String sanitizedEvidence,
            String advisoryOrScannerDescription
    ) {
    }
}
