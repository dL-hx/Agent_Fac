// Keep the default request same-origin.  The Vite dev server proxies /api to
// the FastAPI service, so a different frontend port does not turn every call
// into a CORS request.  Deployments can still provide an absolute
// VITE_API_BASE_URL when a proxy is not available.
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export async function apiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {})
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  const token = import.meta.env.VITE_API_TOKEN
  if (token) headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers })
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? await response.json() : await response.text()
  if (!response.ok) throw new Error(body?.message || body?.detail || `Request failed (${response.status})`)
  return body
}

export { API_BASE }
