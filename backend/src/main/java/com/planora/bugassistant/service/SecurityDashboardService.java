package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.PrioritySecurityFinding;
import com.planora.bugassistant.dto.SecurityDashboardResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

@Service
public class SecurityDashboardService {

    public static final String SCORING_VERSION = "sec-v1.0.0";
    private static final int MAX_PRIORITY_FINDINGS = 15;

    private static final int WEIGHT_CRITICAL = 25;
    private static final int WEIGHT_HIGH = 15;
    private static final int WEIGHT_MEDIUM = 7;
    private static final int WEIGHT_LOW = 2;
    private static final int WEIGHT_UNKNOWN = 3;
    private static final double MAX_SEVERITY_COMPONENT = 70.0;
    private static final double MAX_BREADTH_COMPONENT = 30.0;

    public SecurityDashboardResult summarize(
            String commitSha,
            VulnerabilityAnalysisResult vulnerabilities,
            SecurityScanResult securityScan
    ) {
        String scannedAt = vulnerabilities != null && vulnerabilities.scannedAt() != null
                ? vulnerabilities.scannedAt()
                : Instant.now().toString();

        String depStatus = vulnerabilities != null ? vulnerabilities.status() : "NOT_MEASURED";
        String srcStatus = securityScan != null ? securityScan.status() : "NOT_MEASURED";

        int depCoverage = vulnerabilities != null ? vulnerabilities.scanCoveragePercent() : 0;
        int srcCoverage = 0;
        if (securityScan != null && securityScan.totalEligibleFiles() > 0) {
            srcCoverage = Math.round((securityScan.scannedFiles() * 100f) / securityScan.totalEligibleFiles());
        }

        Map<String, Integer> depCounts = emptySeverityCounts();
        Set<String> uniqueAffectedPackages = new LinkedHashSet<>();
        List<VulnerabilityFinding> deduplicatedAdvisories = new ArrayList<>();

        if (vulnerabilities != null && vulnerabilities.findings() != null) {
            Set<String> seenAdvisoryIds = new LinkedHashSet<>();
            for (VulnerabilityFinding finding : vulnerabilities.findings()) {
                if (finding.advisoryId() == null || !seenAdvisoryIds.add(finding.advisoryId())) {
                    continue;
                }
                deduplicatedAdvisories.add(finding);
                String sev = normalizeSeverity(finding.severity());
                depCounts.merge(sev, 1, Integer::sum);
                if (finding.affectedPackages() != null) {
                    for (AffectedPackageEvidence pkg : finding.affectedPackages()) {
                        uniqueAffectedPackages.add(pkg.ecosystem() + ":" + pkg.name() + ":" + pkg.version());
                    }
                }
            }
        }

        Map<String, Integer> srcCounts = emptySeverityCounts();
        if (securityScan != null && securityScan.severityCounts() != null) {
            for (String sev : List.of("CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN")) {
                srcCounts.put(sev, securityScan.severityCounts().getOrDefault(sev, 0));
            }
        }

        Map<String, Integer> combinedCounts = emptySeverityCounts();
        for (String sev : List.of("CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN")) {
            combinedCounts.put(sev, depCounts.get(sev) + srcCounts.get(sev));
        }

        int scannedPackages = vulnerabilities != null ? vulnerabilities.scannedPackagesCount() : 0;
        int vulnerablePackages = uniqueAffectedPackages.size();
        Double vulnerableDepPercent = null;
        if (scannedPackages > 0) {
            int boundedVulnerable = Math.min(vulnerablePackages, scannedPackages);
            vulnerableDepPercent = Math.round((boundedVulnerable * 1000.0) / scannedPackages) / 10.0;
        }

        Integer riskScore = null;
        String riskLevel = "UNAVAILABLE";
        String scoreStatus = "UNAVAILABLE";
        boolean provisional = false;

        if (scannedPackages > 0) {
            int rawSeverityPoints = depCounts.get("CRITICAL") * WEIGHT_CRITICAL
                    + depCounts.get("HIGH") * WEIGHT_HIGH
                    + depCounts.get("MEDIUM") * WEIGHT_MEDIUM
                    + depCounts.get("LOW") * WEIGHT_LOW
                    + depCounts.get("UNKNOWN") * WEIGHT_UNKNOWN;

            double severityComponent = Math.min(MAX_SEVERITY_COMPONENT, rawSeverityPoints);
            int boundedVulnerable = Math.min(vulnerablePackages, scannedPackages);
            double breadthComponent = (boundedVulnerable * MAX_BREADTH_COMPONENT) / scannedPackages;

            riskScore = Math.min(100, (int) Math.round(severityComponent + breadthComponent));
            riskLevel = riskLevelFromScore(riskScore);
            provisional = !"MEASURED".equals(depStatus) || depCoverage < 100;
            scoreStatus = provisional ? "PARTIAL" : "MEASURED";
        }

        String summary = buildSummary(
                scoreStatus,
                provisional,
                riskScore,
                riskLevel,
                depCoverage,
                srcCoverage,
                vulnerabilities,
                securityScan
        );

        List<PrioritySecurityFinding> priorityFindings = buildPriorityFindings(deduplicatedAdvisories, securityScan);

        return new SecurityDashboardResult(
                SCORING_VERSION,
                commitSha,
                scannedAt,
                scoreStatus,
                provisional,
                riskScore,
                riskLevel,
                summary,
                vulnerableDepPercent,
                depCoverage,
                srcCoverage,
                depStatus,
                srcStatus,
                depCounts,
                srcCounts,
                combinedCounts,
                priorityFindings
        );
    }

