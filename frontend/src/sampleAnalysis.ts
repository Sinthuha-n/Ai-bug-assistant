import type {
  CodeAnalysisResult,
  DependencyAnalysisResult,
  ExplainSecurityFindingResponse,
  FileSecurityReportResult,
  SecurityDashboardResult,
  SecurityFixTicketResponse,
  SecurityScanResult,
  VulnerabilityAnalysisResult,
} from './types'

export interface AnalysisEvidenceItem {
  label: string;
  count: string;
  paths: string[];
}

export interface AnalysisCategory {
  id: string;
  name: string;
  score: number | null;
  status: 'measured' | 'not_measured';
  summary: string;
  observedSignal?: string;
  evidence: AnalysisEvidenceItem[];
}

export interface SampleAnalysisFixture {
  repository: string;
  stack: string[];
  overallScore: number;
  difficultyBand: string;
  categories: AnalysisCategory[];
}

export const SAMPLE_ANALYSIS: SampleAnalysisFixture = {
  repository: 'Sinthuha-n/ai-bug-assistant',
  stack: ['React 19', 'TypeScript', 'Vite', 'Spring Boot 3.5', 'Java 21', 'PostgreSQL'],
  overallScore: 74,
  difficultyBand: 'Moderate–High',
  categories: [
    {
      id: 'architecture',
      name: 'Architecture & Modules',
      score: 78,
      status: 'measured',
      summary: 'Multi-module web app separating React SPA, Spring Boot REST API, and PostgreSQL persistence.',
      evidence: [
        {
          label: 'Backend controllers & services',
          count: '9 classes',
          paths: [
            'backend/src/main/java/com/planora/bugassistant/controller/BugReportController.java',
            'backend/src/main/java/com/planora/bugassistant/service/OpenAiBugReportDraftService.java',
            'backend/src/main/java/com/planora/bugassistant/service/IssueSearchService.java',
          ],
        },
        {
          label: 'Frontend source modules',
          count: '6 files',
          paths: [
            'frontend/src/App.tsx',
            'frontend/src/markdown.ts',
            'frontend/src/auth.ts',
          ],
        },
      ],
    },
    {
      id: 'integrations',
      name: 'External Integrations',
      score: 82,
      status: 'measured',
      summary: 'Integrates with OpenAI Structured Outputs, OpenAI Embeddings, and GitHub Issues REST API.',
      evidence: [
        {
          label: 'Provider clients & properties',
          count: '4 integrations',
          paths: [
            'backend/src/main/java/com/planora/bugassistant/config/RestClientConfig.java',
            'backend/src/main/java/com/planora/bugassistant/service/OpenAiEmbeddingService.java',
            'backend/src/main/java/com/planora/bugassistant/service/GitHubIssueService.java',
          ],
        },
      ],
    },
    {
      id: 'data',
      name: 'Data & Search',
      score: 72,
      status: 'measured',
      summary: 'PostgreSQL schema with full-text GIN index, optional pgvector embeddings, and atomic quota tracking.',
      evidence: [
        {
          label: 'SQL tables & repositories',
          count: '3 tables, 2 repositories',
          paths: [
            'backend/src/main/resources/schema.sql',
            'backend/src/main/java/com/planora/bugassistant/repository/IssueRepository.java',
            'backend/src/main/java/com/planora/bugassistant/repository/QuotaRepository.java',
          ],
        },
      ],
    },
    {
      id: 'authentication',
      name: 'Authentication & Access Control',
      score: 65,
      status: 'measured',
      summary: 'Observed OIDC/JWT resource server and per-user daily quota enforcement for hosted mode.',
      observedSignal: 'Observed signal: OAuth2 JWT + per-user quota',
      evidence: [
        {
          label: 'Security & quota guards',
          count: '3 files',
          paths: [
            'backend/src/main/java/com/planora/bugassistant/config/SecurityConfig.java',
            'backend/src/main/java/com/planora/bugassistant/service/QuotaService.java',
            'frontend/src/auth.ts',
          ],
        },
      ],
    },
    {
      id: 'runtime-telemetry',
      name: 'Runtime Performance & Coverage',
      score: null,
      status: 'not_measured',
      summary: 'Live runtime latency and line-by-line test coverage are not measured from static repository inspection.',
      evidence: [
        {
          label: 'Static inspection scope',
          count: '0 runtime traces',
          paths: [
            'frontend/src/App.test.tsx',
            'backend/src/test/java/com/planora/bugassistant/controller/HostedModeControllerTest.java',
          ],
        },
      ],
    },
  ],
}

