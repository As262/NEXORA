import { useEffect, useRef, useState } from 'react'
import { Alert } from '../ui'

const GOOGLE_SCRIPT_URL = 'https://accounts.google.com/gsi/client'

function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)

  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector(`script[src="${GOOGLE_SCRIPT_URL}"]`)
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(window.google), { once: true })
      existingScript.addEventListener('error', () => reject(new Error('Google sign-in could not be loaded.')), { once: true })
      return
    }

    const script = document.createElement('script')
    script.src = GOOGLE_SCRIPT_URL
    script.async = true
    script.defer = true
    script.onload = () => resolve(window.google)
    script.onerror = () => reject(new Error('Google sign-in could not be loaded.'))
    document.head.appendChild(script)
  })
}

export function GoogleSignInButton({ onCredential, disabled = false }) {
  const buttonRef = useRef(null)
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [authenticating, setAuthenticating] = useState(false)
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

  useEffect(() => {
    let active = true

    if (!clientId) {
      setStatus('unavailable')
      return () => {
        active = false
      }
    }

    loadGoogleIdentityServices()
      .then((google) => {
        if (!active || !buttonRef.current) return
        google.accounts.id.initialize({
          client_id: clientId,
          callback: ({ credential }) => {
            if (!credential) {
              setError('Google sign-in was cancelled. You can continue with email and password.')
              return
            }
            setError('')
            setAuthenticating(true)
            Promise.resolve(onCredential(credential)).finally(() => setAuthenticating(false))
          },
        })
        google.accounts.id.renderButton(buttonRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: 360,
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
  }, [clientId, onCredential])

  if (status === 'unavailable') {
    return <Alert tone="info">Google sign-in is not configured for this environment. Use email and password in this demo.</Alert>
  }

  return (
    <div className="space-y-2">
      {status === 'loading' ? <p className="text-center text-xs text-nexora-muted">Loading Google sign-in…</p> : null}
      <div className={`flex min-h-11 justify-center overflow-hidden rounded-lg ${disabled || authenticating || status !== 'ready' ? 'pointer-events-none opacity-50' : ''}`} ref={buttonRef} />
      {authenticating ? <p className="text-center text-xs text-nexora-muted">Signing in with Google…</p> : null}
      {error ? <p className="text-center text-xs text-nexora-error" role="alert">{error}</p> : null}
    </div>
  )
}
