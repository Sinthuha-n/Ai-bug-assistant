export type ToolkitRoute = '/' | '/analyzer' | '/compare' | '/bug-assistant'

const KNOWN_ROUTES: ReadonlySet<string> = new Set<ToolkitRoute>([
  '/',
  '/analyzer',
  '/compare',
  '/bug-assistant',
])

export function normalizeRoute(pathname: string): ToolkitRoute {
  const cleaned = pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname
  return KNOWN_ROUTES.has(cleaned) ? (cleaned as ToolkitRoute) : '/'
}
