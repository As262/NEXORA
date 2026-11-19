const API = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/$/, '')
export async function requestJson(path, options = {}) {
  const response = await fetch(`${API}${path}`, { credentials: 'include', ...options, headers: { Accept: 'application/json', 'X-Nexora-Request': '1', 'Content-Type': 'application/json', ...options.headers } })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed. Please try again.'), { status: response.status })
  return result
}
export const getJson = path => requestJson(path)
export const postJson = (path, body) => requestJson(path, { method: 'POST', body: JSON.stringify(body) })
export const updateJson = (path, body, method = 'PATCH') => requestJson(path, { method, body: JSON.stringify(body) })
export const downloadUrl = path => `${API}${path}`
