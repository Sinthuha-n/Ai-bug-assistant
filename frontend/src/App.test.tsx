// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import App from './App'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

const sampleResponse = {
  title: 'Original title',
  actualBehaviour: 'Original actual behaviour',
  expectedBehaviour: 'Original expected behaviour',
  missingQuestions: ['Which browser were you using?'],
}

async function generateDraftInUi() {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    new Response(JSON.stringify(sampleResponse), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  )

  render(<App initialRoute="/bug-assistant" />)

  const reportInput = screen.getByLabelText('Rough Bug Report')
  fireEvent.change(reportInput, { target: { value: 'Board broke on refresh' } })
  fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }))

  return await screen.findByLabelText('Title')
}

describe('App Markdown export', () => {
  it('uses the edited title for both Copy Markdown and Download .md', async () => {
    const titleInput = (await generateDraftInUi()) as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: 'Edited Bug Title' } })

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    })
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('# Edited Bug Title')

    let capturedBlob: Blob | null = null
    const createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob
      return 'blob:mock-url'
    })
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    })

    let downloadedFilename = ''
    const originalCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const element = originalCreateElement(tagName)
      if (tagName.toLowerCase() === 'a') {
        const anchor = element as HTMLAnchorElement
        vi.spyOn(anchor, 'click').mockImplementation(() => {
          downloadedFilename = anchor.download
        })
      }
      return element
    })

    fireEvent.click(screen.getByRole('button', { name: 'Download .md' }))

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
    expect(downloadedFilename).toBe('bug-report.md')
    expect(capturedBlob).not.toBeNull()
    const downloadedText = await capturedBlob!.text()
    expect(downloadedText).toContain('# Edited Bug Title')
    expect(downloadedText).toContain('## Actual behaviour')
    expect(downloadedText).toContain('## Open questions')
  })

  it('shows a clear error when clipboard write fails and keeps Download .md available', async () => {
    await generateDraftInUi()

    const writeText = vi.fn().mockRejectedValue(new Error('Permission denied'))
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Could not copy to clipboard')
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull()
    expect((screen.getByRole('button', { name: 'Download .md' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('loads Sample draft without calling API and exports edited sample draft', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(<App initialRoute="/bug-assistant" />)

    fireEvent.click(screen.getByRole('button', { name: 'Try sample' }))

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.getByText('Sample draft')).toBeTruthy()
    expect(screen.queryByText('AI-generated draft')).toBeNull()

    const titleInput = screen.getByLabelText('Title') as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: 'Edited Sample Title' } })

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    })
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('# Edited Sample Title')
  })

  it('labels live API drafts as AI-generated draft', async () => {
    await generateDraftInUi()
    expect(screen.getByText('AI-generated draft')).toBeTruthy()
    expect(screen.queryByText('Sample draft')).toBeNull()
  })

  it('hides Generate Draft in demo mode, shows local backend note, and exports edited sample', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(<App isDemoMode={true} initialRoute="/bug-assistant" />)

    expect(screen.queryByRole('button', { name: 'Generate Draft' })).toBeNull()
    expect(
      screen.getByText(/live AI generation is available when running the backend locally/i),
    ).toBeTruthy()

    const trySampleButton = screen.getByRole('button', { name: 'Try sample' })
    expect(trySampleButton.className).toContain('button-primary')

    fireEvent.click(trySampleButton)

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.getByText('Sample draft')).toBeTruthy()

    const titleInput = screen.getByLabelText('Title') as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: 'Demo Edited Title' } })

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    })
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('# Demo Edited Title')
    expect((screen.getByRole('button', { name: 'Download .md' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('refines a live draft with a partial answer, previews it, applies it, and exports refined Markdown', async () => {
    const initialDraft = {
      title: 'Board fails on refresh',
      actualBehaviour: 'Task moves back to To Do after refresh.',
      expectedBehaviour: 'Task stays in In Progress.',
      missingQuestions: ['Which browser were you using?', 'Does this happen every time?'],
    }
    const refinedDraft = {
      title: 'Board fails on refresh in Chrome 131',
      actualBehaviour: 'In Chrome 131, task moves back to To Do after refresh.',
      expectedBehaviour: 'Task stays in In Progress.',
      missingQuestions: ['Does this happen every time?'],
    }

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url === '/api/bug-reports/draft') {
          return Promise.resolve(
            new Response(JSON.stringify(initialDraft), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === '/api/projects') {
          return Promise.resolve(
            new Response(JSON.stringify([]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === '/api/bug-reports/refine') {
          return Promise.resolve(
            new Response(JSON.stringify(refinedDraft), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`))
      })

    render(<App initialRoute="/bug-assistant" />)

    fireEvent.change(screen.getByLabelText('Rough Bug Report'), {
      target: { value: 'Board broke on refresh' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }))

    const titleInput = (await screen.findByLabelText('Title')) as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: 'Edited title before refine' } })

    const refineButton = screen.getByRole('button', { name: 'Refine Draft' }) as HTMLButtonElement
    expect(refineButton.disabled).toBe(true)

    const browserAnswer = screen.getByLabelText('Answer for: Which browser were you using?')
    fireEvent.change(browserAnswer, { target: { value: '   ' } })
    expect(refineButton.disabled).toBe(true)

    fireEvent.change(browserAnswer, { target: { value: 'Chrome 131' } })
    expect(refineButton.disabled).toBe(false)

    fireEvent.click(refineButton)

    const preview = await screen.findByLabelText('Refined draft preview')
    expect(preview.textContent).toContain('Board fails on refresh in Chrome 131')
    expect(preview.textContent).toContain('Does this happen every time?')
    // Editable draft is not overwritten until Apply refined draft is clicked.
    expect(titleInput.value).toBe('Edited title before refine')

    const refineCalls = fetchSpy.mock.calls.filter(([url]) => url === '/api/bug-reports/refine')
    expect(refineCalls).toHaveLength(1)
    const [, refineInit] = refineCalls[0]
    const sentPayload = JSON.parse(refineInit!.body as string)
    expect(sentPayload.reportText).toBe('Board broke on refresh')
    expect(sentPayload.currentDraft.title).toBe('Edited title before refine')
    expect(sentPayload.answers).toEqual([
      { question: 'Which browser were you using?', answer: 'Chrome 131' },
    ])

    fireEvent.click(screen.getByRole('button', { name: 'Apply refined draft' }))

    expect(screen.queryByLabelText('Refined draft preview')).toBeNull()
    expect((screen.getByLabelText('Title') as HTMLInputElement).value).toBe(
      'Board fails on refresh in Chrome 131',
    )

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    })
    expect(writeText.mock.calls[0][0]).toContain('# Board fails on refresh in Chrome 131')
    expect(writeText.mock.calls[0][0]).toContain('- Does this happen every time?')
    expect(writeText.mock.calls[0][0]).not.toContain('Which browser were you using?')
  })

  it('preserves edits and answers when refine fails and hides refinement controls for Sample draft', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url === '/api/bug-reports/draft') {
        return Promise.resolve(
          new Response(JSON.stringify(sampleResponse), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      }
      if (url === '/api/projects') {
        return Promise.resolve(
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      }
      if (url === '/api/bug-reports/refine') {
        return Promise.resolve(
          new Response(JSON.stringify({ message: 'The AI service timed out.' }), {
            status: 504,
            headers: { 'Content-Type': 'application/json' },
          }),
        )
      }
      return Promise.reject(new Error(`Unexpected fetch: ${url}`))
    })

    render(<App initialRoute="/bug-assistant" />)

    fireEvent.change(screen.getByLabelText('Rough Bug Report'), {
      target: { value: 'Board broke' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }))

    const titleInput = (await screen.findByLabelText('Title')) as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: 'User manual edit' } })

    const answerInput = screen.getByLabelText(
      'Answer for: Which browser were you using?',
    ) as HTMLInputElement
    fireEvent.change(answerInput, { target: { value: 'Firefox' } })

    fireEvent.click(screen.getByRole('button', { name: 'Refine Draft' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('The AI service timed out.')
    expect(titleInput.value).toBe('User manual edit')
    expect(answerInput.value).toBe('Firefox')

    // Switching to Try sample hides refinement controls.
    fireEvent.click(screen.getByRole('button', { name: 'Try sample' }))
    expect(screen.queryByRole('button', { name: 'Refine Draft' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Find similar issues' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Publish to GitHub' })).toBeNull()
  })

  it('searches potential duplicates for the edited draft and selected project, and shows empty state', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url === '/api/bug-reports/draft') {
          return Promise.resolve(
            new Response(JSON.stringify(sampleResponse), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === '/api/projects') {
          return Promise.resolve(
            new Response(JSON.stringify(['planora-web', 'planora-mobile']), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === '/api/issues/similar') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                searchMode: 'full_text',
                matches: [
                  {
                    projectId: 'planora-web',
                    issueId: 'WEB-101',
                    title: 'Kanban card resets on reload',
                    url: 'https://example.com/issues/WEB-101',
                    score: 0.82,
                  },
                ],
              }),
              {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              },
            ),
          )
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`))
      })

    render(<App initialRoute="/bug-assistant" />)

    fireEvent.change(screen.getByLabelText('Rough Bug Report'), {
      target: { value: 'Board broke' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }))

    const titleInput = (await screen.findByLabelText('Title')) as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: 'Edited Kanban reload bug' } })

    await screen.findByRole('option', { name: 'planora-mobile' })
    const projectSelect = screen.getByLabelText('Project') as HTMLSelectElement
    expect(projectSelect.options.length).toBe(2)

    fireEvent.click(screen.getByRole('button', { name: 'Find similar issues' }))

    expect(await screen.findByText('Potential duplicates')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'Kanban card resets on reload' }) as HTMLAnchorElement
    expect(link.href).toBe('https://example.com/issues/WEB-101')

    const similarCall = fetchSpy.mock.calls.find(([url]) => url === '/api/issues/similar')
    expect(similarCall).toBeTruthy()
    const body = JSON.parse(similarCall![1]!.body as string)
    expect(body).toEqual({
      projectId: 'planora-web',
      title: 'Edited Kanban reload bug',
      actualBehaviour: 'Original actual behaviour',
      expectedBehaviour: 'Original expected behaviour',
    })

    // Switch to another project with empty matches.
    fetchSpy.mockImplementationOnce(() =>
      Promise.resolve(
        new Response(JSON.stringify({ searchMode: 'full_text', matches: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )

    fireEvent.change(projectSelect, { target: { value: 'planora-mobile' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find similar issues' }))

    expect(await screen.findByText('No similar issues found in this project.')).toBeTruthy()
  })

  it('previews and publishes edited draft to GitHub after explicit confirmation', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url === '/api/bug-reports/draft') {
          return Promise.resolve(
            new Response(JSON.stringify(sampleResponse), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === '/api/projects') {
          return Promise.resolve(
            new Response(JSON.stringify([]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === '/api/github/repositories') {
          return Promise.resolve(
            new Response(JSON.stringify(['acme/bug-test']), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === '/api/github/issues') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                issueNumber: 42,
                url: 'https://github.com/acme/bug-test/issues/42',
                repository: 'acme/bug-test',
              }),
              {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              },
            ),
          )
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`))
      })

    render(<App initialRoute="/bug-assistant" />)

    fireEvent.change(screen.getByLabelText('Rough Bug Report'), {
      target: { value: 'Board broke' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }))

    const titleInput = (await screen.findByLabelText('Title')) as HTMLInputElement
    fireEvent.change(titleInput, { target: { value: 'Edited GitHub Issue Title' } })

    await screen.findByRole('option', { name: 'acme/bug-test' })

    fireEvent.click(screen.getByRole('button', { name: 'Publish to GitHub' }))

    const preview = await screen.findByLabelText('GitHub publish preview')
    expect(preview.textContent).toContain('acme/bug-test')
    expect(preview.textContent).toContain('Edited GitHub Issue Title')
    expect(preview.textContent).toContain('## Actual behaviour')
    expect(preview.textContent).not.toContain('# Edited GitHub Issue Title')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm & Create Issue' }))

    const statusBanner = await screen.findByRole('status')
    expect(statusBanner.textContent).toContain('#42')
    const issueLink = screen.getByRole('link', {
      name: 'https://github.com/acme/bug-test/issues/42',
    }) as HTMLAnchorElement
    expect(issueLink.href).toBe('https://github.com/acme/bug-test/issues/42')

    const publishCall = fetchSpy.mock.calls.find(([url]) => url === '/api/github/issues')
    expect(publishCall).toBeTruthy()
    const payload = JSON.parse(publishCall![1]!.body as string)
    expect(payload.repository).toBe('acme/bug-test')
    expect(payload.title).toBe('Edited GitHub Issue Title')
    expect(payload.body).toContain('## Actual behaviour')
    expect(payload.body).not.toContain('# Edited GitHub Issue Title')
  })

  it('allows signed-out users to use Try sample in hosted mode while disabling live AI generation', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(<App isHostedMode={true} initialAuthSession={null} initialRoute="/bug-assistant" />)

    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy()
    expect(screen.getByText(/Sign in to generate or refine live AI drafts/i)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Rough Bug Report'), {
      target: { value: 'Board broke' },
    })
    expect((screen.getByRole('button', { name: 'Generate Draft' }) as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Try sample' }))
    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.getByText('Sample draft')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Publish to GitHub' })).toBeNull()
  })

  it('sends bearer token for generate and refine in hosted mode and hides GitHub publishing', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url === 'https://api.example.com/api/bug-reports/draft') {
          return Promise.resolve(
            new Response(JSON.stringify(sampleResponse), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          )
        }
        if (url === 'https://api.example.com/api/bug-reports/refine') {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                ...sampleResponse,
                title: 'Refined hosted title',
                missingQuestions: [],
              }),
              {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              },
            ),
          )
        }
        return Promise.reject(new Error(`Unexpected fetch: ${url}`))
      })

    render(
      <App
        initialRoute="/bug-assistant"
        isHostedMode={true}
        apiBaseUrl="https://api.example.com"
        initialAuthSession={{ token: 'jwt-token-123', label: 'dev@example.com' }}
      />,
    )

    expect(screen.getByText('Signed in as dev@example.com')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Rough Bug Report'), {
      target: { value: 'Board broke' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Generate Draft' }))

    await screen.findByLabelText('Title')
    expect(screen.queryByRole('button', { name: 'Publish to GitHub' })).toBeNull()

    fireEvent.change(screen.getByLabelText('Answer for: Which browser were you using?'), {
      target: { value: 'Chrome' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Refine Draft' }))

    const preview = await screen.findByLabelText('Refined draft preview')
    expect(preview.textContent).toContain('Refined hosted title')

    const draftCall = fetchSpy.mock.calls.find(
      ([url]) => url === 'https://api.example.com/api/bug-reports/draft',
    )
    const refineCall = fetchSpy.mock.calls.find(
      ([url]) => url === 'https://api.example.com/api/bug-reports/refine',
    )
    expect((draftCall![1]!.headers as Record<string, string>).Authorization).toBe('Bearer jwt-token-123')
    expect((refineCall![1]!.headers as Record<string, string>).Authorization).toBe('Bearer jwt-token-123')
  })
})

describe('Toolkit navigation and Complexity Analyzer', () => {
  it('renders Home at / with disabled Analyze button and navigates Home -> Try sample -> category evidence', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(<App />)

    expect(
      screen.getByRole('heading', { name: 'Understand every repository before you ship.' }),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Analyze a repository' }).getAttribute('href')).toBe('#analyzer-section')
    expect(screen.getByRole('button', { name: 'Try demo' })).toBeTruthy()
    expect(screen.getByLabelText('GitHub repository URL')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Analyze' }) as HTMLButtonElement).disabled).toBe(true)

    const preview = screen.getByLabelText('Sample analysis preview')
    expect(preview.textContent).toContain('Sinthuha-n/ai-bug-assistant')
    expect(preview.textContent).toContain('74')
    expect(preview.textContent).toContain('Moderate–High')
    expect(preview.textContent).toContain('Architecture & Modules')
    expect(screen.getByRole('button', { name: 'Explore Complexity Analyzer →' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open Security Page' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open Compare' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open Bug Assistant' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Open Reports' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /GitHub Repo/i }).getAttribute('href')).toBe(
      'https://github.com/Sinthuha-n/Ai-bug-assistant',
    )

    const menuToggle = screen.getByRole('button', { name: 'Open navigation menu' })
    expect(menuToggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(menuToggle)
    expect(screen.getByRole('button', { name: 'Close navigation menu' }).getAttribute('aria-expanded')).toBe('true')

    const mainNav = screen.getByLabelText('Main navigation')
    const homeNav = within(mainNav).getByRole('link', { name: 'Home' })
    expect(homeNav.getAttribute('aria-current')).toBe('page')
    expect(within(mainNav).getByRole('link', { name: 'Security' })).toBeTruthy()
    expect(within(mainNav).getByRole('link', { name: 'Reports' })).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'Try sample analysis' })[0])

    expect(window.location.pathname).toBe('/analyzer')
    expect(screen.getByText('Sample analysis')).toBeTruthy()
    expect(screen.getByText('Not measured')).toBeTruthy()

    const authCategoryButton = screen.getByRole('button', {
      name: /Authentication & Access Control/i,
    })
    fireEvent.click(authCategoryButton)

    const evidencePanel = screen.getByLabelText('Category evidence')
    expect(evidencePanel.textContent).toContain('3 files')
    expect(evidencePanel.textContent).toContain('SecurityConfig.java')
    expect(evidencePanel.textContent).toContain('Observed signal: OAuth2 JWT + per-user quota')
    const sampleCodeSection = screen.getByLabelText('Code analysis')
    expect(sampleCodeSection.textContent).toContain('Sample code analysis')
    expect(sampleCodeSection.textContent).toContain('inspectRepository')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('supports Compare empty state, Bug Assistant heading, direct URLs, and popstate navigation', () => {
    window.history.replaceState(null, '', '/compare')
    render(<App />)

    expect(screen.getByRole('heading', { name: 'Compare Repositories' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Compare' }).getAttribute('aria-current')).toBe('page')

    fireEvent.click(screen.getByRole('link', { name: 'Back to Analyzer' }))
    expect(window.location.pathname).toBe('/analyzer')
    expect(screen.getByText('Sample analysis')).toBeTruthy()

    fireEvent.click(screen.getByRole('link', { name: 'Bug Assistant' }))
    expect(window.location.pathname).toBe('/bug-assistant')
    expect(screen.getByRole('heading', { name: 'AI Bug Assistant' })).toBeTruthy()
    expect(screen.queryByText('Planora')).toBeNull()

    // Simulate browser back to /analyzer
    window.history.replaceState(null, '', '/analyzer')
    fireEvent(window, new PopStateEvent('popstate'))
    expect(screen.getByText('Sample analysis')).toBeTruthy()
  })

  it('validates GitHub URL and displays live repository snapshot in Analyzer', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          repository: 'octocat/Hello-World',
          defaultBranch: 'main',
          commitSha: '7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
          shortSha: '7fd1a60',
          totalFilesReturned: 2,
          truncated: true,
          truncationNotice: 'GitHub truncated the repository tree response due to repository size.',
          files: [
            { path: 'README.md', size: 1536 },
            { path: 'src/index.ts', size: 420 },
          ],
          metrics: [
            {
              id: 'source_files',
              label: 'Source Files',
              value: 1,
              status: 'PARTIAL',
              unit: 'files',
              note: 'Tree truncated by GitHub.',
              evidencePaths: ['src/index.ts'],
            },
            {
              id: 'spring_routes',
              label: 'Spring MVC Routes',
              value: null,
              status: 'NOT_MEASURED',
              unit: 'routes',
              note: 'No Java or Kotlin source files detected.',
              evidencePaths: [],
            },
          ],
          complexity: {
            scoringVersion: 'v1.0.0',
            commitSha: '7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
            overallScore: 42,
            difficultyBand: 'Intermediate',
            status: 'PROVISIONAL',
            provisional: true,
            measuredWeightCoverage: 60,
            summary: 'Provisional score based on 60% measured weight coverage (partial or unavailable categories excluded).',
            categories: [
              {
                id: 'codebase_size',
                name: 'Codebase Size',
                weight: 25,
                score: 25,
                status: 'MEASURED',
                inputs: { sourceFiles: 1, nonblankSourceLines: 40 },
                explanation: 'Averaged source-file tier (25) and nonblank-line tier (25).',
                evidencePaths: ['src/index.ts'],
              },
              {
                id: 'api_surface',
                name: 'API Surface',
                weight: 20,
                score: null,
                status: 'NOT_MEASURED',
                inputs: { springRoutes: 'Not measured' },
                explanation: 'Excluded because Spring MVC route detection is not measured.',
                evidencePaths: [],
              },
            ],
            testObservation: {
              testFileCount: 0,
              status: 'MEASURED',
              note: 'Observation only: test file counts are reported separately and do not affect complexity scoring.',
              evidencePaths: [],
            },
          },
          codeAnalysis: {
            status: 'PARTIAL',
            note: 'Partial analysis: 1 file(s) had parse errors.',
            analyzedFiles: 2,
            topFunctions: [
              {
                name: 'renderItem',
                language: 'TypeScript',
                complexity: 4,
                filePath: 'src/index.ts',
                startLine: 10,
                endLine: 25,
              },
            ],
            repeatedBlocks: [
              {
                tokenCount: 20,
                firstLocation: { filePath: 'src/a.ts', startLine: 1, endLine: 8 },
                secondLocation: { filePath: 'src/b.ts', startLine: 1, endLine: 8 },
              },
            ],
            patterns: [
              {
                id: 'spring_security',
                name: 'Spring Security Configuration',
                detected: false,
                locations: [],
              },
            ],
            parseFailures: [
              { filePath: 'src/Broken.java', reason: 'Java syntax error.' },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    render(<App />)

    const repoInput = screen.getByLabelText('GitHub repository URL') as HTMLInputElement
    const analyzeButton = screen.getByRole('button', { name: 'Analyze' }) as HTMLButtonElement

    fireEvent.change(repoInput, { target: { value: 'https://github.com/octocat/Hello-World/tree/main' } })
    expect(analyzeButton.disabled).toBe(true)

    fireEvent.change(repoInput, { target: { value: 'https://github.com/octocat/Hello-World' } })
    expect(analyzeButton.disabled).toBe(false)

    fireEvent.click(analyzeButton)

    const snapshot = await screen.findByLabelText('Live repository snapshot')
    expect(snapshot.textContent).toContain('Estimated implementation complexity')
    expect(snapshot.textContent).toContain('octocat/Hello-World')
    expect(snapshot.textContent).toContain('main')
    expect(snapshot.textContent).toContain('7fd1a60')
    expect(snapshot.textContent).toContain('42')
    expect(snapshot.textContent).toContain('Intermediate')
    expect(snapshot.textContent).toContain('Provisional (60% coverage)')
    expect(snapshot.textContent).toContain('Live snapshot')
    expect(snapshot.textContent).toContain('Incomplete tree:')

    const categoriesSection = screen.getByLabelText('Complexity categories')
    expect(categoriesSection.textContent).toContain('Not measured')

    const testObs = screen.getByLabelText('Test observation')
    expect(testObs.textContent).toContain('Separate observation')

    const codeAnalysis = screen.getByLabelText('Code analysis')
    expect(codeAnalysis.textContent).toContain('renderItem')
    expect(codeAnalysis.textContent).toContain('L10–L25')
    expect(codeAnalysis.textContent).toContain('src/a.ts (L1–L8)')
    expect(codeAnalysis.textContent).toContain('src/Broken.java')

    const fileList = screen.getByLabelText('Repository files')
    expect(fileList.textContent).toContain('README.md')
    expect(fileList.textContent).toContain('1.5 KB')
    expect(fileList.textContent).toContain('src/index.ts')
    expect(fileList.textContent).toContain('420 B')

    const metricsSection = screen.getByLabelText('Measured repository metrics')
    expect(metricsSection.textContent).toContain('Commit 7fd1a60')
    expect(metricsSection.textContent).toContain('Source Files')
    expect(metricsSection.textContent).toContain('Partial')
    expect(metricsSection.textContent).toContain('Spring MVC Routes')
    expect(metricsSection.textContent).toContain('Not measured')

    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('preserves repository URL on inspection error and keeps Analyze disabled in demo mode', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Repository was not found or is not publicly accessible.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    render(<App />)

    const repoInput = screen.getByLabelText('GitHub repository URL') as HTMLInputElement
    fireEvent.change(repoInput, { target: { value: 'https://github.com/octocat/missing' } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Repository was not found')
    expect(repoInput.value).toBe('https://github.com/octocat/missing')
    expect(window.location.pathname).toBe('/')

    cleanup()
    render(<App isDemoMode={true} />)
    const demoInput = screen.getByLabelText('GitHub repository URL') as HTMLInputElement
    fireEvent.change(demoInput, { target: { value: 'https://github.com/octocat/Hello-World' } })
    expect((screen.getByRole('button', { name: 'Analyze' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('runs offline sample comparison with zero API requests and shows deltas, provisional labels, and Not measured', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/compare')
    render(<App isDemoMode={true} />)

    fireEvent.click(screen.getByRole('button', { name: 'Try sample comparison' }))

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.getByText('Sample comparison')).toBeTruthy()

    const cards = screen.getByLabelText('Compared repositories')
    expect(cards.textContent).toContain('acme/todo-starter')
    expect(cards.textContent).toContain('Sinthuha-n/ai-bug-assistant')
    expect(cards.textContent).toContain('Provisional (65% coverage)')
    expect(cards.textContent).toContain('Not directly comparable: measured categories differ')

    const table = screen.getByLabelText('Category comparison')
    expect(table.textContent).toContain('+50 points')
    expect(table.textContent).toContain('Not measured')

    // Switch baseline to Sinthuha-n/ai-bug-assistant
    fireEvent.click(screen.getByRole('button', { name: 'Set as baseline' }))
    expect(table.textContent).toContain('-50 points')
  })

  it('keeps successful comparison results visible when another repository fails and supports retry', async () => {
    const validRepo = {
      repository: 'octocat/Hello-World',
      defaultBranch: 'main',
      commitSha: '7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
      shortSha: '7fd1a60',
      totalFilesReturned: 2,
      truncated: false,
      truncationNotice: null,
      files: [{ path: 'README.md', size: 100 }],
      complexity: {
        scoringVersion: 'v1.0.0',
        commitSha: '7fd1a60b01f91b314f59955a4e4d4e80d8edf11d',
        overallScore: 25,
        difficultyBand: 'Beginner',
        status: 'MEASURED',
        provisional: false,
        measuredWeightCoverage: 100,
        summary: 'Complete',
        categories: [],
        testObservation: { testFileCount: 0, status: 'MEASURED', note: '', evidencePaths: [] },
      },
    }

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(validRepo), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Repository was not found.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...validRepo,
            repository: 'octocat/Spoon-Knife',
            shortSha: 'bb12345',
            complexity: { ...validRepo.complexity, overallScore: 45, difficultyBand: 'Intermediate' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )

    window.history.replaceState(null, '', '/compare')
    render(<App />)

    const urlInput = screen.getByLabelText(/Add GitHub repository URL/i) as HTMLInputElement
    fireEvent.change(urlInput, { target: { value: 'https://github.com/octocat/Hello-World' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add & Analyze' }))

    expect(await screen.findByRole('heading', { name: 'octocat/Hello-World' })).toBeTruthy()

    fireEvent.change(urlInput, { target: { value: 'https://github.com/octocat/missing' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add & Analyze' }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('Repository was not found.')
    // First repo remains visible!
    expect(screen.getByRole('heading', { name: 'octocat/Hello-World' })).toBeTruthy()

    // Retry second repo
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('heading', { name: 'octocat/Spoon-Knife' })).toBeTruthy()
    expect(screen.getByText('+20 points')).toBeTruthy()
  })

  it('displays sample dependencies with search, ecosystem filter, and dependency type filter in demo mode', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/analyzer')
    render(<App isDemoMode={true} />)

    expect(fetchSpy).not.toHaveBeenCalled()
    const depsSection = screen.getByLabelText('Dependencies')
    expect(depsSection.textContent).toContain('Sample dependencies')
    expect(depsSection.textContent).toContain('npm: 4')
    expect(depsSection.textContent).toContain('Maven: 2')
    expect(depsSection.textContent).toContain('react')
    expect(depsSection.textContent).toContain('scheduler')
    expect(depsSection.textContent).toContain('org.springframework.boot:spring-boot-starter-web')
    expect(depsSection.textContent).toContain('Unresolved')

    // Filter by ecosystem
    fireEvent.change(within(depsSection).getByLabelText('Filter by ecosystem'), {
      target: { value: 'Maven' },
    })
    expect(depsSection.textContent).toContain('org.springframework.boot:spring-boot-starter-web')
    expect(depsSection.textContent).not.toContain('react-dom')

    // Reset ecosystem and filter by dependency type
    fireEvent.change(within(depsSection).getByLabelText('Filter by ecosystem'), {
      target: { value: 'ALL' },
    })
    fireEvent.change(within(depsSection).getByLabelText('Filter by dependency type'), {
      target: { value: 'TRANSITIVE' },
    })
    expect(depsSection.textContent).toContain('scheduler')
    expect(depsSection.textContent).not.toContain('react-dom')

    // Reset type filter and search by package/file
    fireEvent.change(within(depsSection).getByLabelText('Filter by dependency type'), {
      target: { value: 'ALL' },
    })
    fireEvent.change(within(depsSection).getByLabelText('Search dependencies'), {
      target: { value: 'vitest' },
    })
    expect(depsSection.textContent).toContain('vitest')
    expect(depsSection.textContent).not.toContain('scheduler')
  })

  it('renders live dependency inventory, unsupported formats, and parse failures from inspect response', async () => {
    const livePayload = {
      repository: 'octocat/multi-module',
      defaultBranch: 'main',
      commitSha: '1234567890abcdef',
      shortSha: '1234567',
      totalFilesReturned: 4,
      truncated: false,
      truncationNotice: null,
      files: [
        { path: 'package.json', size: 120 },
        { path: 'yarn.lock', size: 800 },
      ],
      metrics: [],
      dependencies: {
        status: 'PARTIAL',
        note: 'Parsed 1 of 2 supported manifest(s), detecting 2 unique package(s).',
        totalDependencies: 2,
        directCount: 2,
        transitiveCount: 0,
        runtimeCount: 1,
        devCount: 1,
        unresolvedVersionCount: 1,
        ecosystemCounts: { npm: 2 },
        manifestFiles: ['package.json'],
        unsupportedFormats: ['yarn.lock'],
        parseFailures: [{ filePath: 'backend/pom.xml', reason: 'Malformed XML in pom.xml.' }],
        dependencies: [
          {
            name: 'axios',
            ecosystem: 'npm',
            declaredVersion: '^1.7.0',
            resolvedVersion: '1.7.9',
            versionResolved: true,
            relation: 'DIRECT',
            scope: 'RUNTIME',
            evidence: [
              {
                sourceFile: 'package.json',
                declaredVersion: '^1.7.0',
                resolvedVersion: '1.7.9',
                relation: 'DIRECT',
                scope: 'RUNTIME',
              },
            ],
          },
          {
            name: 'eslint',
            ecosystem: 'npm',
            declaredVersion: null,
            resolvedVersion: null,
            versionResolved: false,
            relation: 'DIRECT',
            scope: 'DEV',
            evidence: [
              {
                sourceFile: 'package.json',
                declaredVersion: null,
                resolvedVersion: null,
                relation: 'DIRECT',
                scope: 'DEV',
              },
            ],
          },
        ],
      },
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(livePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    render(<App initialRoute="/" />)

    fireEvent.change(screen.getByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/multi-module' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    const depsSection = await screen.findByLabelText('Dependencies')
    expect(depsSection.textContent).toContain('Partial')
    expect(depsSection.textContent).toContain('Unsupported manifest formats (1):')
    expect(depsSection.textContent).toContain('yarn.lock')
    expect(depsSection.textContent).toContain('Manifest parse issues (1):')
    expect(depsSection.textContent).toContain('backend/pom.xml')
    expect(depsSection.textContent).toContain('axios')
    expect(depsSection.textContent).toContain('1.7.9')
    expect(depsSection.textContent).toContain('eslint')
    expect(depsSection.textContent).toContain('Unresolved')
  })

  it('displays sample vulnerabilities with severity counts, search, filters, and expandable details in demo mode', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/security')
    render(<App isDemoMode={true} />)

    expect(fetchSpy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Vulnerabilities \(/i }))
    const vulnSection = screen.getByLabelText('Vulnerabilities')
    expect(vulnSection.textContent).toContain('Sample analysis')
    expect(vulnSection.textContent).toContain('GHSA-jf85-cpcp-j695')
    expect(vulnSection.textContent).toContain('CVE-2021-23337')
    expect(vulnSection.textContent).toContain('GHSA-93q8-gq69-wqmw')
    expect(vulnSection.textContent).toContain('Not scanned (1):')

    // Expand details for the first finding
    const detailButtons = within(vulnSection).getAllByRole('button', { name: 'Details' })
    fireEvent.click(detailButtons[0])
    expect(vulnSection.textContent).toContain('Fixed versions:')
    expect(vulnSection.textContent).toContain('4.17.21')
    expect(vulnSection.textContent).toContain('https://github.com/advisories/GHSA-jf85-cpcp-j695')

    // Filter by severity
    fireEvent.change(within(vulnSection).getByLabelText('Filter by severity'), {
      target: { value: 'MEDIUM' },
    })
    expect(vulnSection.textContent).toContain('GHSA-93q8-gq69-wqmw')
    expect(vulnSection.textContent).not.toContain('GHSA-jf85-cpcp-j695')

    // Search by advisory or package
    fireEvent.change(within(vulnSection).getByLabelText('Filter by severity'), {
      target: { value: 'ALL' },
    })
    fireEvent.change(within(vulnSection).getByLabelText('Search vulnerabilities'), {
      target: { value: 'lodash' },
    })
    expect(vulnSection.textContent).toContain('lodash')
    expect(vulnSection.textContent).not.toContain('path-to-regexp')
  })

  it('displays clean and unavailable vulnerability states from live inspect responses', async () => {
    const cleanPayload = {
      repository: 'octocat/clean-repo',
      defaultBranch: 'main',
      commitSha: 'aaaaaaa12345678',
      shortSha: 'aaaaaaa',
      totalFilesReturned: 1,
      truncated: false,
      truncationNotice: null,
      files: [{ path: 'package-lock.json', size: 100 }],
      metrics: [],
      vulnerabilities: {
        status: 'MEASURED',
        note: 'Scanned 2 of 2 package(s): 0 vulnerable (0 unique advisories), 2 with no known findings.',
        scannedAt: '2026-12-05T12:00:00Z',
        commitSha: 'aaaaaaa12345678',
        totalDependencies: 2,
        scannedPackagesCount: 2,
        cleanPackagesCount: 2,
        vulnerablePackagesCount: 0,
        notScannedCount: 0,
        scanCoveragePercent: 100,
        totalFindings: 0,
        severityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 },
        notScannedPackages: [],
        findings: [],
      },
    }

    const unavailablePayload = {
      ...cleanPayload,
      repository: 'octocat/osv-down',
      vulnerabilities: {
        ...cleanPayload.vulnerabilities,
        status: 'UNAVAILABLE',
        note: 'Vulnerability scan unavailable: OSV API rate limit exceeded.',
        scannedPackagesCount: 0,
        cleanPackagesCount: 0,
        notScannedCount: 2,
        scanCoveragePercent: 0,
        notScannedPackages: ['react (scan failed)', 'vite (scan failed)'],
      },
    }

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(cleanPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(unavailablePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )

    render(<App initialRoute="/" />)

    fireEvent.change(screen.getByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/clean-repo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    await screen.findByLabelText('Live repository snapshot')
    fireEvent.click(screen.getByRole('button', { name: 'Open Security Analysis' }))
    fireEvent.click(screen.getByRole('button', { name: /Vulnerabilities \(/i }))
    const vulnSection = await screen.findByLabelText('Vulnerabilities')
    expect(vulnSection.textContent).toContain('No known vulnerabilities found across 2 scanned package(s).')

    // Analyze second repo where OSV is unavailable
    window.history.pushState(null, '', '/')
    fireEvent.popState(window)
    fireEvent.change(await screen.findByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/osv-down' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    await screen.findByLabelText('Live repository snapshot')
    fireEvent.click(screen.getByRole('button', { name: 'Open Security Analysis' }))
    fireEvent.click(screen.getByRole('button', { name: /Vulnerabilities \(/i }))
    const unavailableSection = await screen.findByLabelText('Vulnerabilities')
    expect(unavailableSection.textContent).toContain('Vulnerability scan unavailable')
    expect(unavailableSection.textContent).toContain('OSV API rate limit exceeded.')
  })

  it('displays sample source code security findings with filters and expandable details in demo mode', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/security')
    render(<App isDemoMode={true} />)

    expect(fetchSpy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Remediation \(/i }))
    const secSection = screen.getByLabelText('Source code security')
    expect(secSection.textContent).toContain('Sample analysis')
    expect(secSection.textContent).toContain('SEC-SQLI-001')
    expect(secSection.textContent).toContain('SEC-XSS-001')

    // Expand details
    const detailButtons = within(secSection).getAllByRole('button', { name: 'Details' })
    fireEvent.click(detailButtons[0])
    expect(secSection.textContent).toContain('Sanitized evidence:')
    expect(secSection.textContent).toContain('Impact:')
    expect(secSection.textContent).toContain('Remediation:')

    // Filter by category
    fireEvent.change(within(secSection).getByLabelText('Filter security findings by category'), {
      target: { value: 'Unsafe HTML Rendering' },
    })
    expect(secSection.textContent).toContain('SEC-XSS-001')
    expect(secSection.textContent).not.toContain('SEC-SQLI-001')

    // Filter by severity and file
    fireEvent.change(within(secSection).getByLabelText('Filter security findings by category'), {
      target: { value: 'ALL' },
    })
    fireEvent.change(within(secSection).getByLabelText('Filter security findings by severity'), {
      target: { value: 'HIGH' },
    })
    expect(secSection.textContent).toContain('SEC-SQLI-001')
    expect(secSection.textContent).not.toContain('SEC-XSS-001')
  })

  it('renders live source code security findings with GitHub commit line links and unsupported files', async () => {
    const livePayload = {
      repository: 'octocat/secure-check',
      defaultBranch: 'main',
      commitSha: '1234567890abcdef',
      shortSha: '1234567',
      totalFilesReturned: 3,
      truncated: false,
      truncationNotice: null,
      files: [{ path: 'src/api.ts', size: 120 }],
      metrics: [],
      securityScan: {
        status: 'PARTIAL',
        note: 'Scanned 1 of 1 eligible file(s); detected 1 potential security issue(s).',
        commitSha: '1234567890abcdef',
        scannedFiles: 1,
        totalEligibleFiles: 1,
        totalFindings: 1,
        severityCounts: { CRITICAL: 1, HIGH: 0, MEDIUM: 0, LOW: 0 },
        unsupportedFiles: ['scripts/deploy.py'],
        skippedOrFailedFiles: [],
        findings: [
          {
            ruleId: 'SEC-SECRET-001',
            category: 'Hardcoded Secrets',
            severity: 'CRITICAL',
            confidence: 'HIGH',
            filePath: 'src/api.ts',
            startLine: 12,
            endLine: 12,
            evidence: 'const key = "sk-****";',
            explanation: 'Potential hardcoded API key; requires review.',
            remediation: 'Load from environment variables.',
          },
        ],
      },
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(livePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    render(<App initialRoute="/" />)
    fireEvent.change(screen.getByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/secure-check' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    await screen.findByLabelText('Live repository snapshot')
    fireEvent.click(screen.getByRole('button', { name: 'Open Security Analysis' }))
    fireEvent.click(screen.getByRole('button', { name: /Remediation \(/i }))
    const secSection = await screen.findByLabelText('Source code security')
    expect(secSection.textContent).toContain('Partial scan')
    expect(secSection.textContent).toContain('Unsupported language files (1 shown):')
    expect(secSection.textContent).toContain('scripts/deploy.py')
    const link = within(secSection).getByRole('link', { name: /View on GitHub/i }) as HTMLAnchorElement
    expect(link.href).toBe('https://github.com/octocat/secure-check/blob/1234567890abcdef/src/api.ts#L12')
  })

  it('displays sample security dashboard with risk score, coverage, severity chart filters, and inspectable evidence', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/security')
    render(<App isDemoMode={true} />)

    expect(fetchSpy).not.toHaveBeenCalled()
    const overview = screen.getByLabelText('Security overview metrics')
    expect(overview.textContent).toContain('Dependency Risk Score')
    expect(overview.textContent).toContain('34')
    expect(overview.textContent).toContain('Moderate')
    expect(overview.textContent).toContain('40.0%')
    expect(overview.textContent).toContain('83.0%')
    expect(overview.textContent).toContain('100.0%')

    // Click Medium severity bar in Severity Distribution chart to filter Priority Findings
    const chart = screen.getByLabelText('Severity distribution chart')
    const mediumBar = within(chart).getByRole('button', { name: /Medium/i })
    fireEvent.click(mediumBar)

    const priorityList = screen.getByLabelText('Priority findings summary')
    expect(priorityList.textContent).toContain('Unsafe HTML Rendering')
    expect(priorityList.textContent).not.toContain('lodash@4.17.20')

    // Clear filter
    fireEvent.click(within(chart).getByRole('button', { name: /Clear filter/i }))
    expect(priorityList.textContent).toContain('lodash@4.17.20')
  })

  it('renders unavailable risk score when live security dashboard has insufficient scan evidence', async () => {
    const livePayload = {
      repository: 'octocat/no-deps',
      defaultBranch: 'main',
      commitSha: '9999999abcdef123',
      shortSha: '9999999',
      totalFilesReturned: 1,
      truncated: false,
      truncationNotice: null,
      files: [{ path: 'README.md', size: 50 }],
      metrics: [],
      securityDashboard: {
        scoringVersion: 'sec-v1.0.0',
        commitSha: '9999999abcdef123',
        scannedAt: '2026-12-05T12:00:00Z',
        scoreStatus: 'UNAVAILABLE',
        provisional: false,
        dependencyRiskScore: null,
        riskLevel: 'UNAVAILABLE',
        summary: 'Dependency risk score is unavailable because no dependencies could be scanned.',
        vulnerableDependencyPercent: null,
        dependencyScanCoveragePercent: 0,
        sourceScanCoveragePercent: 0,
        dependencyScanStatus: 'NOT_MEASURED',
        sourceScanStatus: 'NOT_MEASURED',
        dependencySeverityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 },
        sourceSeverityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 },
        combinedSeverityCounts: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, UNKNOWN: 0 },
        priorityFindings: [],
      },
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(livePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    render(<App initialRoute="/" />)
    fireEvent.change(screen.getByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/no-deps' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    await screen.findByLabelText('Live repository snapshot')
    fireEvent.click(screen.getByRole('button', { name: 'Open Security Analysis' }))
    const overview = await screen.findByLabelText('Security overview metrics')
    expect(overview.textContent).toContain('UNAVAILABLE')
    expect(overview.textContent).toContain('N/A')
    const priority = screen.getByLabelText('Priority findings summary')
    expect(priority.textContent).toContain('No high-priority security findings were reported for this snapshot.')
  })

  it('switches to Affected Files tab in demo mode, navigates file tree, filters, and sorts', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/security')
    render(<App isDemoMode={true} />)

    expect(fetchSpy).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Affected Files \(3\)/i }))

    const affectedSection = screen.getByLabelText('Affected files report')
    const treePanel = within(affectedSection).getByLabelText('Repository file tree')
    expect(treePanel.textContent).toContain('frontend/')
    expect(treePanel.textContent).toContain('package-lock.json')
    expect(treePanel.textContent).toContain('SampleLegacyDao.java')

    const detailPanel = within(affectedSection).getByLabelText('Selected file findings')
    expect(detailPanel.textContent).toContain('GHSA-jf85-cpcp-j695')
    expect(detailPanel.textContent).toContain('Upgrade lodash to fixed version(s): 4.17.21.')
    const githubLink = within(detailPanel).getByRole('link', { name: 'View on GitHub' }) as HTMLAnchorElement
    expect(githubLink.href).toContain('https://github.com/Sinthuha-n/ai-bug-assistant/blob/main/frontend/package-lock.json')

    // Select SampleLegacyDao.java in tree
    fireEvent.click(within(treePanel).getByRole('button', { name: /SampleLegacyDao\.java/i }))
    expect(detailPanel.textContent).toContain('SEC-SQLI-001')
    expect(detailPanel.textContent).toContain('Line 28')

    // Filter by Source code only
    fireEvent.change(within(affectedSection).getByLabelText('Filter affected files by finding type'), {
      target: { value: 'SOURCE_CODE' },
    })
    expect(treePanel.textContent).not.toContain('package-lock.json')
    expect(treePanel.textContent).toContain('SampleLegacyDao.java')

    // Reset filter and search by file path
    fireEvent.change(within(affectedSection).getByLabelText('Filter affected files by finding type'), {
      target: { value: 'ALL' },
    })
    fireEvent.change(within(affectedSection).getByLabelText('Search affected file paths'), {
      target: { value: 'SamplePreview' },
    })
    expect(treePanel.textContent).toContain('SamplePreview.tsx')
    expect(treePanel.textContent).not.toContain('SampleLegacyDao.java')

    // Clear search and sort by Finding count
    fireEvent.change(within(affectedSection).getByLabelText('Search affected file paths'), {
      target: { value: '' },
    })
    fireEvent.change(within(affectedSection).getByLabelText('Sort affected files'), {
      target: { value: 'COUNT' },
    })
    expect(treePanel.textContent).toContain('package-lock.json')
  })

  it('loads sample AI vulnerability explanation without API calls and copies suggested fix in demo mode', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/security')
    render(<App isDemoMode={true} />)

    fireEvent.click(screen.getByRole('button', { name: /Vulnerabilities \(/i }))
    const vulnSection = screen.getByLabelText('Vulnerabilities')
    const explainButtons = within(vulnSection).getAllByRole('button', { name: 'Explain with AI' })
    fireEvent.click(explainButtons[0])

    expect(fetchSpy).not.toHaveBeenCalled()
    const aiPanel = await within(vulnSection).findByLabelText('AI security explanation')
    expect(aiPanel.textContent).toContain('Sample AI explanation')
    expect(aiPanel.textContent).toContain('What is the problem?')
    expect(aiPanel.textContent).toContain('Why does it matter?')
    expect(aiPanel.textContent).toContain('How can I fix it?')
    expect(aiPanel.textContent).toContain('How can I verify the fix?')
    expect(aiPanel.textContent).toContain('npm install lodash@4.17.21')

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    fireEvent.click(within(aiPanel).getByRole('button', { name: 'Copy' }))
    await waitFor(() => {
      expect(within(aiPanel).getByRole('button', { name: 'Copied' })).toBeTruthy()
    })
    expect(writeText).toHaveBeenCalledWith('npm install lodash@4.17.21')
  })

  it('handles live AI explanation error, retry, and success states', async () => {
    const livePayload = {
      repository: 'octocat/explain-test',
      defaultBranch: 'main',
      commitSha: '1234567890abcdef',
      shortSha: '1234567',
      totalFilesReturned: 1,
      truncated: false,
      truncationNotice: null,
      files: [{ path: 'src/Dao.java', size: 100 }],
      metrics: [],
      securityScan: {
        status: 'MEASURED',
        note: 'Scanned 1 file.',
        commitSha: '1234567890abcdef',
        scannedFiles: 1,
        totalEligibleFiles: 1,
        totalFindings: 1,
        severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0, LOW: 0 },
        unsupportedFiles: [],
        skippedOrFailedFiles: [],
        findings: [
          {
            ruleId: 'SEC-SQLI-001',
            category: 'SQL Injection',
            severity: 'HIGH',
            confidence: 'MEDIUM',
            filePath: 'src/Dao.java',
            startLine: 10,
            endLine: 10,
            evidence: 'return "SELECT * FROM users WHERE id = " + id;',
            explanation: 'Potential SQLi',
            remediation: 'Use bind params',
          },
        ],
      },
    }

    const aiResponse = {
      findingId: 'SEC-SQLI-001',
      findingType: 'SOURCE_CODE',
      category: 'SQL Injection',
      severity: 'HIGH',
      confidence: 'MEDIUM',
      filePath: 'src/Dao.java',
      startLine: 10,
      endLine: 10,
      packageName: null,
      affectedVersion: null,
      verifiedFixedVersions: [],
      advisoryAliases: [],
      advisoryReferences: [],
      sanitizedEvidence: 'return "SELECT * FROM users WHERE id = " + id;',
      simpleExplanation: 'Dynamic SQL string concatenation detected.',
      securityImpact: 'Could allow unauthorized database access.',
      detectionReason: 'Matched SQL SELECT with + concatenation.',
      remediationSteps: ['Use JdbcTemplate bind parameters.'],
      suggestedCorrection: 'jdbcTemplate.query("SELECT * FROM users WHERE id = ?", id);',
      verificationChecklist: ['Run DAO tests.'],
      limitationsAndQuestions: ['Verify caller input validation.'],
      aiGenerated: true,
      cached: false,
    }

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(livePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'AI provider rate limit exceeded.' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(aiResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )

    render(<App initialRoute="/" />)
    fireEvent.change(screen.getByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/explain-test' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    await screen.findByLabelText('Live repository snapshot')
    fireEvent.click(screen.getByRole('button', { name: 'Open Security Analysis' }))
    fireEvent.click(screen.getByRole('button', { name: /Remediation \(/i }))
    const secSection = await screen.findByLabelText('Source code security')
    fireEvent.click(within(secSection).getByRole('button', { name: 'Explain with AI' }))

    const alert = await within(secSection).findByRole('alert')
    expect(alert.textContent).toContain('AI provider rate limit exceeded.')

    fireEvent.click(within(secSection).getByRole('button', { name: 'Retry' }))
    const aiPanel = await within(secSection).findByLabelText('AI security explanation')
    expect(aiPanel.textContent).toContain('AI-generated guidance')
    expect(aiPanel.textContent).toContain('Dynamic SQL string concatenation detected.')
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it('generates offline sample fix ticket from Analyzer, opens Bug Assistant, and exports edited Markdown without API calls', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/security')
    render(<App isDemoMode={true} />)

    fireEvent.click(screen.getByRole('button', { name: /Vulnerabilities \(/i }))
    const vulnSection = screen.getByLabelText('Vulnerabilities')
    const ticketButtons = within(vulnSection).getAllByRole('button', { name: 'Generate Fix Ticket' })
    fireEvent.click(ticketButtons[0])

    expect(fetchSpy).not.toHaveBeenCalled()
    const sourceRef = await screen.findByLabelText('Security ticket source reference')
    expect(sourceRef.textContent).toContain('GHSA-jf85-cpcp-j695')
    expect(screen.getByText('Sample draft')).toBeTruthy()
    expect(screen.getByText('Security Ticket · HIGH')).toBeTruthy()

    const titleInput = screen.getByLabelText('Title') as HTMLInputElement
    expect(titleInput.value).toContain('lodash')
    fireEvent.change(titleInput, { target: { value: 'Edited Security Fix Title' } })

    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Copy Markdown' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
    })
    expect(writeText.mock.calls[0][0]).toContain('# Edited Security Fix Title')
    expect(writeText.mock.calls[0][0]).toContain('lodash@4.17.20')
  })

  it('handles live security fix ticket generation error, retry, and GitHub publish confirmation', async () => {
    const livePayload = {
      repository: 'octocat/ticket-test',
      defaultBranch: 'main',
      commitSha: '1234567890abcdef',
      shortSha: '1234567',
      totalFilesReturned: 1,
      truncated: false,
      truncationNotice: null,
      files: [{ path: 'src/Dao.java', size: 100 }],
      metrics: [],
      securityScan: {
        status: 'MEASURED',
        note: 'Scanned 1 file.',
        commitSha: '1234567890abcdef',
        scannedFiles: 1,
        totalEligibleFiles: 1,
        totalFindings: 1,
        severityCounts: { CRITICAL: 0, HIGH: 1, MEDIUM: 0, LOW: 0 },
        unsupportedFiles: [],
        skippedOrFailedFiles: [],
        findings: [
          {
            ruleId: 'SEC-SQLI-001',
            category: 'SQL Injection',
            severity: 'HIGH',
            confidence: 'MEDIUM',
            filePath: 'src/Dao.java',
            startLine: 10,
            endLine: 10,
            evidence: 'return "SELECT * FROM users WHERE id = " + id;',
            explanation: 'Potential SQLi',
            remediation: 'Use bind params',
          },
        ],
      },
    }

    const ticketResponse = {
      repository: 'octocat/ticket-test',
      commitSha: '1234567890abcdef',
      findingId: 'SEC-SQLI-001',
      findingType: 'SOURCE_CODE',
      category: 'SQL Injection',
      originalSeverity: 'HIGH',
      confidence: 'MEDIUM',
      packageName: null,
      affectedVersion: null,
      verifiedFixedVersions: [],
      advisoryReferences: [],
      filePath: 'src/Dao.java',
      startLine: 10,
      endLine: 10,
      sanitizedEvidence: 'return "SELECT * FROM users WHERE id = " + id;',
      title: '[Security] Fix SQL injection in src/Dao.java',
      problemDescription: 'Concatenated SQL query at line 10.',
      securityImpact: 'Unauthorized DB access.',
      affectedLocationsSummary: 'src/Dao.java (L10)',
      recommendedRemediation: 'Use JdbcTemplate bind parameters.',
      acceptanceCriteria: ['Query uses bind parameters.'],
      verificationChecklist: ['Run DAO tests.'],
      limitationsAndNotes: ['Heuristic static analysis finding.'],
      aiGenerated: true,
    }

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(livePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'AI provider timed out.' }), {
          status: 504,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(ticketResponse), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(['octocat/ticket-test']), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )

    render(<App initialRoute="/" />)
    fireEvent.change(screen.getByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/ticket-test' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    await screen.findByLabelText('Live repository snapshot')
    fireEvent.click(screen.getByRole('button', { name: 'Open Security Analysis' }))
    fireEvent.click(screen.getByRole('button', { name: /Remediation \(/i }))
    const secSection = await screen.findByLabelText('Source code security')
    fireEvent.click(within(secSection).getByRole('button', { name: 'Generate Fix Ticket' }))

    const alert = await within(secSection).findByRole('alert')
    expect(alert.textContent).toContain('AI provider timed out.')

    fireEvent.click(within(secSection).getByRole('button', { name: 'Retry' }))

    const sourceRef = await screen.findByLabelText('Security ticket source reference')
    expect(sourceRef.textContent).toContain('SEC-SQLI-001')
    expect(screen.getByText('AI-generated draft')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Publish to GitHub' })).toBeTruthy()
  })

  it('compares cross-repo and same-repo 3-commit security trends offline with filters and ticket generation', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/compare')
    render(<App isDemoMode={true} />)

    fireEvent.click(screen.getByRole('button', { name: 'Try sample comparison' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Security Comparison' }))

    expect(fetchSpy).not.toHaveBeenCalled()
    const secComp = screen.getByLabelText('Security comparison')
    expect(secComp.textContent).toContain('Cross-repository')
    expect(secComp.textContent).toContain('+8 points')
    expect(secComp.textContent).toContain('0 pp')
    expect(secComp.textContent).toContain('Baseline only')
    expect(secComp.textContent).toContain('Target only')

    // Switch to 3-commit same-repo sample security trend
    fireEvent.click(within(secComp).getByRole('button', { name: /Try sample security trend/i }))
    expect(secComp.textContent).toContain('Same repository')
    expect(screen.getByLabelText('Security risk trend')).toBeTruthy()
    expect(screen.getByLabelText('Dependency risk score trend chart')).toBeTruthy()
    expect(secComp.textContent).toContain('-23 points')

    // Filter by Resolved
    fireEvent.change(within(secComp).getByLabelText('Filter comparison findings by status'), {
      target: { value: 'RESOLVED' },
    })
    const diffSection = within(secComp).getByLabelText('Security findings diff')
    expect(diffSection.textContent).toContain('GHSA-jfh8-c2jp-5v3q')

    // Filter by New and generate fix ticket
    fireEvent.change(within(secComp).getByLabelText('Filter comparison findings by status'), {
      target: { value: 'NEW' },
    })
    expect(diffSection.textContent).toContain('GHSA-axios-new')
    fireEvent.click(within(diffSection).getByRole('button', { name: 'Generate Fix Ticket' }))

    const sourceRef = await screen.findByLabelText('Security ticket source reference')
    expect(sourceRef.textContent).toContain('GHSA-axios-new')
  })

  it('exports offline sample Markdown and PDF reports with zero API requests', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    window.history.replaceState(null, '', '/analyzer')
    render(<App isDemoMode={true} />)

    fireEvent.click(screen.getByRole('button', { name: 'Export Report' }))

    const dialog = screen.getByRole('dialog', { name: 'Export report' })
    expect(dialog.textContent).toContain('Sample offline fixture')
    expect(dialog.textContent).toContain('GHSA-jf85-cpcp-j695')

    const createObjectURL = vi.fn(() => 'blob:mock-report')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })

    const originalCreateElement = document.createElement.bind(document)
    let downloadedName = ''
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName)
      if (tagName.toLowerCase() === 'a') {
        const anchor = el as HTMLAnchorElement
        vi.spyOn(anchor, 'click').mockImplementation(() => {
          downloadedName = anchor.download
        })
      }
      return el
    })

    // Export PDF
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download PDF' }))
    await waitFor(() => {
      expect(dialog.textContent).toContain('Downloaded Sinthuha-n-ai-bug-assistant-sample-complete.pdf')
    })
    expect(downloadedName).toBe('Sinthuha-n-ai-bug-assistant-sample-complete.pdf')

    // Switch to Security Report + Markdown
    fireEvent.change(within(dialog).getByLabelText('Report type'), { target: { value: 'SECURITY' } })
    fireEvent.change(within(dialog).getByLabelText('Export format'), { target: { value: 'MARKDOWN' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download Markdown' }))
    await waitFor(() => {
      expect(dialog.textContent).toContain('Downloaded Sinthuha-n-ai-bug-assistant-sample-security.md')
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('handles live report export error, retry, and PDF download', async () => {
    const livePayload = {
      repository: 'octocat/report-test',
      defaultBranch: 'main',
      commitSha: '1234567890abcdef',
      shortSha: '1234567',
      totalFilesReturned: 1,
      truncated: false,
      truncationNotice: null,
      files: [{ path: 'README.md', size: 100 }],
      metrics: [],
    }

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(livePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: 'Report store expired.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('%PDF-1.4\n', {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        }),
      )

    const createObjectURL = vi.fn(() => 'blob:live-pdf')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })

    const originalCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName)
      if (tagName.toLowerCase() === 'a') {
        vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => {})
      }
      return el
    })

    render(<App initialRoute="/" />)
    fireEvent.change(screen.getByLabelText('GitHub repository URL'), {
      target: { value: 'https://github.com/octocat/report-test' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze' }))

    await screen.findByLabelText('Live repository snapshot')
    fireEvent.click(screen.getByRole('button', { name: 'Export Report' }))

    const dialog = screen.getByRole('dialog', { name: 'Export report' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Download PDF' }))

    const alert = await within(dialog).findByRole('alert')
    expect(alert.textContent).toContain('Report store expired.')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Retry' }))
    await waitFor(() => {
      expect(dialog.textContent).toContain('Downloaded octocat-report-test-1234567-complete.pdf')
    })
  })

  it('supports dedicated Reports page offline exports for Complete, Complexity, Security, and Comparison reports', () => {
    const createObjectURL = vi.fn(() => 'blob:reports-page')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL })
    const originalCreateElement = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = originalCreateElement(tagName)
      if (tagName.toLowerCase() === 'a') {
        vi.spyOn(el as HTMLAnchorElement, 'click').mockImplementation(() => {})
      }
      return el
    })

    window.history.replaceState(null, '', '/reports')
    render(<App isDemoMode={true} />)

    expect(screen.getByRole('heading', { name: 'Analysis Reports' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Security Report/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Download Markdown' }))
    expect(screen.getByRole('status').textContent).toContain('Sinthuha-n-ai-bug-assistant-sample-security.md')

    fireEvent.click(screen.getByRole('button', { name: /Comparison Report/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }))
    expect(screen.getByRole('status').textContent).toContain('Sinthuha-n-ai-bug-assistant-sample-comparison.pdf')
  })
})
