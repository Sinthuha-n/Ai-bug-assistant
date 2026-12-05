package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.FileFindingEntry;
import com.planora.bugassistant.dto.FileSecurityEntry;
import com.planora.bugassistant.dto.FileSecurityReportResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.web.util.UriUtils;

@Service
public class FileSecurityReportService {

    private static final String TYPE_DEPENDENCY = "DEPENDENCY";
    private static final String TYPE_SOURCE = "SOURCE_CODE";

    public FileSecurityReportResult buildReport(
            String repository,
            String commitSha,
            VulnerabilityAnalysisResult vulnerabilities,
            SecurityScanResult securityScan
    ) {
        Map<String, FileAccumulator> byFile = new LinkedHashMap<>();

        if (vulnerabilities != null && vulnerabilities.findings() != null) {
            for (VulnerabilityFinding adv : vulnerabilities.findings()) {
                if (adv.affectedPackages() == null) {
                    continue;
                }
                for (AffectedPackageEvidence pkg : adv.affectedPackages()) {
                    if (pkg.sourceFiles() == null) {
                        continue;
                    }
                    for (String rawPath : pkg.sourceFiles()) {
                        String filePath = normalizePath(rawPath);
                        if (filePath == null) {
                            continue;
                        }
                        FileAccumulator acc = byFile.computeIfAbsent(
                                filePath,
                                p -> new FileAccumulator(p, buildGitHubFileUrl(repository, commitSha, p))
                        );

                        String dedupeKey = TYPE_DEPENDENCY + ":" + adv.advisoryId() + ":" + pkg.name() + ":" + pkg.version();
                        if (acc.seenKeys.add(dedupeKey)) {
                            String remediation = adv.fixedVersions() != null && !adv.fixedVersions().isEmpty()
                                    ? "Upgrade " + pkg.name() + " to fixed version(s): " + String.join(", ", adv.fixedVersions()) + "."
                                    : "No fixed version listed in OSV; review advisory references for mitigation or alternative packages.";
                            String aliasText = adv.aliases() != null && !adv.aliases().isEmpty()
                                    ? " (" + String.join(", ", adv.aliases()) + ")"
                                    : "";
                            String evidence = pkg.name() + "@" + pkg.version() + aliasText;
                            String description = adv.details() != null && !adv.details().isBlank()
                                    ? adv.details()
                                    : adv.summary();

                            acc.findings.add(new FileFindingEntry(
                                    TYPE_DEPENDENCY,
                                    adv.advisoryId(),
                                    "Dependency Vulnerability",
                                    normalizeSeverity(adv.severity()),
                                    "CONFIRMED",
                                    null,
                                    null,
                                    acc.githubUrl,
                                    pkg.name(),
                                    pkg.version(),
                                    adv.fixedVersions() != null ? adv.fixedVersions() : List.of(),
                                    adv.aliases() != null ? adv.aliases() : List.of(),
                                    adv.references() != null ? adv.references() : List.of(),
                                    description,
                                    evidence,
                                    remediation
                            ));
                            acc.dependencyCount++;
                        }
                    }
                }
            }
        }

        if (securityScan != null && securityScan.findings() != null) {
            for (SecurityFinding sec : securityScan.findings()) {
                String filePath = normalizePath(sec.filePath());
                if (filePath == null) {
                    continue;
                }
                FileAccumulator acc = byFile.computeIfAbsent(
                        filePath,
                        p -> new FileAccumulator(p, buildGitHubFileUrl(repository, commitSha, p))
                );

                Integer startLine = sec.startLine() > 0 ? sec.startLine() : null;
                Integer endLine = sec.endLine() > 0 ? Integer.valueOf(sec.endLine()) : startLine;
                String dedupeKey = TYPE_SOURCE + ":" + sec.ruleId() + ":" + startLine + ":" + endLine;
                if (acc.seenKeys.add(dedupeKey)) {
                    String lineUrl = buildGitHubLineUrl(acc.githubUrl, startLine, endLine);
                    String sanitized = sec.evidence() != null
                            ? SecurityCodeScanner.sanitizeLine(sec.evidence())
                            : "";

                    acc.findings.add(new FileFindingEntry(
                            TYPE_SOURCE,
                            sec.ruleId(),
                            sec.category(),
                            normalizeSeverity(sec.severity()),
                            sec.confidence(),
                            startLine,
                            endLine,
                            lineUrl,
                            null,
                            null,
                            List.of(),
                            List.of(),
                            List.of(),
                            sec.explanation(),
                            sanitized,
                            sec.remediation()
                    ));
                    acc.sourceCount++;
                }
            }
        }

        List<FileSecurityEntry> fileEntries = new ArrayList<>(byFile.size());
        int totalFindings = 0;

        for (FileAccumulator acc : byFile.values()) {
            acc.findings.sort(Comparator
                    .comparing((FileFindingEntry f) -> severityRank(f.severity()))
                    .thenComparing(f -> f.startLine() != null ? f.startLine() : Integer.MAX_VALUE)
                    .thenComparing(FileFindingEntry::id));

            String highestSeverity = acc.findings.isEmpty()
                    ? "UNKNOWN"
                    : acc.findings.get(0).severity();

            Set<String> categories = new LinkedHashSet<>();
            for (FileFindingEntry f : acc.findings) {
                categories.add(f.category());
            }

            totalFindings += acc.findings.size();
            fileEntries.add(new FileSecurityEntry(
                    acc.filePath,
                    acc.findings.size(),
                    highestSeverity,
                    List.copyOf(categories),
                    acc.githubUrl,
                    acc.dependencyCount,
                    acc.sourceCount,
                    List.copyOf(acc.findings)
            ));
        }

        fileEntries.sort(Comparator
                .comparing((FileSecurityEntry e) -> severityRank(e.highestSeverity()))
                .thenComparing(Comparator.comparingInt(FileSecurityEntry::findingCount).reversed())
                .thenComparing(FileSecurityEntry::filePath));

        String status = deriveStatus(vulnerabilities, securityScan);
        String note = buildNote(status, fileEntries.size(), totalFindings, vulnerabilities, securityScan);

        return new FileSecurityReportResult(
                status,
                note,
                commitSha,
                fileEntries.size(),
                totalFindings,
                List.copyOf(fileEntries)
        );
    }

