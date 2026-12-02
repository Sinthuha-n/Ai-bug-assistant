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

export interface RepositoryInspectResponse {
  repository: string;
  defaultBranch: string;
  commitSha: string;
  shortSha: string;
  totalFilesReturned: number;
  truncated: boolean;
  truncationNotice: string | null;
  files: RepositoryFileEntry[];
}
