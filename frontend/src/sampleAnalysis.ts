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
