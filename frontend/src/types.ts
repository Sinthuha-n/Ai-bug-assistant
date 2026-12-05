export interface DraftBugReportResponse {
  title: string;
  actualBehaviour: string;
  expectedBehaviour: string;
  missingQuestions: string[];
}

export interface QuestionAnswer {
  question: string;
  answer: string;
}

export interface SimilarIssueMatch {
  projectId: string;
  issueId: string;
  title: string;
  url: string | null;
  score: number;
}

export interface SimilarIssuesResponse {
  searchMode: string;
  matches: SimilarIssueMatch[];
}

export interface PublishGitHubIssueResponse {
  issueNumber: number;
  url: string;
  repository: string;
}

export interface RepositoryFileEntry {
  path: string;
  size: number | null;
}

export type MetricStatus = 'MEASURED' | 'PARTIAL' | 'NOT_MEASURED';

export interface RepositoryMetric {
  id: string;
  label: string;
  value: number | null;
  status: MetricStatus;
  unit: string;
  note: string;
  evidencePaths: string[];
}

export interface ComplexityCategoryScore {
  id: string;
  name: string;
  weight: number;
  score: number | null;
  status: string;
  inputs: Record<string, string | number>;
  explanation: string;
  evidencePaths: string[];
}

export interface TestObservation {
  testFileCount: number | null;
  status: string;
  note: string;
  evidencePaths: string[];
}

export interface ComplexityScoreResult {
  scoringVersion: string;
  commitSha: string;
  overallScore: number | null;
  difficultyBand: string | null;
  status: string;
  provisional: boolean;
  measuredWeightCoverage: number;
  summary: string;
  categories: ComplexityCategoryScore[];
  testObservation: TestObservation;
}

export interface CodeLocation {
  filePath: string;
  startLine: number;
  endLine: number;
}

export interface FunctionComplexityEntry {
  name: string;
  language: string;
  complexity: number;
  filePath: string;
  startLine: number;
  endLine: number;
}

export interface RepeatedCodeBlock {
  tokenCount: number;
  firstLocation: CodeLocation;
  secondLocation: CodeLocation;
}

export interface DetectedPattern {
  id: string;
  name: string;
  detected: boolean;
  locations: CodeLocation[];
}

export interface ParseFailureEntry {
  filePath: string;
  reason: string;
}

export interface CodeAnalysisResult {
  status: string;
  note: string;
  analyzedFiles: number;
  topFunctions: FunctionComplexityEntry[];
  repeatedBlocks: RepeatedCodeBlock[];
  patterns: DetectedPattern[];
  parseFailures: ParseFailureEntry[];
}

export interface DependencyEvidence {
  sourceFile: string;
  declaredVersion: string | null;
  resolvedVersion: string | null;
  relation: string;
  scope: string;
}

export interface DependencyEntry {
  name: string;
  ecosystem: string;
  declaredVersion: string | null;
  resolvedVersion: string | null;
  versionResolved: boolean;
  relation: string;
  scope: string;
  evidence: DependencyEvidence[];
}

export interface DependencyAnalysisResult {
  status: string;
  note: string;
  totalDependencies: number;
  directCount: number;
  transitiveCount: number;
  runtimeCount: number;
  devCount: number;
  unresolvedVersionCount: number;
  ecosystemCounts: Record<string, number>;
  manifestFiles: string[];
  unsupportedFormats: string[];
  parseFailures: ParseFailureEntry[];
  dependencies: DependencyEntry[];
}

export interface AffectedPackageEvidence {
  name: string;
  ecosystem: string;
  version: string;
  sourceFiles: string[];
}

export interface VulnerabilityFinding {
  advisoryId: string;
  aliases: string[];
  severity: string;
  cvssScore: number | null;
  summary: string;
  details: string;
  fixedVersions: string[];
  references: string[];
  affectedPackages: AffectedPackageEvidence[];
}

export interface VulnerabilityAnalysisResult {
  status: string;
  note: string;
  scannedAt: string;
  commitSha: string;
  totalDependencies: number;
  scannedPackagesCount: number;
  cleanPackagesCount: number;
  vulnerablePackagesCount: number;
  notScannedCount: number;
  scanCoveragePercent: number;
  totalFindings: number;
  severityCounts: Record<string, number>;
  notScannedPackages: string[];
  findings: VulnerabilityFinding[];
}

export interface SecurityFinding {
  ruleId: string;
  category: string;
  severity: string;
  confidence: string;
  filePath: string;
  startLine: number;
  endLine: number;
  evidence: string;
  explanation: string;
  remediation: string;
}

export interface SecurityScanResult {
  status: string;
  note: string;
  commitSha: string;
  scannedFiles: number;
  totalEligibleFiles: number;
  totalFindings: number;
  severityCounts: Record<string, number>;
  unsupportedFiles: string[];
  skippedOrFailedFiles: ParseFailureEntry[];
  findings: SecurityFinding[];
}

export interface PrioritySecurityFinding {
  id: string;
  sourceType: string;
  title: string;
  severity: string;
  confidence: string;
  target: string;
  evidencePaths: string[];
  evidenceSummary: string;
}

