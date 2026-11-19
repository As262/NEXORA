import { postJson } from './api'
export const exchangeGoogleCredential = credential => postJson('/auth/google', { credential })