export const SAMPLE_CODE_ANALYSIS: CodeAnalysisResult = {
  status: 'MEASURED',
  note: 'Sample static code analysis across representative TypeScript and Java files.',
  analyzedFiles: 12,
  topFunctions: [
    {
      name: 'inspectRepository',
      language: 'Java',
      complexity: 9,
      filePath: 'backend/src/main/java/com/planora/bugassistant/service/GitHubRepositoryInspectService.java',
      startLine: 73,
      endLine: 175,
    },
    {
      name: 'BugAssistantPage',
      language: 'TypeScript',
      complexity: 7,
      filePath: 'frontend/src/components/BugAssistantPage.tsx',
      startLine: 41,
      endLine: 390,
    },
  ],
  repeatedBlocks: [
    {
      tokenCount: 20,
      firstLocation: {
        filePath: 'backend/src/main/java/com/planora/bugassistant/service/OpenAiBugReportDraftService.java',
        startLine: 162,
        endLine: 179,
      },
      secondLocation: {
        filePath: 'backend/src/main/java/com/planora/bugassistant/service/GitHubIssueService.java',
        startLine: 102,
        endLine: 118,
      },
    },
  ],
  patterns: [
    {
      id: 'spring_security',
      name: 'Spring Security Configuration',
      detected: true,
      locations: [
        {
          filePath: 'backend/src/main/java/com/planora/bugassistant/config/SecurityConfig.java',
          startLine: 19,
          endLine: 19,
        },
      ],
    },
    {
      id: 'websocket_handlers',
      name: 'WebSocket Handlers',
      detected: false,
      locations: [],
    },
    {
      id: 'controller_layer',
      name: 'Controller Layer',
      detected: true,
      locations: [
        {
          filePath: 'backend/src/main/java/com/planora/bugassistant/controller/BugReportController.java',
          startLine: 15,
          endLine: 15,
        },
      ],
    },
    {
      id: 'service_layer',
      name: 'Service Layer',
      detected: true,
      locations: [
        {
          filePath: 'backend/src/main/java/com/planora/bugassistant/service/OpenAiBugReportDraftService.java',
          startLine: 23,
          endLine: 23,
        },
      ],
    },
    {
      id: 'repository_layer',
      name: 'Repository Layer',
      detected: true,
      locations: [
        {
          filePath: 'backend/src/main/java/com/planora/bugassistant/repository/IssueRepository.java',
          startLine: 16,
          endLine: 16,
        },
      ],
    },
  ],
  parseFailures: [],
}

