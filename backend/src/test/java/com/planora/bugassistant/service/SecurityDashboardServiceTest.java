package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.SecurityDashboardResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SecurityDashboardServiceTest {

    private final SecurityDashboardService service = new SecurityDashboardService();

    @Test
    void summarize_calculatesScorePercentagesDeduplicatesAdvisoriesAndOrdersPriorityFindings() {
        VulnerabilityFinding critAdvisory = new VulnerabilityFinding(
                "GHSA-crit-1",
                List.of("CVE-2024-0001"),
                "CRITICAL",
                9.8,
                "Critical RCE",
                "Details",
                List.of("2.0.0"),
                List.of("https://osv.dev/GHSA-crit-1"),
                List.of(new AffectedPackageEvidence("pkg-a", "npm", "1.0.0", List.of("package-lock.json")))
        );
        // Duplicate advisory ID should not be double-counted
        VulnerabilityFinding duplicateCrit = new VulnerabilityFinding(
                "GHSA-crit-1",
                List.of("CVE-2024-0001"),
                "CRITICAL",
                9.8,
                "Critical RCE",
                "Details",
                List.of("2.0.0"),
                List.of("https://osv.dev/GHSA-crit-1"),
                List.of(new AffectedPackageEvidence("pkg-a", "npm", "1.0.0", List.of("package-lock.json")))
        );
        VulnerabilityFinding unknownAdvisory = new VulnerabilityFinding(
                "GHSA-unk-2",
                List.of(),
                "UNKNOWN",
                null,
                "Unknown severity issue",
                "Details",
                List.of(),
                List.of(),
                List.of(new AffectedPackageEvidence("pkg-b", "npm", "1.0.0", List.of("package-lock.json")))
        );

        VulnerabilityAnalysisResult vulns = new VulnerabilityAnalysisResult(
                "MEASURED",
                "Scanned 4 of 4",
                "2026-12-05T12:00:00Z",
                "abc1234",
                4, 4, 2, 2, 0, 100, 2,
                Map.of("CRITICAL", 1, "HIGH", 0, "MEDIUM", 0, "LOW", 0, "UNKNOWN", 1),
                List.of(),
                List.of(critAdvisory, duplicateCrit, unknownAdvisory)
        );

        SecurityScanResult secScan = new SecurityScanResult(
                "MEASURED",
                "Scanned 8 of 10",
                "abc1234",
                8, 10, 1,
                Map.of("CRITICAL", 0, "HIGH", 1, "MEDIUM", 0, "LOW", 0),
                List.of("scripts/deploy.py"),
                List.of(),
                List.of(new SecurityFinding(
                        "SEC-SQLI-001", "SQL Injection", "HIGH", "MEDIUM",
                        "src/Dao.java", 10, 10, "SELECT ...", "Impact", "Remediation"
                ))
        );

        SecurityDashboardResult result = service.summarize("abc1234", vulns, secScan);

        assertThat(result.scoringVersion()).isEqualTo("sec-v1.0.0");
        assertThat(result.scoreStatus()).isEqualTo("MEASURED");
        assertThat(result.provisional()).isFalse();
        assertThat(result.vulnerableDependencyPercent()).isEqualTo(50.0); // 2 / 4 * 100
        assertThat(result.dependencyScanCoveragePercent()).isEqualTo(100);
        assertThat(result.sourceScanCoveragePercent()).isEqualTo(80); // 8 / 10 * 100

        // Score = min(70, 25 + 3) + (2/4 * 30) = 28 + 15 = 43 -> Moderate
        assertThat(result.dependencyRiskScore()).isEqualTo(43);
        assertThat(result.riskLevel()).isEqualTo("Moderate");

        // Confirmed advisories kept separate from heuristic source findings
        assertThat(result.dependencySeverityCounts()).containsEntry("CRITICAL", 1).containsEntry("UNKNOWN", 1);
        assertThat(result.sourceSeverityCounts()).containsEntry("HIGH", 1);
        assertThat(result.combinedSeverityCounts()).containsEntry("CRITICAL", 1).containsEntry("HIGH", 1).containsEntry("UNKNOWN", 1);

        // Priority findings ordered CRITICAL (CONFIRMED) -> HIGH (HEURISTIC) -> UNKNOWN (CONFIRMED)
        assertThat(result.priorityFindings()).hasSize(3);
        assertThat(result.priorityFindings().get(0).id()).isEqualTo("GHSA-crit-1");
        assertThat(result.priorityFindings().get(0).sourceType()).isEqualTo("ADVISORY");
        assertThat(result.priorityFindings().get(1).id()).isEqualTo("SEC-SQLI-001");
        assertThat(result.priorityFindings().get(1).sourceType()).isEqualTo("HEURISTIC");
        assertThat(result.priorityFindings().get(2).id()).isEqualTo("GHSA-unk-2");
    }

    @Test
    void summarize_marksIncompleteCleanScanAsProvisionalNeverCompleteClean() {
        VulnerabilityAnalysisResult partialClean = new VulnerabilityAnalysisResult(
                "PARTIAL",
                "Scanned 2 of 4; 2 unresolved",
                "2026-12-05T12:00:00Z",
                "abc1234",
                4, 2, 2, 0, 2, 50, 0,
                Map.of("CRITICAL", 0, "HIGH", 0, "MEDIUM", 0, "LOW", 0, "UNKNOWN", 0),
                List.of("a (unresolved)", "b (unresolved)"),
                List.of()
        );

        SecurityDashboardResult result = service.summarize("abc1234", partialClean, null);

        assertThat(result.dependencyRiskScore()).isEqualTo(0);
        assertThat(result.provisional()).isTrue();
        assertThat(result.scoreStatus()).isEqualTo("PARTIAL");
        assertThat(result.summary()).contains("Provisional");
        assertThat(result.summary()).contains("incomplete scan cannot be treated as clean");
    }

    @Test
    void summarize_returnsUnavailableForZeroDependenciesAndProviderFailures() {
        VulnerabilityAnalysisResult zeroDeps = new VulnerabilityAnalysisResult(
                "NOT_MEASURED",
                "No dependencies",
                "2026-12-05T12:00:00Z",
                "sha0",
                0, 0, 0, 0, 0, 0, 0,
                Map.of(),
                List.of(),
                List.of()
        );
        SecurityDashboardResult zeroRes = service.summarize("sha0", zeroDeps, null);
        assertThat(zeroRes.scoreStatus()).isEqualTo("UNAVAILABLE");
        assertThat(zeroRes.riskLevel()).isEqualTo("UNAVAILABLE");
        assertThat(zeroRes.dependencyRiskScore()).isNull();
        assertThat(zeroRes.vulnerableDependencyPercent()).isNull();

        VulnerabilityAnalysisResult osvDown = new VulnerabilityAnalysisResult(
                "UNAVAILABLE",
                "OSV API rate limit exceeded",
                "2026-12-05T12:00:00Z",
                "sha1",
                5, 0, 0, 0, 5, 0, 0,
                Map.of(),
                List.of("react (scan failed)"),
                List.of()
        );
        SecurityDashboardResult downRes = service.summarize("sha1", osvDown, null);
        assertThat(downRes.scoreStatus()).isEqualTo("UNAVAILABLE");
        assertThat(downRes.dependencyRiskScore()).isNull();
        assertThat(downRes.dependencyScanStatus()).isEqualTo("UNAVAILABLE");
    }

    @Test
    void summarize_capsScoreAt100ForHighSeverityAnd100PercentVulnerable() {
        List<VulnerabilityFinding> manyCrits = List.of(
                new VulnerabilityFinding("G1", List.of(), "CRITICAL", 9.8, "s1", "d", List.of(), List.of(),
                        List.of(new AffectedPackageEvidence("p1", "npm", "1.0.0", List.of("package-lock.json")))),
                new VulnerabilityFinding("G2", List.of(), "CRITICAL", 9.8, "s2", "d", List.of(), List.of(),
                        List.of(new AffectedPackageEvidence("p1", "npm", "1.0.0", List.of("package-lock.json")))),
                new VulnerabilityFinding("G3", List.of(), "CRITICAL", 9.8, "s3", "d", List.of(), List.of(),
                        List.of(new AffectedPackageEvidence("p1", "npm", "1.0.0", List.of("package-lock.json"))))
        );
        VulnerabilityAnalysisResult vulns = new VulnerabilityAnalysisResult(
                "MEASURED", "Scanned 1 of 1", "2026-12-05T12:00:00Z", "sha",
                1, 1, 0, 1, 0, 100, 3,
                Map.of("CRITICAL", 3, "HIGH", 0, "MEDIUM", 0, "LOW", 0, "UNKNOWN", 0),
                List.of(),
                manyCrits
        );

        SecurityDashboardResult result = service.summarize("sha", vulns, null);
        assertThat(result.dependencyRiskScore()).isEqualTo(100);
        assertThat(result.riskLevel()).isEqualTo("Critical");
        assertThat(result.vulnerableDependencyPercent()).isEqualTo(100.0);
    }
}
