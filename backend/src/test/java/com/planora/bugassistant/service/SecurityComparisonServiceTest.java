package com.planora.bugassistant.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.planora.bugassistant.dto.AffectedPackageEvidence;
import com.planora.bugassistant.dto.DependencyAnalysisResult;
import com.planora.bugassistant.dto.DependencyEntry;
import com.planora.bugassistant.dto.DependencyEvidence;
import com.planora.bugassistant.dto.RepositoryInspectResponse;
import com.planora.bugassistant.dto.SecurityCompareResponse;
import com.planora.bugassistant.dto.SecurityComparisonFinding;
import com.planora.bugassistant.dto.SecurityDashboardResult;
import com.planora.bugassistant.dto.SecurityFinding;
import com.planora.bugassistant.dto.SecurityScanResult;
import com.planora.bugassistant.dto.VulnerabilityAnalysisResult;
import com.planora.bugassistant.dto.VulnerabilityFinding;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class SecurityComparisonServiceTest {

    private final SecurityComparisonService service = new SecurityComparisonService();

    private RepositoryInspectResponse snapshot(
            String repo,
            String sha,
            String scoringVersion,
            Integer riskScore,
            Double vulnPct,
            boolean provisional,
            String depStatus,
            List<String> notScannedPkgs,
            List<DependencyEntry> deps,
            List<VulnerabilityFinding> vulns,
            List<SecurityFinding> secFindings,
            boolean truncated
    ) {
        VulnerabilityAnalysisResult vulnRes = new VulnerabilityAnalysisResult(
                depStatus, "note", "2026-12-05T12:00:00Z", sha,
                deps.size(), deps.size() - notScannedPkgs.size(), 0, vulns.size(), notScannedPkgs.size(),
                deps.isEmpty() ? 0 : 100, vulns.size(),
                Map.of("CRITICAL", 0, "HIGH", vulns.size(), "MEDIUM", 0, "LOW", 0, "UNKNOWN", 0),
                notScannedPkgs, vulns
        );
        SecurityScanResult secRes = new SecurityScanResult(
                "MEASURED", "note", sha, 2, 2, secFindings.size(),
                Map.of("CRITICAL", 0, "HIGH", secFindings.size(), "MEDIUM", 0, "LOW", 0),
                List.of(), List.of(), secFindings
        );
        SecurityDashboardResult dash = new SecurityDashboardResult(
                scoringVersion, sha, "2026-12-05T12:00:00Z",
                riskScore == null ? "UNAVAILABLE" : (provisional ? "PARTIAL" : "MEASURED"),
                provisional, riskScore, riskScore == null ? "UNAVAILABLE" : "Moderate",
                "summary", vulnPct, 100, 100, depStatus, "MEASURED",
                Map.of(), Map.of(),
                Map.of("CRITICAL", 0, "HIGH", vulns.size() + secFindings.size(), "MEDIUM", 0, "LOW", 0, "UNKNOWN", 0),
                List.of()
        );
        DependencyAnalysisResult depRes = new DependencyAnalysisResult(
                "MEASURED", "note", deps.size(), deps.size(), 0, deps.size(), 0, 0,
                Map.of("npm", deps.size()), List.of("package-lock.json"), List.of(), List.of(), deps
        );
        return new RepositoryInspectResponse(
                repo, "main", sha, sha.substring(0, 7), 2, truncated, null,
                List.of(), List.of(), null, null, depRes, vulnRes, secRes, dash, null
        );
    }

    @Test
    void compare_sameRepoClassifiesNewResolvedUnchangedAttributionMovedLinesAndTrend() {
        DependencyEntry lodashOld = new DependencyEntry("lodash", "npm", "^4.17.20", "4.17.20", true, "DIRECT", "RUNTIME",
                List.of(new DependencyEvidence("package-lock.json", null, "4.17.20", "DIRECT", "RUNTIME")));
        DependencyEntry axiosSame = new DependencyEntry("axios", "npm", "^1.6.0", "1.6.0", true, "DIRECT", "RUNTIME",
                List.of(new DependencyEvidence("package-lock.json", null, "1.6.0", "DIRECT", "RUNTIME")));
        DependencyEntry expressSame = new DependencyEntry("express", "npm", "^4.18.0", "4.18.0", true, "DIRECT", "RUNTIME",
                List.of(new DependencyEvidence("package-lock.json", null, "4.18.0", "DIRECT", "RUNTIME")));

        // Baseline: lodash vuln (will be RESOLVED), express vuln (UNCHANGED via alias), SQLi at line 10 (UNCHANGED despite line move + rename)
        VulnerabilityFinding lodashVuln = new VulnerabilityFinding(
                "GHSA-lodash", List.of("CVE-2021-23337"), "HIGH", 7.2, "Lodash RCE", "details",
                List.of("4.17.21"), List.of(), List.of(new AffectedPackageEvidence("lodash", "npm", "4.17.20", List.of("package-lock.json")))
        );
        VulnerabilityFinding expressVulnBase = new VulnerabilityFinding(
                "GHSA-express", List.of("CVE-2024-1111"), "HIGH", 7.0, "Express issue", "details",
                List.of("4.19.2"), List.of(), List.of(new AffectedPackageEvidence("express", "npm", "4.18.0", List.of("package-lock.json")))
        );
        SecurityFinding sqliBase = new SecurityFinding(
                "SEC-SQLI-001", "SQL Injection", "HIGH", "MEDIUM",
                "src/OldDao.java", 10, 10, "SELECT * FROM users WHERE id = " + "id", "impact", "fix"
        );

        RepositoryInspectResponse baseline = snapshot(
                "octocat/app", "aaa11112222", "sec-v1.0.0", 45, 66.7, false, "MEASURED", List.of(),
                List.of(lodashOld, axiosSame, expressSame),
                List.of(lodashVuln, expressVulnBase),
                List.of(sqliBase),
                false
        );

        // Target: lodash fixed, express matched by CVE alias, axios@1.6.0 newly flagged by OSV DB update, SQLi moved to src/NewDao.java line 25
        DependencyEntry lodashNew = new DependencyEntry("lodash", "npm", "^4.17.21", "4.17.21", true, "DIRECT", "RUNTIME",
                List.of(new DependencyEvidence("package-lock.json", null, "4.17.21", "DIRECT", "RUNTIME")));
        VulnerabilityFinding expressVulnTarget = new VulnerabilityFinding(
                "OSV-express-alt", List.of("CVE-2024-1111"), "HIGH", 7.0, "Express issue", "details",
                List.of("4.19.2"), List.of(), List.of(new AffectedPackageEvidence("express", "npm", "4.18.0", List.of("package-lock.json")))
        );
        VulnerabilityFinding axiosNewDbVuln = new VulnerabilityFinding(
                "GHSA-axios-new", List.of("CVE-2025-9999"), "HIGH", 7.5, "New axios advisory", "details",
                List.of("1.7.0"), List.of(), List.of(new AffectedPackageEvidence("axios", "npm", "1.6.0", List.of("package-lock.json")))
        );
        SecurityFinding sqliMoved = new SecurityFinding(
                "SEC-SQLI-001", "SQL Injection", "HIGH", "MEDIUM",
                "src/NewDao.java", 25, 25, "SELECT * FROM users WHERE id = " + "id", "impact", "fix"
        );

        RepositoryInspectResponse target = snapshot(
                "octocat/app", "bbb33334444", "sec-v1.0.0", 30, 66.7, false, "MEASURED", List.of(),
                List.of(lodashNew, axiosSame, expressSame),
                List.of(expressVulnTarget, axiosNewDbVuln),
                List.of(sqliMoved),
                false
        );

        RepositoryInspectResponse olderSnap = snapshot(
                "octocat/app", "00011112222", "sec-v1.0.0", 60, 100.0, false, "MEASURED", List.of(),
                List.of(lodashOld), List.of(lodashVuln), List.of(), false
        );

        SecurityCompareResponse res = service.compare(baseline, target, List.of(olderSnap));

        assertThat(res.sameRepository()).isTrue();
        assertThat(res.scoresComparable()).isTrue();
        assertThat(res.riskScoreDelta()).isEqualTo(-15);
        assertThat(res.vulnerablePercentDelta()).isEqualTo(0.0);
        assertThat(res.trend()).hasSize(3);

        assertThat(res.findings()).anySatisfy(f -> {
            assertThat(f.id()).isEqualTo("GHSA-lodash");
            assertThat(f.status()).isEqualTo("RESOLVED");
        });
        assertThat(res.findings()).anySatisfy(f -> {
            assertThat(f.id()).isEqualTo("OSV-express-alt");
            assertThat(f.status()).isEqualTo("UNCHANGED");
        });
        assertThat(res.findings()).anySatisfy(f -> {
            assertThat(f.id()).isEqualTo("GHSA-axios-new");
            assertThat(f.status()).isEqualTo("NEW");
            assertThat(f.attribution()).isEqualTo("ADVISORY_DB_UPDATE");
        });
        assertThat(res.findings()).anySatisfy(f -> {
            assertThat(f.id()).isEqualTo("SEC-SQLI-001");
            assertThat(f.status()).isEqualTo("UNCHANGED");
            assertThat(f.baselineLine()).isEqualTo(10);
            assertThat(f.targetLine()).isEqualTo(25);
        });
    }

    @Test
    void compare_neverMarksUnscannedFindingsResolvedAndBlocksIncompatibleScores() {
        VulnerabilityFinding lodashVuln = new VulnerabilityFinding(
                "GHSA-lodash", List.of(), "HIGH", 7.2, "Lodash RCE", "details",
                List.of("4.17.21"), List.of(), List.of(new AffectedPackageEvidence("lodash", "npm", "4.17.20", List.of("package-lock.json")))
        );

        RepositoryInspectResponse baseline = snapshot(
                "octocat/app", "aaa1111", "sec-v1.0.0", 40, 50.0, false, "MEASURED", List.of(),
                List.of(), List.of(lodashVuln), List.of(), false
        );
        // Target scan failed for lodash (or truncated) and uses different scoring version
        RepositoryInspectResponse incompleteTarget = snapshot(
                "octocat/app", "bbb2222", "sec-v2.0.0", 0, 0.0, true, "PARTIAL", List.of("lodash (scan failed)"),
                List.of(), List.of(), List.of(), false
        );

        SecurityCompareResponse res = service.compare(baseline, incompleteTarget, List.of());

        assertThat(res.scoresComparable()).isFalse();
        assertThat(res.riskScoreDelta()).isNull();
        assertThat(res.scoreComparisonNote()).contains("scoring versions differ");
        assertThat(res.findings()).hasSize(1);
        SecurityComparisonFinding finding = res.findings().get(0);
        assertThat(finding.status()).isEqualTo("INDETERMINATE");
        assertThat(finding.attribution()).isEqualTo("SCAN_COVERAGE");
    }

    @Test
    void compare_crossRepositoryUsesBaselineOnlyTargetOnlySharedNeverNewOrResolved() {
        VulnerabilityFinding baseOnly = new VulnerabilityFinding(
                "GHSA-1", List.of(), "HIGH", 7.0, "Vuln 1", "d", List.of(), List.of(),
                List.of(new AffectedPackageEvidence("pkg-a", "npm", "1.0.0", List.of("package-lock.json")))
        );
        VulnerabilityFinding targetOnly = new VulnerabilityFinding(
                "GHSA-2", List.of(), "MEDIUM", 5.0, "Vuln 2", "d", List.of(), List.of(),
                List.of(new AffectedPackageEvidence("pkg-b", "npm", "2.0.0", List.of("package-lock.json")))
        );

        RepositoryInspectResponse repoA = snapshot(
                "acme/repo-a", "aaa1111", "sec-v1.0.0", 25, 100.0, false, "MEASURED", List.of(),
                List.of(), List.of(baseOnly), List.of(), false
        );
        RepositoryInspectResponse repoB = snapshot(
                "acme/repo-b", "bbb2222", "sec-v1.0.0", 15, 50.0, false, "MEASURED", List.of(),
                List.of(), List.of(targetOnly), List.of(), false
        );

        SecurityCompareResponse res = service.compare(repoA, repoB, List.of());

        assertThat(res.sameRepository()).isFalse();
        assertThat(res.comparisonMode()).isEqualTo("CROSS_REPOSITORY");
        assertThat(res.findings()).extracting("status")
                .containsExactlyInAnyOrder("BASELINE_ONLY", "TARGET_ONLY")
                .doesNotContain("NEW", "RESOLVED");
    }
}
