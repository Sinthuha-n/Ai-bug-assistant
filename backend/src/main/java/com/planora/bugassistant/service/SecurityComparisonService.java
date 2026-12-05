package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.DependencyEntry;
import com.planora.bugassistant.dto.ParseFailureEntry;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.SecurityCompareResponse;
import com.planora.bugassistant.dto.SecurityComparisonFinding;
import com.planora.bugassistant.dto.SecurityDashboardResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityRiskTrendPoint;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

@Service
public class SecurityComparisonService {

    private static final List<String> SEVERITIES = List.of("CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN");

    public SecurityCompareResponse compare(
            RepositoryInspectResponse baseline,
            RepositoryInspectResponse target,
            List<RepositoryInspectResponse> trendSnapshots
    ) {
        boolean sameRepository = baseline.repository() != null
                && target.repository() != null
                && baseline.repository().equalsIgnoreCase(target.repository());
        String comparisonMode = sameRepository ? "SAME_REPOSITORY" : "CROSS_REPOSITORY";

        SecurityDashboardResult baseDash = baseline.securityDashboard();
        SecurityDashboardResult targetDash = target.securityDashboard();

        Integer baseScore = baseDash != null ? baseDash.dependencyRiskScore() : null;
        Integer targetScore = targetDash != null ? targetDash.dependencyRiskScore() : null;
        Double baseVulnPct = baseDash != null ? baseDash.vulnerableDependencyPercent() : null;
        Double targetVulnPct = targetDash != null ? targetDash.vulnerableDependencyPercent() : null;
        int baseDepCov = baseDash != null ? baseDash.dependencyScanCoveragePercent() : 0;
        int targetDepCov = targetDash != null ? targetDash.dependencyScanCoveragePercent() : 0;
        int baseSrcCov = baseDash != null ? baseDash.sourceScanCoveragePercent() : 0;
        int targetSrcCov = targetDash != null ? targetDash.sourceScanCoveragePercent() : 0;

        ScoreComparability comparability = evaluateComparability(baseDash, targetDash);
        Integer riskScoreDelta = comparability.comparable() && baseScore != null && targetScore != null
                ? targetScore - baseScore
                : null;
        Double vulnPctDelta = comparability.comparable() && baseVulnPct != null && targetVulnPct != null
                ? Math.round((targetVulnPct - baseVulnPct) * 10.0) / 10.0
                : null;

        Map<String, Integer> baseSevCounts = extractCombinedCounts(baseDash);
        Map<String, Integer> targetSevCounts = extractCombinedCounts(targetDash);
        Map<String, Integer> sevDeltas = new LinkedHashMap<>();
        for (String sev : SEVERITIES) {
            sevDeltas.put(sev, targetSevCounts.get(sev) - baseSevCounts.get(sev));
        }

        List<SecurityComparisonFinding> findings = new ArrayList<>();
        compareDependencyFindings(baseline, target, sameRepository, findings);
        compareSourceFindings(baseline, target, sameRepository, findings);

        findings.sort(Comparator
                .comparing((SecurityComparisonFinding f) -> statusRank(f.status()))
                .thenComparing(f -> severityRank(f.severity()))
                .thenComparing(SecurityComparisonFinding::id));

        Map<String, Integer> statusCounts = new LinkedHashMap<>();
        for (SecurityComparisonFinding f : findings) {
            statusCounts.merge(f.status(), 1, Integer::sum);
        }

        List<SecurityRiskTrendPoint> trend = buildTrend(sameRepository, baseline, target, trendSnapshots);

        return new SecurityCompareResponse(
                sameRepository,
                comparisonMode,
                baseline.repository(),
                baseline.commitSha(),
                baseDash != null ? baseDash.scannedAt() : null,
                target.repository(),
                target.commitSha(),
                targetDash != null ? targetDash.scannedAt() : null,
                comparability.comparable(),
                comparability.note(),
                baseScore,
                targetScore,
                riskScoreDelta,
                baseVulnPct,
                targetVulnPct,
                vulnPctDelta,
                baseDepCov,
                targetDepCov,
                baseSrcCov,
                targetSrcCov,
                baseSevCounts,
                targetSevCounts,
                sevDeltas,
                statusCounts,
                List.copyOf(findings),
                trend
        );
    }