export const SAMPLE_DEPENDENCIES: DependencyAnalysisResult = {
  status: 'MEASURED',
  note: 'Sample dependency inventory across frontend (npm) and backend (Maven) manifests.',
  totalDependencies: 6,
  directCount: 5,
  transitiveCount: 1,
  runtimeCount: 4,
  devCount: 2,
  unresolvedVersionCount: 1,
  ecosystemCounts: {
    npm: 4,
    Maven: 2,
  },
  manifestFiles: [
    'frontend/package.json',
    'frontend/package-lock.json',
    'backend/pom.xml',
  ],
  unsupportedFormats: [],
  parseFailures: [],
  dependencies: [
    {
      name: 'react',
      ecosystem: 'npm',
      declaredVersion: '^19.0.0',
      resolvedVersion: '19.0.0',
      versionResolved: true,
      relation: 'DIRECT',
      scope: 'RUNTIME',
      evidence: [
        {
          sourceFile: 'frontend/package.json',
          declaredVersion: '^19.0.0',
          resolvedVersion: '19.0.0',
          relation: 'DIRECT',
          scope: 'RUNTIME',
        },
        {
          sourceFile: 'frontend/package-lock.json',
          declaredVersion: null,
          resolvedVersion: '19.0.0',
          relation: 'DIRECT',
          scope: 'RUNTIME',
        },
      ],
    },
    {
      name: 'react-dom',
      ecosystem: 'npm',
      declaredVersion: '^19.0.0',
      resolvedVersion: '19.0.0',
      versionResolved: true,
      relation: 'DIRECT',
      scope: 'RUNTIME',
      evidence: [
        {
          sourceFile: 'frontend/package.json',
          declaredVersion: '^19.0.0',
          resolvedVersion: '19.0.0',
          relation: 'DIRECT',
          scope: 'RUNTIME',
        },
        {
          sourceFile: 'frontend/package-lock.json',
          declaredVersion: null,
          resolvedVersion: '19.0.0',
          relation: 'DIRECT',
          scope: 'RUNTIME',
        },
      ],
    },
    {
      name: 'vitest',
      ecosystem: 'npm',
      declaredVersion: '^5.1.2',
      resolvedVersion: '5.1.2',
      versionResolved: true,
      relation: 'DIRECT',
      scope: 'DEV',
      evidence: [
        {
          sourceFile: 'frontend/package.json',
          declaredVersion: '^5.1.2',
          resolvedVersion: '5.1.2',
          relation: 'DIRECT',
          scope: 'DEV',
        },
        {
          sourceFile: 'frontend/package-lock.json',
          declaredVersion: null,
          resolvedVersion: '5.1.2',
          relation: 'DIRECT',
          scope: 'DEV',
        },
      ],
    },
    {
      name: 'scheduler',
      ecosystem: 'npm',
      declaredVersion: null,
      resolvedVersion: '0.25.0',
      versionResolved: true,
      relation: 'TRANSITIVE',
      scope: 'RUNTIME',
      evidence: [
        {
          sourceFile: 'frontend/package-lock.json',
          declaredVersion: null,
          resolvedVersion: '0.25.0',
          relation: 'TRANSITIVE',
          scope: 'RUNTIME',
        },
      ],
    },
    {
      name: 'org.springframework.boot:spring-boot-starter-web',
      ecosystem: 'Maven',
      declaredVersion: null,
      resolvedVersion: null,
      versionResolved: false,
      relation: 'DIRECT',
      scope: 'RUNTIME',
      evidence: [
        {
          sourceFile: 'backend/pom.xml',
          declaredVersion: null,
          resolvedVersion: null,
          relation: 'DIRECT',
          scope: 'RUNTIME',
        },
      ],
    },
    {
      name: 'org.springframework.boot:spring-boot-starter-test',
      ecosystem: 'Maven',
      declaredVersion: '3.5.16',
      resolvedVersion: '3.5.16',
      versionResolved: true,
      relation: 'DIRECT',
      scope: 'DEV',
      evidence: [
        {
          sourceFile: 'backend/pom.xml',
          declaredVersion: '3.5.16',
          resolvedVersion: '3.5.16',
          relation: 'DIRECT',
          scope: 'DEV',
        },
      ],
    },
  ],
}

export const SAMPLE_VULNERABILITIES: VulnerabilityAnalysisResult = {
  status: 'PARTIAL',
  note: 'Sample OSV scan across 5 of 6 dependencies: 2 vulnerable (2 unique advisories), 3 with no known findings. 1 package was not scanned.',
  scannedAt: '2026-12-05T12:00:00Z',
  commitSha: 'sample',
  totalDependencies: 6,
  scannedPackagesCount: 5,
  cleanPackagesCount: 3,
  vulnerablePackagesCount: 2,
  notScannedCount: 1,
  scanCoveragePercent: 83,
  totalFindings: 2,
  severityCounts: {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 1,
    LOW: 0,
    UNKNOWN: 0,
  },
  notScannedPackages: [
    'org.springframework.boot:spring-boot-starter-web (unresolved version)',
  ],
  findings: [
    {
      advisoryId: 'GHSA-jf85-cpcp-j695',
      aliases: ['CVE-2021-23337'],
      severity: 'HIGH',
      cvssScore: 7.2,
      summary: 'Sample finding: Command Injection in lodash template utility',
      details:
        'Sample advisory description: Versions prior to 4.17.21 are vulnerable to Command Injection via the template function when untrusted options are passed.',
      fixedVersions: ['4.17.21'],
      references: [
        'https://github.com/advisories/GHSA-jf85-cpcp-j695',
        'https://nvd.nist.gov/vuln/detail/CVE-2021-23337',
      ],
      affectedPackages: [
        {
          name: 'lodash',
          ecosystem: 'npm',
          version: '4.17.20',
          sourceFiles: ['frontend/package-lock.json'],
        },
      ],
    },
    {
      advisoryId: 'GHSA-93q8-gq69-wqmw',
      aliases: ['CVE-2024-45296'],
      severity: 'MEDIUM',
      cvssScore: 5.3,
      summary: 'Sample finding: StackOverflowError in path-to-regexp',
      details:
        'Sample advisory description: Certain regular expressions generated for backtracking route patterns can trigger excessive recursion.',
      fixedVersions: ['0.1.10', '8.0.0'],
      references: ['https://github.com/advisories/GHSA-93q8-gq69-wqmw'],
      affectedPackages: [
        {
          name: 'path-to-regexp',
          ecosystem: 'npm',
          version: '0.1.7',
          sourceFiles: ['frontend/package-lock.json'],
        },
      ],
    },
  ],
}

