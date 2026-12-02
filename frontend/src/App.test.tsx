// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import App from './App'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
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

  render(<App />)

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
    render(<App />)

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
    render(<App isDemoMode={true} />)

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
})
