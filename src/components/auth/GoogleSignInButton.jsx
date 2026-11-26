import { useEffect, useRef, useState } from 'react'
import { getJson } from '../../services/api'
import { Alert } from '../ui'

const GOOGLE_SCRIPT_URL = 'https://accounts.google.com/gsi/client'

let googleScriptPromise
function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  if (googleScriptPromise) return googleScriptPromise
  googleScriptPromise = new Promise((resolve, reject) => {
    // Remove failed/previously completed scripts instead of waiting for an event
    // that has already fired when the user navigates back to sign-in.
    document.querySelector(`script[src="${GOOGLE_SCRIPT_URL}"]`)?.remove()
    const script = document.createElement('script')
    const fail = () => {
      clearTimeout(timer)
      script.remove()
      googleScriptPromise = undefined
      reject(new Error('Google sign-in could not load. Check your connection or browser blocking settings, then retry.'))
    }
    const timer = setTimeout(fail, 15000)
    script.src = GOOGLE_SCRIPT_URL
    script.async = true
    script.onload = () => {
      if (!window.google?.accounts?.id) { fail(); return }
      clearTimeout(timer)
      resolve(window.google)
    }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return googleScriptPromise
}

export function GoogleSignInButton({ onCredential, disabled = false }) {
  const buttonRef = useRef(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [authenticating, setAuthenticating] = useState(false)
  const [clientId, setClientId] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    setStatus('loading'); setError('')
    getJson('/config').then(c => { if (active) { setClientId(c.googleClientId || ''); if (!c.googleClientId) setStatus('unavailable') } }).catch(() => { if (active) { setStatus('error'); setError('Unable to load sign-in configuration. Check that the server is running and retry.') } })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    let active = true

    if (!clientId) {
      return () => {
        active = false
      }
    }

    loadGoogleIdentityServices()
      .then((google) => {
        if (!active || !buttonRef.current) return
        google.accounts.id.initialize({
          client_id: clientId,
          use_fedcm_for_button: true,
          callback: ({ credential }) => {
            if (!credential) {
              setError('Google sign-in was cancelled. You can continue with email and password.')
              return
            }
            setError('')
            setAuthenticating(true)
            Promise.resolve(onCredential(credential)).catch(e => setError(e.message)).finally(() => setAuthenticating(false))
          },
        })
        buttonRef.current.replaceChildren()
        google.accounts.id.renderButton(buttonRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: Math.min(360, buttonRef.current.clientWidth || 280),
        })
        setStatus('ready')
      })
      .catch((loadError) => {
        if (!active) return
        setError(loadError.message)
        setStatus('error')
      })

    return () => {
      active = false
    }
  }, [clientId, onCredential, attempt])

  return (
    <div className="space-y-2">
      {status === 'unavailable' ? <Alert tone="info">Google sign-in is not configured. Use email and password.</Alert> : null}
      {status === 'loading' ? <p className="text-center text-xs text-nexora-muted">Loading Google sign-in…</p> : null}
      <div className={`flex min-h-11 justify-center overflow-hidden rounded-lg ${disabled || authenticating || status !== 'ready' ? 'pointer-events-none opacity-50' : ''}`} ref={buttonRef} />
      {authenticating ? <p className="text-center text-xs text-nexora-muted">Signing in with Google…</p> : null}
      {status === 'error' ? <button type="button" className="w-full text-sm text-nexora-cyan underline" onClick={() => setAttempt(v => v + 1)}>Retry Google sign-in</button> : null}
      {error ? <p className="text-center text-xs text-nexora-error" role="alert">{error}</p> : null}
    </div>
  )
}
