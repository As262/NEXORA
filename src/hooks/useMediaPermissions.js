import { useCallback, useEffect, useRef, useState } from 'react'

function messageForError(error) {
  if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') {
    return 'Camera and microphone access was blocked. Allow access in your browser settings, then try again.'
  }
  if (error?.name === 'NotFoundError') {
    return 'No camera or microphone was found on this device.'
  }
  if (error?.name === 'NotReadableError') {
    return 'The camera or microphone is already being used by another application.'
  }
  return 'The browser could not start the camera and microphone. Check the device and try again.'
}

export function useMediaPermissions({ autoRequest = false } = {}) {
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [stream, setStream] = useState(null)
  const streamRef = useRef(null)

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setStream(null)
  }, [])

  const request = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unsupported')
      setError('Camera and microphone permissions are not available in this browser context.')
      return null
    }

    setStatus('requesting')
    setError('')
    try {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      const nextStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      streamRef.current = nextStream
      setStream(nextStream)
      setStatus('granted')
      return nextStream
    } catch (requestError) {
      setStatus(requestError?.name === 'NotAllowedError' || requestError?.name === 'PermissionDeniedError' ? 'denied' : 'error')
      setError(messageForError(requestError))
      return null
    }
  }, [])

  useEffect(() => {
    if (autoRequest) request()
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [autoRequest, request])

  return { status, error, stream, request, stop }
}