    private void compareDependencyFindings(
            RepositoryInspectResponse baseline,
            RepositoryInspectResponse target,
            boolean sameRepository,
            List<SecurityComparisonFinding> out
    ) {
        List<DepFindingNode> baseNodes = extractDepNodes(baseline.vulnerabilities());
        List<DepFindingNode> targetNodes = extractDepNodes(target.vulnerabilities());

        Set<Integer> matchedBaseIndices = new HashSet<>();
        Set<Integer> matchedTargetIndices = new HashSet<>();

        for (int tIdx = 0; tIdx < targetNodes.size(); tIdx++) {
            DepFindingNode tNode = targetNodes.get(tIdx);
            for (int bIdx = 0; bIdx < baseNodes.size(); bIdx++) {
                if (matchedBaseIndices.contains(bIdx)) {
                    continue;
                }
                DepFindingNode bNode = baseNodes.get(bIdx);
                if (depFindingsMatch(bNode, tNode)) {
                    matchedBaseIndices.add(bIdx);
                    matchedTargetIndices.add(tIdx);
                    String status = sameRepository ? "UNCHANGED" : "SHARED";
                    out.add(new SecurityComparisonFinding(
                            tNode.advisoryId(),
                            "DEPENDENCY",
                            "Dependency Vulnerability",
                            tNode.severity(),
                            "CONFIRMED",
                            status,
                            "NONE",
                            tNode.summary(),
                            tNode.packageName(),
                            bNode.version(),
                            tNode.version(),
                            tNode.fixedVersions(),
                            tNode.aliases(),
                            tNode.references(),
                            bNode.sourceFiles(),
                            tNode.sourceFiles(),
                            null,
                            null,
                            tNode.packageName() + "@" + tNode.version()
                    ));
                    break;
                }
            }
        }

        // Unmatched target findings -> NEW / TARGET_ONLY / INDETERMINATE
        Map<String, Set<String>> baselineDepVersions = indexDependencyVersions(baseline);
        boolean baseDepUnavailable = isDepScanUnavailable(baseline.vulnerabilities());
        Set<String> baseUnscannedPkgs = extractUnscannedPackageNames(baseline.vulnerabilities());

        for (int tIdx = 0; tIdx < targetNodes.size(); tIdx++) {
            if (matchedTargetIndices.contains(tIdx)) {
                continue;
            }
            DepFindingNode tNode = targetNodes.get(tIdx);
            String status;
            String attribution;
            if (!sameRepository) {
                status = "TARGET_ONLY";
                attribution = "NONE";
            } else if (baseDepUnavailable || baseUnscannedPkgs.contains(tNode.packageName())) {
                status = "INDETERMINATE";
                attribution = "SCAN_COVERAGE";
            } else {
                status = "NEW";
                Set<String> prevVersions = baselineDepVersions.getOrDefault(
                        tNode.ecosystem() + ":" + tNode.packageName(),
                        Set.of()
                );
                attribution = prevVersions.contains(tNode.version())
                        ? "ADVISORY_DB_UPDATE"
                        : "DEPENDENCY_CHANGE";
            }

            out.add(new SecurityComparisonFinding(
                    tNode.advisoryId(),
                    "DEPENDENCY",
                    "Dependency Vulnerability",
                    tNode.severity(),
                    "CONFIRMED",
                    status,
                    attribution,
                    tNode.summary(),
                    tNode.packageName(),
                    null,
                    tNode.version(),
                    tNode.fixedVersions(),
                    tNode.aliases(),
                    tNode.references(),
                    List.of(),
                    tNode.sourceFiles(),
                    null,
                    null,
                    tNode.packageName() + "@" + tNode.version()
            ));
        }

        // Unmatched baseline findings -> RESOLVED / BASELINE_ONLY / INDETERMINATE (never RESOLVED if target unscanned!)
        boolean targetDepUnavailable = isDepScanUnavailable(target.vulnerabilities());
        Set<String> targetUnscannedPkgs = extractUnscannedPackageNames(target.vulnerabilities());

        for (int bIdx = 0; bIdx < baseNodes.size(); bIdx++) {
            if (matchedBaseIndices.contains(bIdx)) {
                continue;
            }
            DepFindingNode bNode = baseNodes.get(bIdx);
            String status;
            String attribution;
            if (!sameRepository) {
                status = "BASELINE_ONLY";
                attribution = "NONE";
            } else if (targetDepUnavailable || target.truncated() || targetUnscannedPkgs.contains(bNode.packageName())) {
                status = "INDETERMINATE";
                attribution = "SCAN_COVERAGE";
            } else {
                status = "RESOLVED";
                attribution = "DEPENDENCY_CHANGE";
            }

            out.add(new SecurityComparisonFinding(
                    bNode.advisoryId(),
                    "DEPENDENCY",
                    "Dependency Vulnerability",
                    bNode.severity(),
                    "CONFIRMED",
                    status,
                    attribution,
                    bNode.summary(),
                    bNode.packageName(),
                    bNode.version(),
                    null,
                    bNode.fixedVersions(),
                    bNode.aliases(),
                    bNode.references(),
                    bNode.sourceFiles(),
                    List.of(),
                    null,
                    null,
                    bNode.packageName() + "@" + bNode.version()
            ));
        }
    }