    private List<PrioritySecurityFinding> buildPriorityFindings(
            List<VulnerabilityFinding> advisories,
            SecurityScanResult securityScan
    ) {
        List<PrioritySecurityFinding> all = new ArrayList<>();

        for (VulnerabilityFinding adv : advisories) {
            List<String> files = new ArrayList<>();
            List<String> targets = new ArrayList<>();
            if (adv.affectedPackages() != null) {
                for (AffectedPackageEvidence pkg : adv.affectedPackages()) {
                    targets.add(pkg.name() + "@" + pkg.version());
                    if (pkg.sourceFiles() != null) {
                        for (String file : pkg.sourceFiles()) {
                            if (!files.contains(file)) {
                                files.add(file);
                            }
                        }
                    }
                }
            }
            String aliasInfo = adv.aliases() != null && !adv.aliases().isEmpty()
                    ? "Aliases: " + String.join(", ", adv.aliases())
                    : "OSV advisory";
            String fixedInfo = adv.fixedVersions() != null && !adv.fixedVersions().isEmpty()
                    ? " · Fixed in: " + String.join(", ", adv.fixedVersions())
                    : "";

            all.add(new PrioritySecurityFinding(
                    adv.advisoryId(),
                    "ADVISORY",
                    adv.summary(),
                    normalizeSeverity(adv.severity()),
                    "CONFIRMED",
                    String.join(", ", targets),
                    List.copyOf(files),
                    aliasInfo + fixedInfo
            ));
        }

        if (securityScan != null && securityScan.findings() != null) {
            for (SecurityFinding sec : securityScan.findings()) {
                String lineRange = sec.endLine() > sec.startLine()
                        ? sec.startLine() + "-" + sec.endLine()
                        : String.valueOf(sec.startLine());
                all.add(new PrioritySecurityFinding(
                        sec.ruleId(),
                        "HEURISTIC",
                        sec.category(),
                        normalizeSeverity(sec.severity()),
                        sec.confidence(),
                        sec.filePath() + ":L" + lineRange,
                        List.of(sec.filePath()),
                        sec.evidence()
                ));
            }
        }

        all.sort(Comparator
                .comparing((PrioritySecurityFinding f) -> severityRank(f.severity()))
                .thenComparing(f -> confidenceRank(f.confidence()))
                .thenComparing(PrioritySecurityFinding::sourceType)
                .thenComparing(PrioritySecurityFinding::id));

        return all.size() > MAX_PRIORITY_FINDINGS
                ? List.copyOf(all.subList(0, MAX_PRIORITY_FINDINGS))
                : List.copyOf(all);
    }

    private static String buildSummary(
            String scoreStatus,
            boolean provisional,
            Integer riskScore,
            String riskLevel,
            int depCoverage,
            int srcCoverage,
            VulnerabilityAnalysisResult vulnerabilities,
            SecurityScanResult securityScan
    ) {
        if ("UNAVAILABLE".equals(scoreStatus) || riskScore == null) {
            return "Dependency risk score is unavailable because no dependencies could be scanned ("
                    + (vulnerabilities != null ? vulnerabilities.note() : "no dependency data")
                    + "). Source scan coverage: " + srcCoverage + "%.";
        }
        StringBuilder sb = new StringBuilder();
        if (provisional) {
            sb.append("Provisional Dependency Risk Score: ").append(riskScore).append("/100 (")
                    .append(riskLevel).append(") with ").append(depCoverage)
                    .append("% dependency coverage — incomplete scan cannot be treated as clean.");
        } else if (riskScore == 0) {
            sb.append("Dependency Risk Score: 0/100 (Low) across 100% of scanned dependencies.");
        } else {
            sb.append("Dependency Risk Score: ").append(riskScore).append("/100 (")
                    .append(riskLevel).append(") across ").append(depCoverage).append("% of dependencies.");
        }
        if (securityScan != null) {
            sb.append(" Source code security coverage: ").append(srcCoverage).append("%.");
        }
        return sb.toString();
    }

    static String riskLevelFromScore(int score) {
        if (score >= 75) {
            return "Critical";
        }
        if (score >= 50) {
            return "High";
        }
        if (score >= 20) {
            return "Moderate";
        }
        return "Low";
    }

    private static String normalizeSeverity(String raw) {
        if (raw == null) {
            return "UNKNOWN";
        }
        return switch (raw.toUpperCase()) {
            case "CRITICAL", "HIGH", "MEDIUM", "LOW" -> raw.toUpperCase();
            default -> "UNKNOWN";
        };
    }

    private static int severityRank(String severity) {
        return switch (severity) {
            case "CRITICAL" -> 0;
            case "HIGH" -> 1;
            case "MEDIUM" -> 2;
            case "LOW" -> 3;
            default -> 4;
        };
    }

    private static int confidenceRank(String confidence) {
        return switch (confidence) {
            case "CONFIRMED" -> 0;
            case "HIGH" -> 1;
            case "MEDIUM" -> 2;
            case "LOW" -> 3;
            default -> 4;
        };
    }

    private static Map<String, Integer> emptySeverityCounts() {
        Map<String, Integer> counts = new LinkedHashMap<>();
        counts.put("CRITICAL", 0);
        counts.put("HIGH", 0);
        counts.put("MEDIUM", 0);
        counts.put("LOW", 0);
        counts.put("UNKNOWN", 0);
        return counts;
    }
}
