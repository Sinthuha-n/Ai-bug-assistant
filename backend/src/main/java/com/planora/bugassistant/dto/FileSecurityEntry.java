package com.planora.bugassistant.dto;

import java.util.List;

public record FileSecurityEntry(
        String filePath,
        int findingCount,
        String highestSeverity,
        List<String> categories,
        String githubUrl,
        int dependencyFindingsCount,
        int sourceFindingsCount,
        List<FileFindingEntry> findings
) {
}
