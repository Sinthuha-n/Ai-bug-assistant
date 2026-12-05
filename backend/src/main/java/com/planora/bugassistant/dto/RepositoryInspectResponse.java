package com.planora.bugassistant.dto;

import java.util.List;

public record RepositoryInspectResponse(
        String repository,
        String defaultBranch,
        String commitSha,
        String shortSha,
        int totalFilesReturned,
        boolean truncated,
        String truncationNotice,
        List<RepositoryFileEntry> files,
        List<RepositoryMetric> metrics,
        ComplexityScoreResult complexity,
        CodeAnalysisResult codeAnalysis,
        DependencyAnalysisResult dependencies,
        VulnerabilityAnalysisResult vulnerabilities,
        SecurityScanResult securityScan,
        SecurityDashboardResult securityDashboard,
        FileSecurityReportResult fileSecurityReport
) {
}