export const SAMPLE_SECURITY_SCAN: SecurityScanResult = {
  status: 'MEASURED',
  note: 'Sample static security scan across 12 eligible files; detected 2 potential security issues (heuristic findings require human review).',
  commitSha: 'sample',
  scannedFiles: 12,
  totalEligibleFiles: 12,
  totalFindings: 2,
  severityCounts: {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 1,
    LOW: 0,
  },
  unsupportedFiles: [],
  skippedOrFailedFiles: [],
  findings: [
    {
      ruleId: 'SEC-SQLI-001',
      category: 'SQL Injection',
      severity: 'HIGH',
      confidence: 'MEDIUM',
      filePath: 'backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java',
      startLine: 28,
      endLine: 28,
      evidence: 'return "SELECT * FROM issues WHERE project_id = " + projectId;',
      explanation:
        'Sample finding: Potential SQL injection via dynamic string concatenation in a SQL query; heuristic finding requiring review.',
      remediation:
        'Use parameterized queries / prepared statements (e.g., JdbcTemplate bind parameters) instead of string concatenation.',
    },
    {
      ruleId: 'SEC-XSS-001',
      category: 'Unsafe HTML Rendering',
      severity: 'MEDIUM',
      confidence: 'MEDIUM',
      filePath: 'frontend/src/components/SamplePreview.tsx',
      startLine: 14,
      endLine: 14,
      evidence: 'previewEl.innerHTML = renderedMarkdown;',
      explanation:
        'Sample finding: Potential cross-site scripting (XSS) sink via unescaped HTML injection; heuristic finding requiring review.',
      remediation:
        'Render text with React JSX escaping or sanitize HTML with DOMPurify before inserting into the DOM.',
    },
  ],
}

