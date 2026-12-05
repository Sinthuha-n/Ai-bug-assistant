package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.FileFindingEntry;
import com.planora.bugassistant.dto.FileSecurityEntry;
import com.planora.bugassistant.dto.FileSecurityReportResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class FileSecurityReportServiceTest {

    private final FileSecurityReportService service = new FileSecurityReportService();

    @Test
    void buildReport_groupsByFileDeduplicatesGeneratesCommitLinksAndMasksSecrets() {
        String commitSha = "abc1234567890def";
        String longPath = "services/billing/src/main/java/com/acme/billing/internal/v2/InvoiceDao.java";

        VulnerabilityFinding adv = new VulnerabilityFinding(
                "GHSA-jf85-cpcp-j695",
                List.of("CVE-2021-23337"),
                "HIGH",
                7.2,
                "Command Injection in lodash",
                "Detailed advisory text",
                List.of("4.17.21"),
                List.of("https://github.com/advisories/GHSA-jf85-cpcp-j695"),
                List.of(new AffectedPackageEvidence("lodash", "npm", "4.17.20", List.of("frontend/package-lock.json", "frontend/package-lock.json")))
        );

        VulnerabilityAnalysisResult vulns = new VulnerabilityAnalysisResult(
                "PARTIAL", "1 unresolved", "2026-12-05T12:00:00Z", commitSha,
                3, 2, 1, 1, 1, 67, 1,
                Map.of("CRITICAL", 0, "HIGH", 1, "MEDIUM", 0, "LOW", 0, "UNKNOWN", 0),
                List.of("unknown-pkg"),
                List.of(adv, adv) // duplicate advisory should be deduplicated within file
        );

        String rawToken = "sk-proj1234567890abcdef123456";
        SecurityFinding sqli = new SecurityFinding(
                "SEC-SQLI-001", "SQL Injection", "CRITICAL", "HIGH",
                longPath, 42, 42, "SELECT * FROM invoices WHERE id = " + idOrPlaceholder(), "Impact", "Use bind params"
        );
        SecurityFinding dupSqli = new SecurityFinding(
                "SEC-SQLI-001", "SQL Injection", "CRITICAL", "HIGH",
                longPath, 42, 42, "SELECT * FROM invoices WHERE id = " + idOrPlaceholder(), "Impact", "Use bind params"
        );
        SecurityFinding missingLineSecret = new SecurityFinding(
                "SEC-SECRET-001", "Hardcoded Secrets", "HIGH", "HIGH",
                longPath, 0, 0, "const key = \"" + rawToken + "\";", "Secret exposed", "Rotate key"
        );

        SecurityScanResult secScan = new SecurityScanResult(
                "MEASURED", "Scanned 2 files", commitSha, 2, 2, 3,
                Map.of("CRITICAL", 1, "HIGH", 1, "MEDIUM", 0, "LOW", 0),
                List.of(), List.of(), List.of(sqli, dupSqli, missingLineSecret)
        );

        FileSecurityReportResult report = service.buildReport("octocat/Hello-World", commitSha, vulns, secScan);

        assertThat(report.status()).isEqualTo("PARTIAL");
        assertThat(report.note()).contains("Dependency scan is partial");
        assertThat(report.totalAffectedFiles()).isEqualTo(2);
        assertThat(report.totalFindings()).isEqualTo(3); // 2 in longPath (deduped) + 1 in package-lock.json

        // Sorted by highest severity: longPath (CRITICAL) first, then frontend/package-lock.json (HIGH)
        FileSecurityEntry firstFile = report.files().get(0);
        assertThat(firstFile.filePath()).isEqualTo(longPath);
        assertThat(firstFile.highestSeverity()).isEqualTo("CRITICAL");
        assertThat(firstFile.findingCount()).isEqualTo(2);
        assertThat(firstFile.sourceFindingsCount()).isEqualTo(2);
        assertThat(firstFile.dependencyFindingsCount()).isZero();
        assertThat(firstFile.githubUrl()).isEqualTo("https://github.com/octocat/Hello-World/blob/" + commitSha + "/" + longPath);

        FileFindingEntry sqliEntry = firstFile.findings().get(0);
        assertThat(sqliEntry.startLine()).isEqualTo(42);
        assertThat(sqliEntry.githubLineUrl()).isEqualTo("https://github.com/octocat/Hello-World/blob/" + commitSha + "/" + longPath + "#L42");

        FileFindingEntry secretEntry = firstFile.findings().get(1);
        assertThat(secretEntry.startLine()).isNull(); // 0 normalized to null
        assertThat(secretEntry.githubLineUrl()).isEqualTo(firstFile.githubUrl());
        assertThat(secretEntry.sanitizedEvidence()).doesNotContain(rawToken);
        assertThat(secretEntry.sanitizedEvidence()).contains("sk-****");

        FileSecurityEntry lockFile = report.files().get(1);
        assertThat(lockFile.filePath()).isEqualTo("frontend/package-lock.json");
        assertThat(lockFile.dependencyFindingsCount()).isEqualTo(1);
        assertThat(lockFile.findings().get(0).findingType()).isEqualTo("DEPENDENCY");
        assertThat(lockFile.findings().get(0).fixedVersions()).containsExactly("4.17.21");
    }

    private static String idOrPlaceholder() {
        return "invoiceId";
    }
}
