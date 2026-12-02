import { describe, expect, it } from 'vitest'
import { formatDraftAsMarkdown, formatDraftBodyAsMarkdown } from './markdown'

describe('formatDraftAsMarkdown', () => {
  it('formats all non-empty sections including open questions', () => {
    const markdown = formatDraftAsMarkdown({
      title: 'Task returns to To Do after refresh',
      actualBehaviour: 'Moving a task to In Progress reverts to To Do after refreshing.',
      expectedBehaviour: 'The task should stay in In Progress.',
      missingQuestions: ['Which browser were you using?', 'Does this happen every time?'],
    })

    expect(markdown).toBe(
      [
        '# Task returns to To Do after refresh',
        '## Actual behaviour\n\nMoving a task to In Progress reverts to To Do after refreshing.',
        '## Expected behaviour\n\nThe task should stay in In Progress.',
        '## Open questions\n\n- Which browser were you using?\n- Does this happen every time?',
      ].join('\n\n') + '\n',
    )
  })

  it('omits empty sections and blank questions', () => {
    const markdown = formatDraftAsMarkdown({
      title: 'Board fails to load',
      actualBehaviour: 'The board does not load.',
      expectedBehaviour: '   ',
      missingQuestions: ['', '   '],
    })

    expect(markdown).toBe(
      '# Board fails to load\n\n## Actual behaviour\n\nThe board does not load.\n',
    )
    expect(markdown).not.toContain('Expected behaviour')
    expect(markdown).not.toContain('Open questions')
  })

  it('formats body without repeating the title', () => {
    const body = formatDraftBodyAsMarkdown({
      title: 'Board fails to load',
      actualBehaviour: 'The board does not load.',
      expectedBehaviour: 'The board should render tasks.',
      missingQuestions: ['Which browser?'],
    })

    expect(body).not.toContain('# Board fails to load')
    expect(body).toContain('## Actual behaviour')
    expect(body).toContain('## Expected behaviour')
    expect(body).toContain('## Open questions')
  })
})