export const SAMPLE_SECURITY_DASHBOARD: SecurityDashboardResult = {
  scoringVersion: 'sec-v1.0.0',
  commitSha: 'sample',
  scannedAt: '2026-12-05T12:00:00Z',
  scoreStatus: 'PARTIAL',
  provisional: true,
  dependencyRiskScore: 34,
  riskLevel: 'Moderate',
  summary:
    'Sample Provisional Dependency Risk Score: 34/100 (Moderate) with 83% dependency coverage — incomplete scan cannot be treated as clean. Source code security coverage: 100%.',
  vulnerableDependencyPercent: 40.0,
  dependencyScanCoveragePercent: 83,
  sourceScanCoveragePercent: 100,
  dependencyScanStatus: 'PARTIAL',
  sourceScanStatus: 'MEASURED',
  dependencySeverityCounts: {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 1,
    LOW: 0,
    UNKNOWN: 0,
  },
  sourceSeverityCounts: {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 1,
    LOW: 0,
    UNKNOWN: 0,
  },
  combinedSeverityCounts: {
    CRITICAL: 0,
    HIGH: 2,
    MEDIUM: 2,
    LOW: 0,
    UNKNOWN: 0,
  },
  priorityFindings: [
    {
      id: 'GHSA-jf85-cpcp-j695',
      sourceType: 'ADVISORY',
      title: 'Sample finding: Command Injection in lodash template utility',
      severity: 'HIGH',
      confidence: 'CONFIRMED',
      target: 'lodash@4.17.20',
      evidencePaths: ['frontend/package-lock.json'],
      evidenceSummary: 'Aliases: CVE-2021-23337 · Fixed in: 4.17.21',
    },
    {
      id: 'SEC-SQLI-001',
      sourceType: 'HEURISTIC',
      title: 'SQL Injection',
      severity: 'HIGH',
      confidence: 'MEDIUM',
      target: 'backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java:L28',
      evidencePaths: [
        'backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java',
      ],
      evidenceSummary: 'return "SELECT * FROM issues WHERE project_id = " + projectId;',
    },
    {
      id: 'GHSA-93q8-gq69-wqmw',
      sourceType: 'ADVISORY',
      title: 'Sample finding: StackOverflowError in path-to-regexp',
      severity: 'MEDIUM',
      confidence: 'CONFIRMED',
      target: 'path-to-regexp@0.1.7',
      evidencePaths: ['frontend/package-lock.json'],
      evidenceSummary: 'Aliases: CVE-2024-45296 · Fixed in: 0.1.10, 8.0.0',
    },
    {
      id: 'SEC-XSS-001',
      sourceType: 'HEURISTIC',
      title: 'Unsafe HTML Rendering',
      severity: 'MEDIUM',
      confidence: 'MEDIUM',
      target: 'frontend/src/components/SamplePreview.tsx:L14',
      evidencePaths: ['frontend/src/components/SamplePreview.tsx'],
      evidenceSummary: 'previewEl.innerHTML = renderedMarkdown;',
    },
  ],
}

export const SAMPLE_FILE_SECURITY_REPORT: FileSecurityReportResult = {
  status: 'PARTIAL',
  note: 'Sample report: grouped 4 unique findings across 3 affected files. Dependency scan is partial.',
  commitSha: 'sample',
  totalAffectedFiles: 3,
  totalFindings: 4,
  files: [
    {
      filePath: 'frontend/package-lock.json',
      findingCount: 2,
      highestSeverity: 'HIGH',
      categories: ['Dependency Vulnerability'],
      githubUrl: 'https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/frontend/package-lock.json',
      dependencyFindingsCount: 2,
      sourceFindingsCount: 0,
      findings: [
        {
          findingType: 'DEPENDENCY',
          id: 'GHSA-jf85-cpcp-j695',
          category: 'Dependency Vulnerability',
          severity: 'HIGH',
          confidence: 'CONFIRMED',
          startLine: null,
          endLine: null,
          githubLineUrl: 'https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/frontend/package-lock.json',
          packageName: 'lodash',
          affectedVersion: '4.17.20',
          fixedVersions: ['4.17.21'],
          aliases: ['CVE-2021-23337'],
          references: ['https://github.com/advisories/GHSA-jf85-cpcp-j695'],
          description: 'Sample advisory: Versions prior to 4.17.21 are vulnerable to Command Injection via template.',
          sanitizedEvidence: 'lodash@4.17.20 (CVE-2021-23337)',
          remediation: 'Upgrade lodash to fixed version(s): 4.17.21.',
        },
        {
          findingType: 'DEPENDENCY',
          id: 'GHSA-93q8-gq69-wqmw',
          category: 'Dependency Vulnerability',
          severity: 'MEDIUM',
          confidence: 'CONFIRMED',
          startLine: null,
          endLine: null,
          githubLineUrl: 'https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/frontend/package-lock.json',
          packageName: 'path-to-regexp',
          affectedVersion: '0.1.7',
          fixedVersions: ['0.1.10', '8.0.0'],
          aliases: ['CVE-2024-45296'],
          references: ['https://github.com/advisories/GHSA-93q8-gq69-wqmw'],
          description: 'Sample advisory: Excessive backtracking on generated route patterns.',
          sanitizedEvidence: 'path-to-regexp@0.1.7 (CVE-2024-45296)',
          remediation: 'Upgrade path-to-regexp to fixed version(s): 0.1.10, 8.0.0.',
        },
      ],
    },
    {
      filePath: 'backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java',
      findingCount: 1,
      highestSeverity: 'HIGH',
      categories: ['SQL Injection'],
      githubUrl:
        'https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java',
      dependencyFindingsCount: 0,
      sourceFindingsCount: 1,
      findings: [
        {
          findingType: 'SOURCE_CODE',
          id: 'SEC-SQLI-001',
          category: 'SQL Injection',
          severity: 'HIGH',
          confidence: 'MEDIUM',
          startLine: 28,
          endLine: 28,
          githubLineUrl:
            'https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java#L28',
          packageName: null,
          affectedVersion: null,
          fixedVersions: [],
          aliases: [],
          references: [],
          description: 'Sample finding: Potential SQL injection via dynamic string concatenation in a SQL query.',
          sanitizedEvidence: 'return "SELECT * FROM issues WHERE project_id = " + projectId;',
          remediation: 'Use parameterized queries / prepared statements instead of string concatenation.',
        },
      ],
    },
    {
      filePath: 'frontend/src/components/SamplePreview.tsx',
      findingCount: 1,
      highestSeverity: 'MEDIUM',
      categories: ['Unsafe HTML Rendering'],
      githubUrl:
        'https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/frontend/src/components/SamplePreview.tsx',
      dependencyFindingsCount: 0,
      sourceFindingsCount: 1,
      findings: [
        {
          findingType: 'SOURCE_CODE',
          id: 'SEC-XSS-001',
          category: 'Unsafe HTML Rendering',
          severity: 'MEDIUM',
          confidence: 'MEDIUM',
          startLine: 14,
          endLine: 14,
          githubLineUrl:
            'https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/frontend/src/components/SamplePreview.tsx#L14',
          packageName: null,
          affectedVersion: null,
          fixedVersions: [],
          aliases: [],
          references: [],
          description: 'Sample finding: Potential cross-site scripting (XSS) sink via unescaped HTML injection.',
          sanitizedEvidence: 'previewEl.innerHTML = renderedMarkdown;',
          remediation: 'Render text with React JSX escaping or sanitize HTML with DOMPurify.',
        },
      ],
    },
  ],
}

