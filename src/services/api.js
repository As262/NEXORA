const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

export async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  if (!response.ok) {
    throw new Error(`NEXORA API request failed with status ${response.status}`)
  }

  return response.json()
}

export function getJson(path, options = {}) {
  return requestJson(path, { ...options, method: 'GET' })
}

export function postJson(path, body, options = {}) {
  return requestJson(path, {
    ...options,
    method: 'POST',
    body: JSON.stringify(body),
  })
}