    private void compareSourceFindings(
            RepositoryInspectResponse baseline,
            RepositoryInspectResponse target,
            boolean sameRepository,
            List<SecurityComparisonFinding> out
    ) {
        List<SecurityFinding> baseFindings = baseline.securityScan() != null && baseline.securityScan().findings() != null
                ? baseline.securityScan().findings()
                : List.of();
        List<SecurityFinding> targetFindings = target.securityScan() != null && target.securityScan().findings() != null
                ? target.securityScan().findings()
                : List.of();

        Set<Integer> matchedBase = new HashSet<>();
        Set<Integer> matchedTarget = new HashSet<>();

        for (int tIdx = 0; tIdx < targetFindings.size(); tIdx++) {
            SecurityFinding tf = targetFindings.get(tIdx);
            for (int bIdx = 0; bIdx < baseFindings.size(); bIdx++) {
                if (matchedBase.contains(bIdx)) {
                    continue;
                }
                SecurityFinding bf = baseFindings.get(bIdx);
                if (sourceFindingsMatch(bf, tf)) {
                    matchedBase.add(bIdx);
                    matchedTarget.add(tIdx);
                    String status = sameRepository ? "UNCHANGED" : "SHARED";
                    out.add(new SecurityComparisonFinding(
                            tf.ruleId(),
                            "SOURCE_CODE",
                            tf.category(),
                            tf.severity(),
                            tf.confidence(),
                            status,
                            "NONE",
                            tf.category(),
                            null,
                            null,
                            null,
                            List.of(),
                            List.of(),
                            List.of(),
                            List.of(bf.filePath()),
                            List.of(tf.filePath()),
                            bf.startLine() > 0 ? bf.startLine() : null,
                            tf.startLine() > 0 ? tf.startLine() : null,
                            tf.evidence()
                    ));
                    break;
                }
            }
        }

        boolean baseSrcNotMeasured = isSourceScanUnavailable(baseline.securityScan());
        Set<String> baseSkippedFiles = extractSkippedFiles(baseline.securityScan());

        for (int tIdx = 0; tIdx < targetFindings.size(); tIdx++) {
            if (matchedTarget.contains(tIdx)) {
                continue;
            }
            SecurityFinding tf = targetFindings.get(tIdx);
            String status;
            String attribution;
            if (!sameRepository) {
                status = "TARGET_ONLY";
                attribution = "NONE";
            } else if (baseSrcNotMeasured || baseSkippedFiles.contains(tf.filePath())) {
                status = "INDETERMINATE";
                attribution = "SCAN_COVERAGE";
            } else {
                status = "NEW";
                attribution = "CODE_CHANGE";
            }
            out.add(new SecurityComparisonFinding(
                    tf.ruleId(),
                    "SOURCE_CODE",
                    tf.category(),
                    tf.severity(),
                    tf.confidence(),
                    status,
                    attribution,
                    tf.category(),
                    null,
                    null,
                    null,
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(tf.filePath()),
                    null,
                    tf.startLine() > 0 ? tf.startLine() : null,
                    tf.evidence()
            ));
        }

        boolean targetSrcNotMeasured = isSourceScanUnavailable(target.securityScan());
        Set<String> targetSkippedFiles = extractSkippedFiles(target.securityScan());

        for (int bIdx = 0; bIdx < baseFindings.size(); bIdx++) {
            if (matchedBase.contains(bIdx)) {
                continue;
            }
            SecurityFinding bf = baseFindings.get(bIdx);
            String status;
            String attribution;
            if (!sameRepository) {
                status = "BASELINE_ONLY";
                attribution = "NONE";
            } else if (targetSrcNotMeasured || target.truncated() || targetSkippedFiles.contains(bf.filePath())) {
                status = "INDETERMINATE";
                attribution = "SCAN_COVERAGE";
            } else {
                status = "RESOLVED";
                attribution = "CODE_CHANGE";
            }
            out.add(new SecurityComparisonFinding(
                    bf.ruleId(),
                    "SOURCE_CODE",
                    bf.category(),
                    bf.severity(),
                    bf.confidence(),
                    status,
                    attribution,
                    bf.category(),
                    null,
                    null,
                    null,
                    List.of(),
                    List.of(),
                    List.of(),
                    List.of(bf.filePath()),
                    List.of(),
                    bf.startLine() > 0 ? bf.startLine() : null,
                    null,
                    bf.evidence()
            ));
        }
    }

