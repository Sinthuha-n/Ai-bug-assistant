import type { DraftBugReportResponse } from './types'

export function formatDraftAsMarkdown(draft: DraftBugReportResponse): string {
  const sections: string[] = []

  const title = draft.title.trim()
  if (title) {
    sections.push(`# ${title}`)
  }

  const actualBehaviour = draft.actualBehaviour.trim()
  if (actualBehaviour) {
    sections.push(`## Actual behaviour\n\n${actualBehaviour}`)
  }

  const expectedBehaviour = draft.expectedBehaviour.trim()
  if (expectedBehaviour) {
    sections.push(`## Expected behaviour\n\n${expectedBehaviour}`)
  }

  const questions = draft.missingQuestions
    .map((question) => question.trim())
    .filter((question) => question.length > 0)

  if (questions.length > 0) {
    const bulletList = questions.map((question) => `- ${question}`).join('\n')
    sections.push(`## Open questions\n\n${bulletList}`)
  }

  return sections.length > 0 ? `${sections.join('\n\n')}\n` : ''
}