export interface SecurityDashboardResult {
  scoringVersion: string;
  commitSha: string;
  scannedAt: string;
  scoreStatus: string;
  provisional: boolean;
  dependencyRiskScore: number | null;
  riskLevel: string;
  summary: string;
  vulnerableDependencyPercent: number | null;
  dependencyScanCoveragePercent: number;
  sourceScanCoveragePercent: number;
  dependencyScanStatus: string;
  sourceScanStatus: string;
  dependencySeverityCounts: Record<string, number>;
  sourceSeverityCounts: Record<string, number>;
  combinedSeverityCounts: Record<string, number>;
  priorityFindings: PrioritySecurityFinding[];
}

export interface FileFindingEntry {
  findingType: string;
  id: string;
  category: string;
  severity: string;
  confidence: string;
  startLine: number | null;
  endLine: number | null;
  githubLineUrl: string | null;
  packageName: string | null;
  affectedVersion: string | null;
  fixedVersions: string[];
  aliases: string[];
  references: string[];
  description: string;
  sanitizedEvidence: string;
  remediation: string;
}

export interface FileSecurityEntry {
  filePath: string;
  findingCount: number;
  highestSeverity: string;
  categories: string[];
  githubUrl: string | null;
  dependencyFindingsCount: number;
  sourceFindingsCount: number;
  findings: FileFindingEntry[];
}

export interface FileSecurityReportResult {
  status: string;
  note: string;
  commitSha: string;
  totalAffectedFiles: number;
  totalFindings: number;
  files: FileSecurityEntry[];
}

export interface ExplainSecurityFindingRequest {
  repository: string;
  commitSha: string;
  findingType: 'DEPENDENCY' | 'SOURCE_CODE';
  findingId: string;
  filePath?: string | null;
  startLine?: number | null;
  packageName?: string | null;
}

export interface ExplainSecurityFindingResponse {
  findingId: string;
  findingType: string;
  category: string;
  severity: string;
  confidence: string;
  filePath: string | null;
  startLine: number | null;
  endLine: number | null;
  packageName: string | null;
  affectedVersion: string | null;
  verifiedFixedVersions: string[];
  advisoryAliases: string[];
  advisoryReferences: string[];
  sanitizedEvidence: string;
  simpleExplanation: string;
  securityImpact: string;
  detectionReason: string;
  remediationSteps: string[];
  suggestedCorrection: string;
  verificationChecklist: string[];
  limitationsAndQuestions: string[];
  aiGenerated: boolean;
  cached: boolean;
}

export interface SecurityFixTicketResponse {
  repository: string;
  commitSha: string;
  findingId: string;
  findingType: string;
  category: string;
  originalSeverity: string;
  confidence: string;
  packageName: string | null;
  affectedVersion: string | null;
  verifiedFixedVersions: string[];
  advisoryReferences: string[];
  filePath: string | null;
  startLine: number | null;
  endLine: number | null;
  sanitizedEvidence: string;
  title: string;
  problemDescription: string;
  securityImpact: string;
  affectedLocationsSummary: string;
  recommendedRemediation: string;
  acceptanceCriteria: string[];
  verificationChecklist: string[];
  limitationsAndNotes: string[];
  aiGenerated: boolean;
}

export interface SecurityComparisonFinding {
  id: string;
  findingType: string;
  category: string;
  severity: string;
  confidence: string;
  status: string;
  attribution: string;
  title: string;
  packageName: string | null;
  previousVersion: string | null;
  currentVersion: string | null;
  fixedVersions: string[];
  advisoryAliases: string[];
  advisoryReferences: string[];
  baselineFiles: string[];
  targetFiles: string[];
  baselineLine: number | null;
  targetLine: number | null;
  sanitizedEvidence: string;
}

export interface SecurityRiskTrendPoint {
  repository: string;
  commitSha: string;
  shortSha: string;
  scannedAt: string;
  dependencyRiskScore: number | null;
  riskLevel: string;
  vulnerableDependencyPercent: number | null;
  provisional: boolean;
  totalFindings: number;
}

export interface SecurityCompareResponse {
  sameRepository: boolean;
  comparisonMode: string;
  baselineRepository: string;
  baselineCommitSha: string;
  baselineScannedAt: string | null;
  targetRepository: string;
  targetCommitSha: string;
  targetScannedAt: string | null;
  scoresComparable: boolean;
  scoreComparisonNote: string;
  baselineRiskScore: number | null;
  targetRiskScore: number | null;
  riskScoreDelta: number | null;
  baselineVulnerablePercent: number | null;
  targetVulnerablePercent: number | null;
  vulnerablePercentDelta: number | null;
  baselineDependencyCoverage: number;
  targetDependencyCoverage: number;
  baselineSourceCoverage: number;
  targetSourceCoverage: number;
  baselineSeverityCounts: Record<string, number>;
  targetSeverityCounts: Record<string, number>;
  severityDeltas: Record<string, number>;
  findingStatusCounts: Record<string, number>;
  findings: SecurityComparisonFinding[];
  trend: SecurityRiskTrendPoint[];
}

export interface RepositoryInspectResponse {
  repository: string;
  defaultBranch: string;
  commitSha: string;
  shortSha: string;
  totalFilesReturned: number;
  truncated: boolean;
  truncationNotice: string | null;
  files: RepositoryFileEntry[];
  metrics?: RepositoryMetric[];
  complexity?: ComplexityScoreResult | null;
  codeAnalysis?: CodeAnalysisResult | null;
  dependencies?: DependencyAnalysisResult | null;
  vulnerabilities?: VulnerabilityAnalysisResult | null;
  securityScan?: SecurityScanResult | null;
  securityDashboard?: SecurityDashboardResult | null;
  fileSecurityReport?: FileSecurityReportResult | null;
}
