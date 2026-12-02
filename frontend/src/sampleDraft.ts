import type { DraftBugReportResponse } from './types'

export const SAMPLE_REPORT_TEXT =
  'On the Kanban board, I moved a task from To Do to In Progress and refreshed the browser tab. After refreshing, the task jumped back to To Do instead of staying in In Progress.'

export const SAMPLE_DRAFT: DraftBugReportResponse = {
  title: 'Task returns to To Do after refreshing the Kanban board',
  actualBehaviour:
    'After moving a task from To Do to In Progress, refreshing the browser tab shows the task back in To Do.',
  expectedBehaviour:
    'The task should remain in In Progress after refreshing the browser tab.',
  missingQuestions: [
    'Which browser were you using?',
    'Does this happen every time or only for specific tasks?',
  ],
}