    static String buildGitHubFileUrl(String repository, String commitSha, String filePath) {
        if (repository == null || repository.isBlank() || commitSha == null || commitSha.isBlank()) {
            return null;
        }
        StringBuilder encoded = new StringBuilder();
        for (String segment : filePath.split("/")) {
            if (!segment.isEmpty()) {
                encoded.append('/').append(UriUtils.encodePathSegment(segment, StandardCharsets.UTF_8));
            }
        }
        return "https://github.com/" + repository + "/blob/" + commitSha + encoded;
    }

    static String buildGitHubLineUrl(String fileUrl, Integer startLine, Integer endLine) {
        if (fileUrl == null) {
            return null;
        }
        if (startLine == null || startLine <= 0) {
            return fileUrl;
        }
        if (endLine != null && endLine > startLine) {
            return fileUrl + "#L" + startLine + "-L" + endLine;
        }
        return fileUrl + "#L" + startLine;
    }

    private static String deriveStatus(
            VulnerabilityAnalysisResult vulnerabilities,
            SecurityScanResult securityScan
    ) {
        String depStatus = vulnerabilities != null ? vulnerabilities.status() : "NOT_MEASURED";
        String srcStatus = securityScan != null ? securityScan.status() : "NOT_MEASURED";

        if ("NOT_MEASURED".equals(depStatus) && "NOT_MEASURED".equals(srcStatus)) {
            return "NOT_MEASURED";
        }
        if ("PARTIAL".equals(depStatus) || "UNAVAILABLE".equals(depStatus) || "PARTIAL".equals(srcStatus)) {
            return "PARTIAL";
        }
        return "MEASURED";
    }

    private static String buildNote(
            String status,
            int fileCount,
            int findingCount,
            VulnerabilityAnalysisResult vulnerabilities,
            SecurityScanResult securityScan
    ) {
        StringBuilder sb = new StringBuilder();
        sb.append("Grouped ").append(findingCount).append(" unique finding(s) across ")
                .append(fileCount).append(" affected file(s).");
        if ("PARTIAL".equals(status)) {
            if (vulnerabilities != null && ("PARTIAL".equals(vulnerabilities.status()) || "UNAVAILABLE".equals(vulnerabilities.status()))) {
                sb.append(" Dependency scan is ").append(vulnerabilities.status().toLowerCase()).append(".");
            }
            if (securityScan != null && "PARTIAL".equals(securityScan.status())) {
                sb.append(" Source code scan is partial.");
            }
        }
        return sb.toString();
    }

    private static String normalizePath(String rawPath) {
        if (rawPath == null) {
            return null;
        }
        String trimmed = rawPath.trim().replace('\\', '/').replaceAll("^/+", "");
        return trimmed.isEmpty() ? null : trimmed;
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

    private static final class FileAccumulator {
        private final String filePath;
        private final String githubUrl;
        private final Set<String> seenKeys = new LinkedHashSet<>();
        private final List<FileFindingEntry> findings = new ArrayList<>();
        private int dependencyCount = 0;
        private int sourceCount = 0;

        private FileAccumulator(String filePath, String githubUrl) {
            this.filePath = filePath;
            this.githubUrl = githubUrl;
        }
    }
}
