package com.planora.bugassistant.service;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.CodeAnalysisResult;
import com.planora.bugassistant.dto.ComplexityCategoryScore;
import com.planora.bugassistant.dto.ComplexityScoreResult;
import com.planora.bugassistant.dto.DependencyAnalysisResult;
import com.planora.bugassistant.dto.ExplainSecurityFindingResponse;
import com.planora.bugassistant.dto.FileSecurityEntry;
import com.planora.bugassistant.dto.FileSecurityReportResult;
import com.planora.bugassistant.dto.PrioritySecurityFinding;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.RepositoryMetric;
import com.planora.bugassistant.dto.SecurityCompareResponse;
import com.planora.bugassistant.dto.SecurityComparisonFinding;
import com.planora.bugassistant.dto.SecurityDashboardResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import com.planora.bugassistant.exception.DraftGenerationException;
import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class ReportExportService {

    private static final float MARGIN = 44f;
    private static final float BOTTOM_LIMIT = 56f;
    private static final float LINE_HEIGHT = 14f;

    public String generateMarkdown(
            RepositoryInspectResponse snapshot,
            String reportType,
            List<ExplainSecurityFindingResponse> cachedExplanations,
            SecurityCompareResponse comparison
    ) {
        String type = normalizeReportType(reportType);
        boolean includeComplexity = "COMPLETE".equals(type) || "COMPLEXITY".equals(type);
        boolean includeSecurity = "COMPLETE".equals(type) || "SECURITY".equals(type);
        boolean includeComparison = "COMPARISON".equals(type) || ("COMPLETE".equals(type) && comparison != null);

        StringBuilder md = new StringBuilder();
        String titleLabel = switch (type) {
            case "SECURITY" -> "Security Analysis Report";
            case "COMPLEXITY" -> "Project Complexity Report";
            case "COMPARISON" -> "Security Comparison Report";
            default -> "Complete Repository Analysis Report";
        };

        md.append("# ").append(titleLabel).append("\n\n");
        md.append("## 1. Repository & Snapshot Metadata\n\n");
        md.append("- **Repository:** `").append(snapshot.repository()).append("`\n");
        md.append("- **GitHub URL:** https://github.com/").append(snapshot.repository()).append("\n");
        md.append("- **Default Branch:** `").append(snapshot.defaultBranch()).append("`\n");
        md.append("- **Analyzed Commit SHA:** `").append(snapshot.commitSha()).append("` (`").append(snapshot.shortSha()).append("`)\n");
        md.append("- **Report Generated At:** `").append(Instant.now().toString()).append("`\n");
        if (snapshot.complexity() != null) {
            md.append("- **Complexity Scoring Version:** `").append(snapshot.complexity().scoringVersion()).append("`\n");
        }
        if (snapshot.securityDashboard() != null) {
            md.append("- **Security Scoring Version:** `").append(snapshot.securityDashboard().scoringVersion()).append("`\n");
            md.append("- **Dependency Scan Coverage:** ").append(snapshot.securityDashboard().dependencyScanCoveragePercent())
                    .append("% (").append(snapshot.securityDashboard().dependencyScanStatus()).append(")\n");
            md.append("- **Source Scan Coverage:** ").append(snapshot.securityDashboard().sourceScanCoveragePercent())
                    .append("% (").append(snapshot.securityDashboard().sourceScanStatus()).append(")\n");
        }
        md.append("\n");

        md.append("## 2. Executive Summary\n\n");
        if (includeComplexity && snapshot.complexity() != null) {
            ComplexityScoreResult c = snapshot.complexity();
            md.append("- **Complexity (Measured):** ")
                    .append(c.overallScore() != null ? c.overallScore() + "/100 (" + c.difficultyBand() + ")" : "Not measured")
                    .append(c.provisional() ? " [Provisional]" : "")
                    .append(" — ").append(c.summary()).append("\n");
        }
        if (includeSecurity && snapshot.securityDashboard() != null) {
            SecurityDashboardResult d = snapshot.securityDashboard();
            md.append("- **Security Risk (OSV + Static):** ")
                    .append(d.dependencyRiskScore() != null ? d.dependencyRiskScore() + "/100 (" + d.riskLevel() + ")" : "Unavailable")
                    .append(d.provisional() ? " [Provisional]" : "")
                    .append(" — ").append(d.summary()).append("\n");
        }
        if (includeComparison && comparison != null) {
            md.append("- **Comparison:** ").append(comparison.scoreComparisonNote()).append("\n");
        }
        md.append("\n");

        if (includeComplexity) {
            appendComplexitySections(md, snapshot);
        }
        if (includeSecurity) {
            appendSecuritySections(md, snapshot, cachedExplanations);
        }
        if (includeComparison) {
            appendComparisonSection(md, comparison);
        }

        appendLimitationsAndReferences(md, snapshot, includeComplexity, includeSecurity);
        return SecurityCodeScanner.maskKnownTokens(md.toString());
    }

    public byte[] generatePdf(
            RepositoryInspectResponse snapshot,
            String reportType,
            List<ExplainSecurityFindingResponse> cachedExplanations,
            SecurityCompareResponse comparison
    ) {
        String type = normalizeReportType(reportType);
        boolean includeComplexity = "COMPLETE".equals(type) || "COMPLEXITY".equals(type);
        boolean includeSecurity = "COMPLETE".equals(type) || "SECURITY".equals(type);
        boolean includeComparison = "COMPARISON".equals(type) || ("COMPLETE".equals(type) && comparison != null);

        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PdfWriter writer = new PdfWriter(doc);

            String title = switch (type) {
                case "SECURITY" -> "Security Analysis Report";
                case "COMPLEXITY" -> "Project Complexity Report";
                case "COMPARISON" -> "Security Comparison Report";
                default -> "Complete Repository Analysis Report";
            };

            writer.heading(title, 18);
            writer.paragraph("Repository: " + snapshot.repository() + " | Branch: " + snapshot.defaultBranch()
                    + " | Commit: " + snapshot.shortSha() + " (" + snapshot.commitSha() + ")");
            writer.paragraph("URL: https://github.com/" + snapshot.repository()
                    + " | Generated: " + Instant.now().toString());
            writer.spacer(6);

            writer.sectionTitle("Executive Summary");
            if (includeComplexity && snapshot.complexity() != null) {
                ComplexityScoreResult c = snapshot.complexity();
                writer.bullet("Complexity (" + c.scoringVersion() + "): "
                        + (c.overallScore() != null ? c.overallScore() + "/100 (" + c.difficultyBand() + ")" : "Not measured")
                        + (c.provisional() ? " [Provisional]" : "") + " - " + c.summary());
            }
            if (includeSecurity && snapshot.securityDashboard() != null) {
                SecurityDashboardResult d = snapshot.securityDashboard();
                writer.bullet("Dependency Risk (" + d.scoringVersion() + "): "
                        + (d.dependencyRiskScore() != null ? d.dependencyRiskScore() + "/100 (" + d.riskLevel() + ")" : "Unavailable")
                        + (d.provisional() ? " [Provisional]" : "")
                        + " | Dep coverage: " + d.dependencyScanCoveragePercent() + "% | Source coverage: " + d.sourceScanCoveragePercent() + "%");
                if (d.vulnerableDependencyPercent() != null) {
                    writer.bullet("Vulnerable dependency rate: " + d.vulnerableDependencyPercent() + "%");
                }
            }

            if (includeComplexity) {
                writer.spacer(6);
                writer.sectionTitle("Project Complexity & Metrics (Measured)");
                if (snapshot.complexity() != null) {
                    for (ComplexityCategoryScore cat : snapshot.complexity().categories()) {
                        writer.bullet(cat.name() + " (" + cat.weight() + "%): "
                                + (cat.score() != null ? cat.score() + "/100" : "Not measured")
                                + " - " + cat.explanation());
                    }
                }
                if (snapshot.metrics() != null && !snapshot.metrics().isEmpty()) {
                    writer.spacer(4);
                    for (RepositoryMetric metric : snapshot.metrics()) {
                        writer.bullet(metric.label() + ": "
                                + (metric.value() != null ? metric.value() + " " + metric.unit() : "Not measured")
                                + " [" + metric.status() + "]");
                    }
                }
            }

            if (includeSecurity) {
                if (snapshot.dependencies() != null) {
                    DependencyAnalysisResult deps = snapshot.dependencies();
                    writer.spacer(6);
                    writer.sectionTitle("Dependency Inventory Summary (Measured)");
                    writer.bullet("Total unique packages: " + deps.totalDependencies()
                            + " (Direct: " + deps.directCount() + ", Transitive: " + deps.transitiveCount()
                            + ", Runtime: " + deps.runtimeCount() + ", Dev: " + deps.devCount()
                            + ", Unresolved: " + deps.unresolvedVersionCount() + ")");
                    writer.bullet("Ecosystems: " + deps.ecosystemCounts());
                }

                if (snapshot.securityDashboard() != null) {
                    writer.spacer(6);
                    writer.sectionTitle("Severity Distribution (Confirmed Advisories + Heuristic Source)");
                    writer.drawSeverityChart(snapshot.securityDashboard().combinedSeverityCounts());
                }

                if (snapshot.vulnerabilities() != null) {
                    writer.spacer(6);
                    writer.sectionTitle("Dependency Vulnerabilities (Confirmed OSV Advisories)");
                    List<VulnerabilityFinding> vulns = snapshot.vulnerabilities().findings();
                    if (vulns.isEmpty()) {
                        writer.paragraph("No known dependency vulnerabilities reported (" + snapshot.vulnerabilities().note() + ").");
                    } else {
                        for (VulnerabilityFinding adv : vulns) {
                            String pkgs = adv.affectedPackages().stream()
                                    .map(p -> p.name() + "@" + p.version())
                                    .reduce((a, b) -> a + ", " + b).orElse("");
                            String fixed = adv.fixedVersions().isEmpty() ? "None listed" : String.join(", ", adv.fixedVersions());
                            writer.severityItem(adv.severity(), adv.advisoryId() + " | " + pkgs + " | Fixed: " + fixed,
                                    adv.summary());
                        }
                    }
                }

                if (snapshot.securityScan() != null) {
                    writer.spacer(6);
                    writer.sectionTitle("Source Code Security Findings (Heuristic - Review Required)");
                    List<SecurityFinding> findings = snapshot.securityScan().findings();
                    if (findings.isEmpty()) {
                        writer.paragraph("No heuristic source-code issues detected (" + snapshot.securityScan().note() + ").");
                    } else {
                        for (SecurityFinding f : findings) {
                            String loc = f.filePath() + (f.startLine() > 0 ? ":L" + f.startLine() : "");
                            writer.severityItem(f.severity(), f.ruleId() + " (" + f.category() + ", " + f.confidence() + ") at " + loc,
                                    "Evidence: " + SecurityCodeScanner.sanitizeLine(f.evidence()) + " | Remediation: " + f.remediation());
                        }
                    }
                }

                if (snapshot.fileSecurityReport() != null && !snapshot.fileSecurityReport().files().isEmpty()) {
                    writer.spacer(6);
                    writer.sectionTitle("Affected Files Summary");
                    for (FileSecurityEntry file : snapshot.fileSecurityReport().files()) {
                        writer.bullet(file.filePath() + " - " + file.findingCount() + " finding(s), highest: " + file.highestSeverity());
                    }
                }

                if (cachedExplanations != null && !cachedExplanations.isEmpty()) {
                    writer.spacer(6);
                    writer.sectionTitle("AI Explanations & Remediation Guidance (AI-Generated)");
                    for (ExplainSecurityFindingResponse exp : cachedExplanations) {
                        writer.bullet(exp.findingId() + " (" + exp.severity() + "): " + exp.simpleExplanation());
                        if (!exp.remediationSteps().isEmpty()) {
                            writer.paragraph("Remediation: " + String.join("; ", exp.remediationSteps()));
                        }
                    }
                }

                writer.spacer(6);
                writer.sectionTitle("Prioritized Remediation Checklist");
                if (snapshot.securityDashboard() != null && !snapshot.securityDashboard().priorityFindings().isEmpty()) {
                    for (PrioritySecurityFinding pf : snapshot.securityDashboard().priorityFindings()) {
                        writer.bullet("[" + pf.severity() + " | " + pf.sourceType() + "] " + pf.id() + " - " + pf.target() + ": " + pf.title());
                    }
                } else {
                    writer.paragraph("No priority remediation items.");
                }
            }

            if (includeComparison && comparison != null) {
                writer.spacer(6);
                writer.sectionTitle("Security Comparison Results");
                writer.bullet("Mode: " + comparison.comparisonMode() + " | " + comparison.scoreComparisonNote());
                writer.bullet("Baseline: " + comparison.baselineRepository() + " (" + shortSha(comparison.baselineCommitSha()) + ") vs Target: "
                        + comparison.targetRepository() + " (" + shortSha(comparison.targetCommitSha()) + ")");
                for (SecurityComparisonFinding f : comparison.findings()) {
                    writer.bullet("[" + f.status() + " | " + f.severity() + "] " + f.id() + " - " + f.title());
                }
            }

            writer.spacer(6);
            writer.sectionTitle("Analysis Limitations & Advisory References");
            if (snapshot.truncated()) {
                writer.bullet("Repository tree was truncated; results reflect a partial snapshot.");
            }
            if (snapshot.vulnerabilities() != null && !snapshot.vulnerabilities().notScannedPackages().isEmpty()) {
                writer.bullet("Unscanned dependencies (" + snapshot.vulnerabilities().notScannedPackages().size() + "): "
                        + String.join(", ", snapshot.vulnerabilities().notScannedPackages()));
            }
            writer.bullet("Source code security findings are heuristic pattern matches and require developer verification.");

            writer.closeWithFooters(snapshot.repository(), snapshot.shortSha());
            doc.save(out);
            return out.toByteArray();
        } catch (IOException ex) {
            throw new DraftGenerationException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to generate PDF report.", ex);
        }
    }

    private void appendComplexitySections(StringBuilder md, RepositoryInspectResponse snapshot) {
        md.append("## 3. Project Complexity & Architecture Metrics (Measured)\n\n");
        if (snapshot.complexity() != null) {
            ComplexityScoreResult c = snapshot.complexity();
            md.append("| Category | Weight | Score | Status |\n");
            md.append("| --- | --- | --- | --- |\n");
            for (ComplexityCategoryScore cat : c.categories()) {
                md.append("| ").append(cat.name()).append(" | ").append(cat.weight()).append("% | ")
                        .append(cat.score() != null ? cat.score() + "/100" : "Not measured")
                        .append(" | ").append(cat.status()).append(" |\n");
            }
            md.append("\n");
        }
        if (snapshot.metrics() != null && !snapshot.metrics().isEmpty()) {
            md.append("### Repository Metrics\n\n");
            for (RepositoryMetric m : snapshot.metrics()) {
                md.append("- **").append(m.label()).append(":** ")
                        .append(m.value() != null ? m.value() + " " + m.unit() : "Not measured")
                        .append(" (`").append(m.status()).append("`)\n");
            }
            md.append("\n");
        }
        if (snapshot.codeAnalysis() != null) {
            CodeAnalysisResult ca = snapshot.codeAnalysis();
            md.append("### Deep Code Analysis\n\n");
            md.append("- **Status:** `").append(ca.status()).append("` (Analyzed files: ").append(ca.analyzedFiles()).append(")\n");
            md.append("- **Note:** ").append(ca.note()).append("\n\n");
        }
    }

    private void appendSecuritySections(
            StringBuilder md,
            RepositoryInspectResponse snapshot,
            List<ExplainSecurityFindingResponse> cachedExplanations
    ) {
        if (snapshot.dependencies() != null) {
            DependencyAnalysisResult deps = snapshot.dependencies();
            md.append("## 4. Dependency Inventory Summary (Measured)\n\n");
            md.append("- **Total Unique Packages:** ").append(deps.totalDependencies())
                    .append(" (Direct: ").append(deps.directCount())
                    .append(", Transitive: ").append(deps.transitiveCount())
                    .append(", Runtime: ").append(deps.runtimeCount())
                    .append(", Dev: ").append(deps.devCount())
                    .append(", Unresolved: ").append(deps.unresolvedVersionCount()).append(")\n");
            md.append("- **Ecosystem Breakdown:** ").append(deps.ecosystemCounts()).append("\n\n");
        }

        if (snapshot.securityDashboard() != null) {
            SecurityDashboardResult d = snapshot.securityDashboard();
            md.append("## 5. Dependency Risk Score & Severity Distribution\n\n");
            md.append("- **Dependency Risk Score:** ")
                    .append(d.dependencyRiskScore() != null ? d.dependencyRiskScore() + "/100 (" + d.riskLevel() + ")" : "Unavailable")
                    .append(d.provisional() ? " [Provisional]" : "").append("\n");
            md.append("- **Vulnerable Dependency Rate:** ")
                    .append(d.vulnerableDependencyPercent() != null ? d.vulnerableDependencyPercent() + "%" : "Unavailable").append("\n");
            md.append("- **Combined Severity Counts:** ").append(d.combinedSeverityCounts()).append("\n\n");
        }

        if (snapshot.vulnerabilities() != null) {
            VulnerabilityAnalysisResult v = snapshot.vulnerabilities();
            md.append("## 6. Dependency Vulnerabilities (Confirmed OSV Advisories)\n\n");
            if (v.findings().isEmpty()) {
                md.append("No known dependency vulnerabilities detected (").append(v.note()).append(").\n\n");
            } else {
                md.append("| Advisory ID | Severity | Packages | Fixed Versions | Summary |\n");
                md.append("| --- | --- | --- | --- | --- |\n");
                for (VulnerabilityFinding adv : v.findings()) {
                    String pkgs = adv.affectedPackages().stream()
                            .map(p -> "`" + p.name() + "@" + p.version() + "`")
                            .reduce((a, b) -> a + ", " + b).orElse("-");
                    String fixed = adv.fixedVersions().isEmpty() ? "None listed" : String.join(", ", adv.fixedVersions());
                    md.append("| `").append(adv.advisoryId()).append("` | ").append(adv.severity())
                            .append(" | ").append(pkgs).append(" | ").append(fixed)
                            .append(" | ").append(escapePipe(adv.summary())).append(" |\n");
                }
                md.append("\n");
            }
        }

        if (snapshot.securityScan() != null) {
            SecurityScanResult s = snapshot.securityScan();
            md.append("## 7. Source Code Security Findings (Heuristic - Review Required)\n\n");
            if (s.findings().isEmpty()) {
                md.append("No potential source-code security issues detected (").append(s.note()).append(").\n\n");
            } else {
                md.append("| Rule ID | Severity | Confidence | Location | Sanitized Evidence | Remediation |\n");
                md.append("| --- | --- | --- | --- | --- | --- |\n");
                for (SecurityFinding f : s.findings()) {
                    String loc = "`" + f.filePath() + (f.startLine() > 0 ? ":L" + f.startLine() : "") + "`";
                    md.append("| `").append(f.ruleId()).append("` | ").append(f.severity())
                            .append(" | ").append(f.confidence()).append(" | ").append(loc)
                            .append(" | `").append(escapePipe(SecurityCodeScanner.sanitizeLine(f.evidence())))
                            .append("` | ").append(escapePipe(f.remediation())).append(" |\n");
                }
                md.append("\n");
            }
        }

        if (snapshot.fileSecurityReport() != null && !snapshot.fileSecurityReport().files().isEmpty()) {
            FileSecurityReportResult fsr = snapshot.fileSecurityReport();
            md.append("## 8. Affected Files\n\n");
            for (FileSecurityEntry file : fsr.files()) {
                md.append("- `").append(file.filePath()).append("` — ")
                        .append(file.findingCount()).append(" finding(s), highest severity: **")
                        .append(file.highestSeverity()).append("**\n");
            }
            md.append("\n");
        }

        if (cachedExplanations != null && !cachedExplanations.isEmpty()) {
            md.append("## 9. AI Explanations & Remediation Guidance (AI-Generated)\n\n");
            for (ExplainSecurityFindingResponse exp : cachedExplanations) {
                md.append("### `").append(exp.findingId()).append("` (").append(exp.severity()).append(")\n\n");
                md.append("- **Problem:** ").append(exp.simpleExplanation()).append("\n");
                md.append("- **Impact:** ").append(exp.securityImpact()).append("\n");
                if (!exp.remediationSteps().isEmpty()) {
                    md.append("- **Remediation:** ").append(String.join("; ", exp.remediationSteps())).append("\n");
                }
                md.append("\n");
            }
        }

        md.append("## 10. Prioritized Remediation Checklist\n\n");
        if (snapshot.securityDashboard() != null && !snapshot.securityDashboard().priorityFindings().isEmpty()) {
            for (PrioritySecurityFinding pf : snapshot.securityDashboard().priorityFindings()) {
                md.append("- [ ] **[").append(pf.severity()).append(" | ").append(pf.sourceType()).append("]** `")
                        .append(pf.id()).append("` (`").append(pf.target()).append("`) — ").append(pf.title()).append("\n");
            }
        } else {
            md.append("- No priority remediation items.\n");
        }
        md.append("\n");
    }

    private void appendComparisonSection(StringBuilder md, SecurityCompareResponse comparison) {
        md.append("## Security Comparison Results\n\n");
        if (comparison == null) {
            md.append("No comparison baseline was provided.\n\n");
            return;
        }
        md.append("- **Mode:** `").append(comparison.comparisonMode()).append("`\n");
        md.append("- **Baseline:** `").append(comparison.baselineRepository()).append("` (`")
                .append(shortSha(comparison.baselineCommitSha())).append("`)\n");
        md.append("- **Target:** `").append(comparison.targetRepository()).append("` (`")
                .append(shortSha(comparison.targetCommitSha())).append("`)\n");
        md.append("- **Comparability:** ").append(comparison.scoreComparisonNote()).append("\n");
        if (comparison.riskScoreDelta() != null) {
            md.append("- **Risk Score Delta:** ").append(comparison.riskScoreDelta()).append(" points\n");
        }
        if (!comparison.findings().isEmpty()) {
            md.append("\n| Status | Severity | Finding | Versions / Lines |\n");
            md.append("| --- | --- | --- | --- |\n");
            for (SecurityComparisonFinding f : comparison.findings()) {
                String ver = f.packageName() != null
                        ? f.packageName() + ": " + (f.previousVersion() != null ? f.previousVersion() : "-")
                        + " -> " + (f.currentVersion() != null ? f.currentVersion() : "-")
                        : "L" + (f.baselineLine() != null ? f.baselineLine() : "-")
                        + " -> L" + (f.targetLine() != null ? f.targetLine() : "-");
                md.append("| ").append(f.status()).append(" | ").append(f.severity())
                        .append(" | `").append(f.id()).append("` ").append(escapePipe(f.title()))
                        .append(" | ").append(ver).append(" |\n");
            }
        }
        md.append("\n");
    }

    private void appendLimitationsAndReferences(
            StringBuilder md,
            RepositoryInspectResponse snapshot,
            boolean includeComplexity,
            boolean includeSecurity
    ) {
        md.append("## Analysis Limitations & Advisory References\n\n");
        if (snapshot.truncated()) {
            md.append("- Repository file tree was truncated; metrics and findings reflect a partial snapshot.\n");
        }
        if (includeComplexity) {
            md.append("- Complexity scoring estimates implementation complexity only and does not grade code quality or runtime performance.\n");
        }
        if (includeSecurity) {
            md.append("- Source code security findings are heuristic static matches and require human review.\n");
            if (snapshot.vulnerabilities() != null && !snapshot.vulnerabilities().notScannedPackages().isEmpty()) {
                md.append("- Unscanned dependencies: ").append(String.join(", ", snapshot.vulnerabilities().notScannedPackages())).append("\n");
            }
            Set<String> refs = new LinkedHashSet<>();
            if (snapshot.vulnerabilities() != null) {
                for (VulnerabilityFinding adv : snapshot.vulnerabilities().findings()) {
                    refs.addAll(adv.references());
                }
            }
            if (!refs.isEmpty()) {
                md.append("\n### Advisory References\n\n");
                for (String url : refs) {
                    md.append("- ").append(url).append("\n");
                }
            }
        }
    }

    private static String normalizeReportType(String raw) {
        if (raw == null) {
            return "COMPLETE";
        }
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "SECURITY", "COMPLEXITY", "COMPARISON", "COMPLETE" -> upper;
            default -> "COMPLETE";
        };
    }

    private static String escapePipe(String text) {
        return text == null ? "" : text.replace("|", "\\|").replace("\n", " ");
    }

    private static String shortSha(String sha) {
        return sha != null && sha.length() >= 7 ? sha.substring(0, 7) : (sha != null ? sha : "");
    }

    private static final class PdfWriter {
        private final PDDocument doc;
        private final PDFont fontRegular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
        private final PDFont fontBold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);
        private final PDFont fontMono = new PDType1Font(Standard14Fonts.FontName.COURIER);
        private final float pageWidth = PDRectangle.A4.getWidth();
        private final float pageHeight = PDRectangle.A4.getHeight();
        private final float contentWidth = pageWidth - (2 * MARGIN);
        private PDPageContentStream cs;
        private float y;

        PdfWriter(PDDocument doc) throws IOException {
            this.doc = doc;
            newPage();
        }

        private void newPage() throws IOException {
            if (cs != null) {
                cs.close();
            }
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            cs = new PDPageContentStream(doc, page);
            y = pageHeight - MARGIN;
        }

        private void ensureSpace(float needed) throws IOException {
            if (y - needed < BOTTOM_LIMIT) {
                newPage();
            }
        }

        void heading(String text, float size) throws IOException {
            writeWrapped(sanitizePdfText(text), fontBold, size, new Color(91, 33, 182));
        }

        void sectionTitle(String text) throws IOException {
            ensureSpace(28);
            writeWrapped(sanitizePdfText(text), fontBold, 12.5f, new Color(31, 41, 55));
            cs.setStrokingColor(new Color(229, 231, 235));
            cs.moveTo(MARGIN, y + 4);
            cs.lineTo(pageWidth - MARGIN, y + 4);
            cs.stroke();
            y -= 8;
        }

        void paragraph(String text) throws IOException {
            writeWrapped(sanitizePdfText(text), fontRegular, 9.5f, new Color(55, 65, 81));
        }

        void bullet(String text) throws IOException {
            writeWrapped("- " + sanitizePdfText(text), fontRegular, 9.5f, new Color(31, 41, 55));
        }

        void severityItem(String severity, String header, String body) throws IOException {
            ensureSpace(32);
            Color sevColor = switch (severity.toUpperCase(Locale.ROOT)) {
                case "CRITICAL" -> new Color(185, 28, 28);
                case "HIGH" -> new Color(194, 65, 12);
                case "MEDIUM" -> new Color(180, 83, 9);
                case "LOW" -> new Color(29, 78, 216);
                default -> new Color(75, 85, 99);
            };
            writeWrapped("[" + severity + "] " + sanitizePdfText(header), fontBold, 9.5f, sevColor);
            writeWrapped("  " + sanitizePdfText(body), fontMono, 8.5f, new Color(55, 65, 81));
        }

        void drawSeverityChart(Map<String, Integer> counts) throws IOException {
            ensureSpace(105);
            List<String> order = List.of("CRITICAL", "HIGH", "MEDIUM", "LOW", "UNKNOWN");
            int max = 1;
            for (String s : order) {
                max = Math.max(max, counts.getOrDefault(s, 0));
            }
            for (String s : order) {
                int count = counts.getOrDefault(s, 0);
                Color barColor = switch (s) {
                    case "CRITICAL" -> new Color(220, 38, 38);
                    case "HIGH" -> new Color(234, 88, 12);
                    case "MEDIUM" -> new Color(217, 119, 6);
                    case "LOW" -> new Color(37, 99, 235);
                    default -> new Color(107, 114, 128);
                };
                cs.beginText();
                cs.setFont(fontBold, 8.5f);
                cs.setNonStrokingColor(new Color(31, 41, 55));
                cs.newLineAtOffset(MARGIN, y);
                cs.showText(s + " (" + count + ")");
                cs.endText();

                float barX = MARGIN + 100f;
                float maxBarWidth = contentWidth - 110f;
                cs.setNonStrokingColor(new Color(243, 244, 246));
                cs.addRect(barX, y - 2, maxBarWidth, 10);
                cs.fill();

                if (count > 0) {
                    float w = Math.max(6f, (count / (float) max) * maxBarWidth);
                    cs.setNonStrokingColor(barColor);
                    cs.addRect(barX, y - 2, w, 10);
                    cs.fill();
                }
                y -= 16f;
            }
        }

        void spacer(float pts) {
            y -= pts;
        }

        void closeWithFooters(String repo, String shortSha) throws IOException {
            if (cs != null) {
                cs.close();
                cs = null;
            }
            int totalPages = doc.getNumberOfPages();
            for (int i = 0; i < totalPages; i++) {
                PDPage page = doc.getPage(i);
                try (PDPageContentStream footerCs = new PDPageContentStream(
                        doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
                    footerCs.beginText();
                    footerCs.setFont(fontRegular, 8f);
                    footerCs.setNonStrokingColor(new Color(107, 114, 128));
                    footerCs.newLineAtOffset(MARGIN, 28f);
                    footerCs.showText(sanitizePdfText(
                            repo + " (" + shortSha + ") | Page " + (i + 1) + " of " + totalPages
                                    + " | Heuristic & AI sections require human review"));
                    footerCs.endText();
                }
            }
        }

        private void writeWrapped(String text, PDFont font, float size, Color color) throws IOException {
            List<String> lines = wrapText(text, font, size, contentWidth);
            for (String line : lines) {
                ensureSpace(LINE_HEIGHT);
                cs.beginText();
                cs.setFont(font, size);
                cs.setNonStrokingColor(color);
                cs.newLineAtOffset(MARGIN, y);
                cs.showText(line);
                cs.endText();
                y -= LINE_HEIGHT;
            }
        }

        private static List<String> wrapText(String text, PDFont font, float size, float maxWidth) throws IOException {
            List<String> lines = new ArrayList<>();
            if (text == null || text.isEmpty()) {
                return lines;
            }
            StringBuilder current = new StringBuilder();
            String[] words = text.split(" ");
            for (String word : words) {
                String candidate = current.isEmpty() ? word : current + " " + word;
                if (stringWidth(font, size, candidate) <= maxWidth) {
                    current.setLength(0);
                    current.append(candidate);
                } else {
                    if (!current.isEmpty()) {
                        lines.add(current.toString());
                        current.setLength(0);
                    }
                    // Break ultra-long tokens (e.g. long file paths) across lines cleanly
                    if (stringWidth(font, size, word) > maxWidth) {
                        StringBuilder chunk = new StringBuilder();
                        for (int i = 0; i < word.length(); i++) {
                            char ch = word.charAt(i);
                            if (stringWidth(font, size, chunk.toString() + ch) > maxWidth && !chunk.isEmpty()) {
                                lines.add(chunk.toString());
                                chunk.setLength(0);
                            }
                            chunk.append(ch);
                        }
                        current.append(chunk);
                    } else {
                        current.append(word);
                    }
                }
            }
            if (!current.isEmpty()) {
                lines.add(current.toString());
            }
            return lines;
        }

        private static float stringWidth(PDFont font, float size, String text) throws IOException {
            return (font.getStringWidth(text) / 1000f) * size;
        }

        private static String sanitizePdfText(String text) {
            if (text == null) {
                return "";
            }
            String masked = SecurityCodeScanner.maskKnownTokens(text)
                    .replace('\r', ' ')
                    .replace('\n', ' ')
                    .replace('\t', ' ')
                    .replace("\u2013", "-")
                    .replace("\u2014", "-")
                    .replace("\u2192", "->");
            StringBuilder ascii = new StringBuilder(masked.length());
            for (int i = 0; i < masked.length(); i++) {
                char c = masked.charAt(i);
                ascii.append(c >= 32 && c <= 126 ? c : '?');
            }
            return ascii.toString();
        }
    }
}