    private static boolean depFindingsMatch(DepFindingNode a, DepFindingNode b) {
        if (!a.ecosystem().equalsIgnoreCase(b.ecosystem()) || !a.packageName().equalsIgnoreCase(b.packageName())) {
            return false;
        }
        if (a.advisoryId().equalsIgnoreCase(b.advisoryId())) {
            return true;
        }
        Set<String> aIds = new HashSet<>(a.aliases());
        aIds.add(a.advisoryId());
        for (String bAlias : b.aliases()) {
            if (aIds.contains(bAlias)) {
                return true;
            }
        }
        return aIds.contains(b.advisoryId());
    }

    private static boolean sourceFindingsMatch(SecurityFinding a, SecurityFinding b) {
        if (!a.ruleId().equals(b.ruleId())) {
            return false;
        }
        String normA = normalizeEvidence(a.evidence());
        String normB = normalizeEvidence(b.evidence());
        if (a.filePath().equals(b.filePath())) {
            return normA.equals(normB);
        }
        // Handle renamed/moved file with identical rule and evidence fingerprint
        return !normA.isEmpty() && normA.equals(normB);
    }

    private static String normalizeEvidence(String evidence) {
        return evidence == null ? "" : evidence.trim().replaceAll("\\s+", " ");
    }

    private List<SecurityRiskTrendPoint> buildTrend(
            boolean sameRepository,
            RepositoryInspectResponse baseline,
            RepositoryInspectResponse target,
            List<RepositoryInspectResponse> extraSnapshots
    ) {
        Map<String, RepositoryInspectResponse> bySha = new LinkedHashMap<>();
        bySha.put(baseline.commitSha(), baseline);
        bySha.put(target.commitSha(), target);
        if (extraSnapshots != null) {
            for (RepositoryInspectResponse snap : extraSnapshots) {
                if (snap != null && snap.commitSha() != null) {
                    bySha.putIfAbsent(snap.commitSha(), snap);
                }
            }
        }
        if (bySha.size() < 3) {
            return List.of();
        }

        String requiredVersion = baseline.securityDashboard() != null
                ? baseline.securityDashboard().scoringVersion()
                : null;

        List<SecurityRiskTrendPoint> points = new ArrayList<>();
        for (RepositoryInspectResponse snap : bySha.values()) {
            if (sameRepository && baseline.repository() != null
                    && !baseline.repository().equalsIgnoreCase(snap.repository())) {
                continue;
            }
            SecurityDashboardResult dash = snap.securityDashboard();
            if (dash == null || dash.dependencyRiskScore() == null) {
                continue;
            }
            if (requiredVersion != null && !requiredVersion.equals(dash.scoringVersion())) {
                continue;
            }
            int totalFindings = 0;
            if (dash.combinedSeverityCounts() != null) {
                for (int c : dash.combinedSeverityCounts().values()) {
                    totalFindings += c;
                }
            }
            points.add(new SecurityRiskTrendPoint(
                    snap.repository(),
                    snap.commitSha(),
                    snap.shortSha(),
                    dash.scannedAt(),
                    dash.dependencyRiskScore(),
                    dash.riskLevel(),
                    dash.vulnerableDependencyPercent(),
                    dash.provisional(),
                    totalFindings
            ));
        }

        return points.size() >= 3 ? List.copyOf(points) : List.of();
    }

    private static ScoreComparability evaluateComparability(
            SecurityDashboardResult base,
            SecurityDashboardResult target
    ) {
        if (base == null || target == null
                || base.dependencyRiskScore() == null || target.dependencyRiskScore() == null) {
            return new ScoreComparability(
                    false,
                    "Not directly comparable: dependency risk score is unavailable for one or both snapshots."
            );
        }
        if (!base.scoringVersion().equals(target.scoringVersion())) {
            return new ScoreComparability(
                    false,
                    "Not directly comparable: scoring versions differ ("
                            + base.scoringVersion() + " vs " + target.scoringVersion() + ")."
            );
        }
        if (base.provisional() != target.provisional()) {
            return new ScoreComparability(
                    false,
                    "Not directly comparable: scan coverage compatibility differs (one snapshot is provisional while the other is complete)."
            );
        }
        if (base.provisional() && target.provisional()) {
            return new ScoreComparability(
                    true,
                    "Provisional comparison: both snapshots have partial dependency scan coverage."
            );
        }
        return new ScoreComparability(
                true,
                "Comparable snapshots using scoring version " + target.scoringVersion() + "."
        );
    }

