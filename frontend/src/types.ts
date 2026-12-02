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
