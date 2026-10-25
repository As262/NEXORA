const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')
const GOOGLE_AUTH_ENDPOINT = `${API_BASE_URL}/api/v1/auth/google`

export async function exchangeGoogleCredential(credential) {
  const response = await fetch(GOOGLE_AUTH_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ credential }),
  })

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('Google sign-in is not available until the authentication server is configured.')
    }
    throw new Error('Google sign-in could not be completed. Please try again.')
  }

  return response.json()
}