    private static List<DepFindingNode> extractDepNodes(VulnerabilityAnalysisResult vulns) {
        if (vulns == null || vulns.findings() == null) {
            return List.of();
        }
        List<DepFindingNode> nodes = new ArrayList<>();
        for (VulnerabilityFinding adv : vulns.findings()) {
            if (adv.affectedPackages() == null) {
                continue;
            }
            for (AffectedPackageEvidence pkg : adv.affectedPackages()) {
                nodes.add(new DepFindingNode(
                        adv.advisoryId(),
                        adv.severity(),
                        adv.summary(),
                        pkg.ecosystem(),
                        pkg.name(),
                        pkg.version(),
                        adv.fixedVersions() != null ? adv.fixedVersions() : List.of(),
                        adv.aliases() != null ? adv.aliases() : List.of(),
                        adv.references() != null ? adv.references() : List.of(),
                        pkg.sourceFiles() != null ? pkg.sourceFiles() : List.of()
                ));
            }
        }
        return nodes;
    }

    private static Map<String, Set<String>> indexDependencyVersions(RepositoryInspectResponse snapshot) {
        Map<String, Set<String>> map = new HashMap<>();
        if (snapshot.dependencies() == null || snapshot.dependencies().dependencies() == null) {
            return map;
        }
        for (DependencyEntry dep : snapshot.dependencies().dependencies()) {
            if (dep.versionResolved() && dep.resolvedVersion() != null) {
                map.computeIfAbsent(dep.ecosystem() + ":" + dep.name(), k -> new LinkedHashSet<>())
                        .add(dep.resolvedVersion());
            }
        }
        return map;
    }

    private static boolean isDepScanUnavailable(VulnerabilityAnalysisResult vulns) {
        return vulns == null || "UNAVAILABLE".equals(vulns.status()) || "NOT_MEASURED".equals(vulns.status());
    }

    private static Set<String> extractUnscannedPackageNames(VulnerabilityAnalysisResult vulns) {
        Set<String> names = new HashSet<>();
        if (vulns == null || vulns.notScannedPackages() == null) {
            return names;
        }
        for (String entry : vulns.notScannedPackages()) {
            int paren = entry.indexOf(" (");
            names.add(paren > 0 ? entry.substring(0, paren) : entry);
        }
        return names;
    }

    private static boolean isSourceScanUnavailable(SecurityScanResult scan) {
        return scan == null || "NOT_MEASURED".equals(scan.status());
    }

    private static Set<String> extractSkippedFiles(SecurityScanResult scan) {
        Set<String> files = new HashSet<>();
        if (scan == null || scan.skippedOrFailedFiles() == null) {
            return files;
        }
        for (ParseFailureEntry entry : scan.skippedOrFailedFiles()) {
            files.add(entry.filePath());
        }
        return files;
    }

    private static Map<String, Integer> extractCombinedCounts(SecurityDashboardResult dash) {
        Map<String, Integer> map = new LinkedHashMap<>();
        for (String sev : SEVERITIES) {
            int val = dash != null && dash.combinedSeverityCounts() != null
                    ? dash.combinedSeverityCounts().getOrDefault(sev, 0)
                    : 0;
            map.put(sev, val);
        }
        return map;
    }

    private static int statusRank(String status) {
        return switch (status) {
            case "NEW", "TARGET_ONLY" -> 0;
            case "INDETERMINATE" -> 1;
            case "UNCHANGED", "SHARED" -> 2;
            case "RESOLVED", "BASELINE_ONLY" -> 3;
            default -> 4;
        };
    }

    private static int severityRank(String severity) {
        return switch (severity.toUpperCase(Locale.ROOT)) {
            case "CRITICAL" -> 0;
            case "HIGH" -> 1;
            case "MEDIUM" -> 2;
            case "LOW" -> 3;
            default -> 4;
        };
    }

    private record ScoreComparability(boolean comparable, String note) {
    }

    private record DepFindingNode(
            String advisoryId,
            String severity,
            String summary,
            String ecosystem,
            String packageName,
            String version,
            List<String> fixedVersions,
            List<String> aliases,
            List<String> references,
            List<String> sourceFiles
    ) {
    }
}
