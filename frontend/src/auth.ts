export interface AuthSession {
  token: string;
  label?: string;
}

const STORAGE_KEY = 'bug_assistant_auth_session'

function decodeJwtLabel(token: string): string | undefined {
  try {
    const parts = token.split('.')
    if (parts.length < 2) {
      return undefined
    }
    const payloadJson = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    const payload = JSON.parse(payloadJson) as { email?: string; name?: string; sub?: string }
    return payload.email || payload.name || payload.sub
  } catch {
    return undefined
  }
}

export function readAuthSessionFromCallbackOrStorage(): AuthSession | null {
  if (typeof window === 'undefined') {
    return null
  }

  if (window.location.hash) {
    const params = new URLSearchParams(window.location.hash.slice(1))
    const token = params.get('id_token') || params.get('access_token')
    if (token) {
      const session: AuthSession = { token, label: decodeJwtLabel(token) }
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      return session
    }
  }

  const raw = window.sessionStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return null
  }
  try {
    const parsed = JSON.parse(raw) as AuthSession
    return typeof parsed?.token === 'string' && parsed.token.length > 0 ? parsed : null
  } catch {
    return null
  }
}

export function clearAuthSession(): void {
  if (typeof window !== 'undefined') {
    window.sessionStorage.removeItem(STORAGE_KEY)
  }
}

export function startManagedSignIn(): boolean {
  const authorizeUrl = import.meta.env.VITE_AUTH_AUTHORIZE_URL
  const clientId = import.meta.env.VITE_AUTH_CLIENT_ID
  if (!authorizeUrl || !clientId) {
    return false
  }

  const redirectUri = import.meta.env.VITE_AUTH_REDIRECT_URI || window.location.origin
  const scope = import.meta.env.VITE_AUTH_SCOPE || 'openid profile email'
  const nonce = Math.random().toString(36).slice(2)
  const url = new URL(authorizeUrl)
  url.searchParams.set('client_id', clientId)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'id_token')
  url.searchParams.set('scope', scope)
  url.searchParams.set('nonce', nonce)

  window.location.assign(url.toString())
  return true
}
