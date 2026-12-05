import { useState } from 'react'
import type { ExplainSecurityFindingRequest, ExplainSecurityFindingResponse } from './types'

export type ExplainHandler = (
  request: ExplainSecurityFindingRequest,
) => Promise<ExplainSecurityFindingResponse>

export type GenerateTicketHandler = (
  request: ExplainSecurityFindingRequest,
) => Promise<void>

interface ExplanationEntryState {
  loading: boolean
  error: string | null
  data: ExplainSecurityFindingResponse | null
  open: boolean
}

export function useFindingExplanation(onExplain?: ExplainHandler) {
  const [entries, setEntries] = useState<Record<string, ExplanationEntryState>>({})

  async function requestExplanation(key: string, req: ExplainSecurityFindingRequest) {
    if (!onExplain) {
      return
    }
    const current = entries[key]
    if (current?.data && !current.error) {
      setEntries((prev) => ({
        ...prev,
        [key]: { ...current, open: !current.open },
      }))
      return
    }

    setEntries((prev) => ({
      ...prev,
      [key]: { loading: true, error: null, data: null, open: true },
    }))

    try {
      const result = await onExplain(req)
      setEntries((prev) => ({
        ...prev,
        [key]: { loading: false, error: null, data: result, open: true },
      }))
    } catch (err) {
      setEntries((prev) => ({
        ...prev,
        [key]: {
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to generate AI explanation.',
          data: null,
          open: true,
        },
      }))
    }
  }

  async function retryExplanation(key: string, req: ExplainSecurityFindingRequest) {
    if (!onExplain) {
      return
    }
    setEntries((prev) => ({
      ...prev,
      [key]: { loading: true, error: null, data: null, open: true },
    }))
    try {
      const result = await onExplain(req)
      setEntries((prev) => ({
        ...prev,
        [key]: { loading: false, error: null, data: result, open: true },
      }))
    } catch (err) {
      setEntries((prev) => ({
        ...prev,
        [key]: {
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to generate AI explanation.',
          data: null,
          open: true,
        },
      }))
    }
  }

  return { entries, requestExplanation, retryExplanation }
}

export function useSecurityTicketAction(onGenerateTicket?: GenerateTicketHandler) {
  const [loadingKey, setLoadingKey] = useState<string | null>(null)
  const [errorKey, setErrorKey] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function triggerTicket(key: string, req: ExplainSecurityFindingRequest) {
    if (!onGenerateTicket || loadingKey !== null) {
      return
    }
    setLoadingKey(key)
    setErrorKey(null)
    setErrorMessage(null)
    try {
      await onGenerateTicket(req)
    } catch (err) {
      setErrorKey(key)
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to generate security fix ticket.',
      )
    } finally {
      setLoadingKey(null)
    }
  }

  return { loadingKey, errorKey, errorMessage, triggerTicket }
}