export const SAMPLE_SECURITY_EXPLANATIONS: Record<string, ExplainSecurityFindingResponse> = {
  'GHSA-jf85-cpcp-j695': {
    findingId: 'GHSA-jf85-cpcp-j695',
    findingType: 'DEPENDENCY',
    category: 'Dependency Vulnerability',
    severity: 'HIGH',
    confidence: 'CONFIRMED',
    filePath: 'frontend/package-lock.json',
    startLine: null,
    endLine: null,
    packageName: 'lodash',
    affectedVersion: '4.17.20',
    verifiedFixedVersions: ['4.17.21'],
    advisoryAliases: ['CVE-2021-23337'],
    advisoryReferences: ['https://github.com/advisories/GHSA-jf85-cpcp-j695'],
    sanitizedEvidence: 'lodash@4.17.20 (CVE-2021-23337)',
    simpleExplanation:
      'Sample explanation: lodash 4.17.20 has a command injection vulnerability in its template() helper when untrusted options are evaluated.',
    securityImpact:
      'If attacker-controlled input reaches lodash.template() options, arbitrary JavaScript or OS commands could be executed.',
    detectionReason:
      'Detected resolved package lodash@4.17.20 in frontend/package-lock.json matching OSV advisory GHSA-jf85-cpcp-j695.',
    remediationSteps: [
      'Update lodash to verified fixed version 4.17.21 or newer.',
      'Regenerate frontend/package-lock.json and verify no transitive older copy remains.',
    ],
    suggestedCorrection: 'npm install lodash@4.17.21',
    verificationChecklist: [
      'Confirm frontend/package-lock.json resolves lodash to 4.17.21.',
      'Run npm test and npm run build to ensure no regressions.',
    ],
    limitationsAndQuestions: [
      'Sample prewritten explanation for offline demo mode.',
      'Static lockfile analysis does not confirm whether lodash.template() is called at runtime.',
    ],
    aiGenerated: false,
    cached: false,
  },
  'GHSA-93q8-gq69-wqmw': {
    findingId: 'GHSA-93q8-gq69-wqmw',
    findingType: 'DEPENDENCY',
    category: 'Dependency Vulnerability',
    severity: 'MEDIUM',
    confidence: 'CONFIRMED',
    filePath: 'frontend/package-lock.json',
    startLine: null,
    endLine: null,
    packageName: 'path-to-regexp',
    affectedVersion: '0.1.7',
    verifiedFixedVersions: ['0.1.10', '8.0.0'],
    advisoryAliases: ['CVE-2024-45296'],
    advisoryReferences: ['https://github.com/advisories/GHSA-93q8-gq69-wqmw'],
    sanitizedEvidence: 'path-to-regexp@0.1.7 (CVE-2024-45296)',
    simpleExplanation:
      'Sample explanation: path-to-regexp 0.1.7 can generate inefficient regular expressions that cause excessive backtracking.',
    securityImpact:
      'Crafted URLs may cause high CPU usage or Denial of Service (ReDoS) in routing middleware.',
    detectionReason:
      'Detected resolved package path-to-regexp@0.1.7 in frontend/package-lock.json matching OSV advisory GHSA-93q8-gq69-wqmw.',
    remediationSteps: [
      'Upgrade path-to-regexp to verified fixed version 0.1.10 (or 8.0.0 if compatible).',
    ],
    suggestedCorrection: 'npm install path-to-regexp@0.1.10',
    verificationChecklist: [
      'Verify updated version in frontend/package-lock.json.',
      'Run route matching tests.',
    ],
    limitationsAndQuestions: ['Sample prewritten explanation for offline demo mode.'],
    aiGenerated: false,
    cached: false,
  },
  'SEC-SQLI-001': {
    findingId: 'SEC-SQLI-001',
    findingType: 'SOURCE_CODE',
    category: 'SQL Injection',
    severity: 'HIGH',
    confidence: 'MEDIUM',
    filePath: 'backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java',
    startLine: 28,
    endLine: 28,
    packageName: null,
    affectedVersion: null,
    verifiedFixedVersions: [],
    advisoryAliases: [],
    advisoryReferences: [],
    sanitizedEvidence: 'return "SELECT * FROM issues WHERE project_id = " + projectId;',
    simpleExplanation:
      'Sample explanation: A SQL query string is built using "+" string concatenation with a variable.',
    securityImpact:
      'If projectId comes from untrusted user input, attackers could alter the SQL query to read or modify unauthorized records.',
    detectionReason:
      'Static rule SEC-SQLI-001 matched a SQL SELECT statement concatenated with "+" at line 28.',
    remediationSteps: [
      'Replace string concatenation with parameterized SQL using JdbcTemplate bind parameters.',
      'Validate projectId format at the controller/service boundary.',
    ],
    suggestedCorrection:
      'return jdbcTemplate.queryForList("SELECT * FROM issues WHERE project_id = ?", projectId);',
    verificationChecklist: [
      'Confirm all dynamic values are passed as bind parameters.',
      'Add a unit or integration test with special SQL characters in projectId.',
    ],
    limitationsAndQuestions: [
      'Sample prewritten explanation for offline demo mode.',
      'Heuristic pattern match; verify whether projectId is already sanitized upstream.',
    ],
    aiGenerated: false,
    cached: false,
  },
  'SEC-XSS-001': {
    findingId: 'SEC-XSS-001',
    findingType: 'SOURCE_CODE',
    category: 'Unsafe HTML Rendering',
    severity: 'MEDIUM',
    confidence: 'MEDIUM',
    filePath: 'frontend/src/components/SamplePreview.tsx',
    startLine: 14,
    endLine: 14,
    packageName: null,
    affectedVersion: null,
    verifiedFixedVersions: [],
    advisoryAliases: [],
    advisoryReferences: [],
    sanitizedEvidence: 'previewEl.innerHTML = renderedMarkdown;',
    simpleExplanation:
      'Sample explanation: Raw HTML is assigned directly to innerHTML, bypassing React automatic escaping.',
    securityImpact:
      'If renderedMarkdown contains unsanitized script or event-handler attributes, it can execute arbitrary JavaScript in the user browser (XSS).',
    detectionReason:
      'Static rule SEC-XSS-001 matched ".innerHTML =" at line 14.',
    remediationSteps: [
      'Render content using React JSX text nodes instead of innerHTML.',
      'If HTML rendering is required, sanitize with DOMPurify first.',
    ],
    suggestedCorrection: 'return <div className="preview">{renderedMarkdown}</div>;',
    verificationChecklist: [
      'Test rendering a string containing <script>alert(1)</script> and confirm it displays as plain text.',
    ],
    limitationsAndQuestions: ['Sample prewritten explanation for offline demo mode.'],
    aiGenerated: false,
    cached: false,
  },
}

