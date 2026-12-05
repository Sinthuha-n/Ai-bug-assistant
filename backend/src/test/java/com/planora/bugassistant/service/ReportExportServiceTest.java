package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.ComplexityCategoryScore;
import com.planora.bugassistant.dto.ComplexityScoreResult;
import com.planora.bugassistant.dto.DependencyAnalysisResult;
import com.planora.bugassistant.dto.ExplainSecurityFindingResponse;
import com.planora.bugassistant.dto.FileFindingEntry;
import com.planora.bugassistant.dto.FileSecurityEntry;
import com.planora.bugassistant.dto.FileSecurityReportResult;
import com.planora.bugassistant.dto.PrioritySecurityFinding;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.RepositoryMetric;
import com.planora.bugassistant.dto.SecurityDashboardResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.TestObservation;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.junit.jupiter.api.Test;

class ReportExportServiceTest {

    private final ReportExportService service = new ReportExportService();

    @Test
    void generateMarkdownAndPdf_handlesLongPathsLargeListsAndMasksSecrets() throws IOException {
        String rawSecret = "sk-proj1234567890abcdef123456";
        String longPath = "services/payments/deeply/nested/module/src/main/java/com/acme/payments/internal/v2/VeryLongProcessorFileName.java";

        List<SecurityFinding> manyFindings = new ArrayList<>();
        for (int i = 1; i <= 45; i++) {
            manyFindings.add(new SecurityFinding(
                    "SEC-SECRET-001",
                    "Hardcoded Secrets",
                    i % 2 == 0 ? "CRITICAL" : "HIGH",
                    "HIGH",
                    longPath,
                    i,
                    i,
                    "const key = \"" + rawSecret + "\";",
                    "Potential hardcoded key",
                    "Move to env var"
            ));
        }

        VulnerabilityFinding adv = new VulnerabilityFinding(
                "GHSA-jf85-cpcp-j695",
                List.of("CVE-2021-23337"),
                "HIGH",
                7.2,
                "Command injection in lodash",
                "Details",
                List.of("4.17.21"),
                List.of("https://github.com/advisories/GHSA-jf85-cpcp-j695"),
                List.of(new AffectedPackageEvidence("lodash", "npm", "4.17.20", List.of("frontend/package-lock.json")))
        );

        RepositoryInspectResponse snapshot = new RepositoryInspectResponse(
                "octocat/Hello-World",
                "main",
                "abc1234567890def",
                "abc1234",
                12,
                true,
                "Truncated tree",
                List.of(),
                List.of(new RepositoryMetric("source_files", "Source Files", 10, "MEASURED", "files", "ok", List.of())),
                new ComplexityScoreResult(
                        "v1.0.0", "abc1234567890def", 52, "Intermediate", "MEASURED", false, 100, "Complete",
                        List.of(new ComplexityCategoryScore("codebase_size", "Codebase Size", 25, 50, "MEASURED", Map.of(), "ok", List.of())),
                        new TestObservation(2, "MEASURED", "ok", List.of())
                ),
                null,
                new DependencyAnalysisResult("PARTIAL", "1 unresolved", 5, 4, 1, 4, 1, 1, Map.of("npm", 5), List.of("frontend/package-lock.json"), List.of(), List.of(), List.of()),
                new VulnerabilityAnalysisResult("PARTIAL", "1 unresolved", "2026-12-05T12:00:00Z", "abc1234567890def",
                        5, 4, 3, 1, 1, 80, 1, Map.of("CRITICAL", 0, "HIGH", 1, "MEDIUM", 0, "LOW", 0, "UNKNOWN", 0),
                        List.of("unknown-pkg (unresolved version)"), List.of(adv)),
                new SecurityScanResult("MEASURED", "Scanned 10 files", "abc1234567890def", 10, 10, 45,
                        Map.of("CRITICAL", 22, "HIGH", 23, "MEDIUM", 0, "LOW", 0), List.of(), List.of(), manyFindings),
                new SecurityDashboardResult("sec-v1.0.0", "abc1234567890def", "2026-12-05T12:00:00Z",
                        "PARTIAL", true, 32, "Moderate", "Provisional score", 25.0, 80, 100, "PARTIAL", "MEASURED",
                        Map.of(), Map.of(), Map.of("CRITICAL", 22, "HIGH", 24, "MEDIUM", 0, "LOW", 0, "UNKNOWN", 0),
                        List.of(new PrioritySecurityFinding("GHSA-jf85-cpcp-j695", "ADVISORY", "Command injection", "HIGH", "CONFIRMED", "lodash@4.17.20", List.of("frontend/package-lock.json"), "CVE-2021-23337"))),
                new FileSecurityReportResult("PARTIAL", "note", "abc1234567890def", 1, 1,
                        List.of(new FileSecurityEntry(longPath, 1, "CRITICAL", List.of("Hardcoded Secrets"), "https://github.com/octocat/Hello-World/blob/abc1234567890def/" + longPath, 0, 1, List.<FileFindingEntry>of())))
        );

        List<ExplainSecurityFindingResponse> explanations = List.of(
                new ExplainSecurityFindingResponse(
                        "GHSA-jf85-cpcp-j695", "DEPENDENCY", "Dependency Vulnerability", "HIGH", "CONFIRMED",
                        "frontend/package-lock.json", null, null, "lodash", "4.17.20", List.of("4.17.21"),
                        List.of("CVE-2021-23337"), List.of(), "lodash@4.17.20",
                        "Lodash template injection.", "RCE risk.", "Matched OSV.",
                        List.of("Upgrade to 4.17.21."), "", List.of("Run npm test."), List.of(), true, false
                )
        );

        String md = service.generateMarkdown(snapshot, "COMPLETE", explanations, null);
        assertThat(md).contains("# Complete Repository Analysis Report");
        assertThat(md).contains("octocat/Hello-World");
        assertThat(md).contains("52/100 (Intermediate)");
        assertThat(md).contains("32/100 (Moderate)");
        assertThat(md).contains("GHSA-jf85-cpcp-j695");
        assertThat(md).contains("https://github.com/advisories/GHSA-jf85-cpcp-j695");
        assertThat(md).doesNotContain(rawSecret);

        byte[] pdfBytes = service.generatePdf(snapshot, "COMPLETE", explanations, null);
        assertThat(pdfBytes).isNotEmpty();
        try (PDDocument loaded = Loader.loadPDF(pdfBytes)) {
            assertThat(loaded.getNumberOfPages()).isGreaterThanOrEqualTo(2);
        }
    }

    @Test
    void generateMarkdownAndPdf_handlesEmptyFindingsAndMissingSections() throws IOException {
        RepositoryInspectResponse emptySnapshot = new RepositoryInspectResponse(
                "octocat/empty", "main", "1111111", "1111111", 0, false, null,
                List.of(), List.of(), null, null, null, null, null, null, null
        );

        String md = service.generateMarkdown(emptySnapshot, "SECURITY", List.of(), null);
        assertThat(md).contains("# Security Analysis Report");
        assertThat(md).contains("octocat/empty");

        byte[] pdfBytes = service.generatePdf(emptySnapshot, "SECURITY", List.of(), null);
        try (PDDocument loaded = Loader.loadPDF(pdfBytes)) {
            assertThat(loaded.getNumberOfPages()).isEqualTo(1);
        }
    }
}