export const SAMPLE_SECURITY_TICKETS: Record<string, SecurityFixTicketResponse> = {
  'GHSA-jf85-cpcp-j695': {
    repository: 'Sinthuha-n/ai-bug-assistant',
    commitSha: 'sample',
    findingId: 'GHSA-jf85-cpcp-j695',
    findingType: 'DEPENDENCY',
    category: 'Dependency Vulnerability',
    originalSeverity: 'HIGH',
    confidence: 'CONFIRMED',
    packageName: 'lodash',
    affectedVersion: '4.17.20',
    verifiedFixedVersions: ['4.17.21'],
    advisoryReferences: ['https://github.com/advisories/GHSA-jf85-cpcp-j695'],
    filePath: 'frontend/package-lock.json',
    startLine: null,
    endLine: null,
    sanitizedEvidence: 'lodash@4.17.20 (CVE-2021-23337)',
    title: '[Security] Upgrade lodash from 4.17.20 to 4.17.21 (GHSA-jf85-cpcp-j695)',
    problemDescription:
      'Sample security ticket: lodash@4.17.20 in frontend/package-lock.json is affected by GHSA-jf85-cpcp-j695 (CVE-2021-23337) command injection in template().',
    securityImpact:
      'Untrusted options passed to lodash.template() can lead to arbitrary code execution.',
    affectedLocationsSummary: 'frontend/package-lock.json',
    recommendedRemediation: 'Upgrade lodash to verified fixed version 4.17.21 and refresh lockfile.',
    acceptanceCriteria: [
      'frontend/package-lock.json resolves lodash to >= 4.17.21.',
      'All frontend unit tests and production builds pass.',
    ],
    verificationChecklist: [
      'Re-run Repository Analyzer dependency & OSV scan to confirm GHSA-jf85-cpcp-j695 is resolved.',
      'Run npm test && npm run build in frontend/.',
    ],
    limitationsAndNotes: ['Sample prewritten security fix ticket for offline demo mode.'],
    aiGenerated: false,
  },
  'SEC-SQLI-001': {
    repository: 'Sinthuha-n/ai-bug-assistant',
    commitSha: 'sample',
    findingId: 'SEC-SQLI-001',
    findingType: 'SOURCE_CODE',
    category: 'SQL Injection',
    originalSeverity: 'HIGH',
    confidence: 'MEDIUM',
    packageName: null,
    affectedVersion: null,
    verifiedFixedVersions: [],
    advisoryReferences: [],
    filePath: 'backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java',
    startLine: 28,
    endLine: 28,
    sanitizedEvidence: 'return "SELECT * FROM issues WHERE project_id = " + projectId;',
    title: '[Security] Parameterize SQL query in SampleLegacyDao.java (SEC-SQLI-001)',
    problemDescription:
      'Sample security ticket: Potential SQL injection via string concatenation detected at line 28 of SampleLegacyDao.java.',
    securityImpact:
      'If projectId is derived from user input without strict validation, attackers could manipulate the SQL query.',
    affectedLocationsSummary:
      'backend/src/main/java/com/planora/bugassistant/repository/SampleLegacyDao.java (L28)',
    recommendedRemediation:
      'Replace "+" string concatenation with parameterized JdbcTemplate bind parameters.',
    acceptanceCriteria: [
      'All dynamic query arguments are bound via ? placeholders.',
      'Unit/integration tests verify special characters in projectId are safely escaped.',
    ],
    verificationChecklist: [
      'Inspect SampleLegacyDao.java line 28 and run ./mvnw verify.',
      'Re-run Source Code Security Scan to confirm SEC-SQLI-001 is cleared.',
    ],
    limitationsAndNotes: [
      'Sample prewritten security fix ticket for offline demo mode.',
      'Heuristic static analysis finding: verify reachability in context.',
    ],
    aiGenerated: false,
  },
}
