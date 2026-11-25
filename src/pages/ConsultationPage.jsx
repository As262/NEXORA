import { ConsultationFiles } from './ClinicalExtras'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { io } from 'socket.io-client'
import { Button, Card, Alert } from '../components/ui'
import { getJson, postJson } from '../services/api'
import { useNexora } from '../context/NexoraContext'

export function ConsultationPage() {
  const params = useParams()
  const id = params.appointmentId || params.queueId
  const { currentUser, action } = useNexora()
  const navigate = useNavigate()
  const local = useRef(null)
  const remote = useRef(null)
  const controls = useRef({})
  const [error, setError] = useState('')
  const [status, setStatus] = useState('Preparing camera and microphone…')
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)
  const [joined, setJoined] = useState(false)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let disposed = false, admitted = false, initiator = false
    let stream, peer, socket, renewal, connectionTimer
    let candidates = [], signals = Promise.resolve()
    const clearPeer = () => {
      clearTimeout(connectionTimer)
      connectionTimer = undefined
      if (peer) { peer.onconnectionstatechange = null; peer.onicecandidate = null; peer.close(); peer = null }
      candidates = []
      if (remote.current) remote.current.srcObject = null
    }
    const stop = message => {
      if (disposed) return
      admitted = false; setJoined(false); setError(message)
      clearInterval(renewal); clearPeer(); socket?.disconnect()
      stream?.getTracks().forEach(track => track.stop()); controls.current = {}
      setStatus('Consultation connection ended')
    }
    const buildPeer = iceServers => {
      clearPeer()
      const next = new RTCPeerConnection({ iceServers })
      peer = next
      stream.getTracks().forEach(track => next.addTrack(track, stream))
      next.ontrack = event => { if (peer === next && remote.current) remote.current.srcObject = event.streams[0] || new MediaStream([event.track]) }
      next.onicecandidate = event => { if (peer === next && admitted && socket.connected && event.candidate) socket.emit('webrtc:ice-candidate', event.candidate.toJSON()) }
      next.onconnectionstatechange = () => {
        if (disposed || peer !== next) return
        if (next.connectionState === 'connected') {
          clearTimeout(connectionTimer)
          connectionTimer = undefined
        }
        setStatus(next.connectionState === 'connected' ? 'Connected to your consultation partner' : `Connection: ${next.connectionState}`)
        if (next.connectionState === 'failed') stop('Video connection failed. Retry the connection; restricted networks may require a configured TURN relay.')
      }
    }
    const watchConnection = target => {
      clearTimeout(connectionTimer)
      connectionTimer = setTimeout(() => {
        if (peer === target && target.connectionState !== 'connected') stop('The devices joined the room, but audio and video could not connect. Retry on both devices.')
      }, 25000)
    }
    // SDP and ICE operations must retain their peer generation and run in order.
    const queue = fn => (...args) => {
      const target = peer
      signals = signals.then(async () => { if (target && target === peer && admitted) await fn(target, ...args) }).catch(e => { if (!disposed && target === peer) stop(e.message) })
    }
    const start = async () => {
      const config = await getJson(`/consults/${id}`)
      if (disposed) return
      setError(''); setJoined(false); setMuted(false); setCameraOff(false); setStatus('Preparing camera and microphone…'); setMessages(config.messages)
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost and a supported browser.')
      try { stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }) }
      catch (e) { throw new Error(e.name === 'NotAllowedError' ? 'Camera or microphone permission was denied. Allow access in your browser, then retry.' : 'Camera or microphone is unavailable. Check your devices, then retry.', { cause: e }) }
      if (disposed) { stream.getTracks().forEach(track => track.stop()); return }
      local.current.srcObject = stream
      socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
        withCredentials: true, autoConnect: false,
        // Keep session cookies same-origin when signalling uses an HTTP reverse proxy.
        ...(import.meta.env.VITE_SOCKET_TRANSPORT === 'polling' ? { transports: ['polling'], upgrade: false } : {}),
      })
      const offer = queue(async target => {
        if (!initiator || target.signalingState !== 'stable') return
        watchConnection(target)
        await target.setLocalDescription(await target.createOffer())
        if (target === peer && admitted && socket.connected) socket.emit('webrtc:offer', target.localDescription.toJSON())
      })
      socket.on('connect', async () => {
        try {
          admitted = false; setJoined(false); buildPeer(config.iceServers)
          const { token } = await postJson(`/consults/${id}/token`, {})
          if (disposed || !socket.connected) return
          const result = await socket.timeout(10000).emitWithAck('join', { appointmentId: id, token })
          if (result.error) throw new Error(result.error)
          if (disposed || !socket.connected) return
          admitted = true; initiator = result.initiator; setJoined(true); setError(''); setStatus('Waiting for the other participant…')
        } catch (e) { stop(e.message || 'Unable to join consultation. Retry the connection.') }
      })
      socket.on('disconnect', () => {
        admitted = false; clearPeer()
        if (!disposed) { setJoined(false); setStatus('Connection interrupted. Reconnecting…') }
      })
      socket.on('connect_error', e => stop(e.message || 'Unable to connect. Retry the connection.'))
      socket.on('session-error', stop)
      socket.on('peer-joined', offer)
      socket.on('peer-left', () => {
        if (!disposed && admitted) { initiator = true; buildPeer(config.iceServers); setStatus('The other participant left the call') }
      })
      const drain = async target => { while (candidates.length && target === peer) await target.addIceCandidate(candidates.shift()) }
      socket.on('webrtc:offer', queue(async (target, description) => {
        watchConnection(target)
        await target.setRemoteDescription(description); await drain(target)
        await target.setLocalDescription(await target.createAnswer())
        if (target === peer && admitted && socket.connected) socket.emit('webrtc:answer', target.localDescription.toJSON())
      }))
      socket.on('webrtc:answer', queue(async (target, description) => { await target.setRemoteDescription(description); await drain(target) }))
      socket.on('webrtc:ice-candidate', queue(async (target, candidate) => {
        if (target.remoteDescription) await target.addIceCandidate(candidate)
        else if (candidates.length < 256) candidates.push(candidate)
      }))
      socket.on('chat', message => setMessages(previous => [...previous.filter(item => item.id !== message.id), message].slice(-500)))
      renewal = setInterval(async () => {
        if (!admitted || !socket.connected || disposed) return
        try {
          const { token } = await postJson(`/consults/${id}/token`, {})
          if (!admitted || !socket.connected || disposed) return
          const result = await socket.timeout(10000).emitWithAck('consult:renew', token)
          if (result.error) throw new Error(result.error)
        } catch { stop('Consultation authorization expired. Retry to sign in to the room again.') }
      }, 240000)
      controls.current = { stream, socket }
      socket.connect()
    }
    start().catch(e => stop(e.message))
    return () => { disposed = true; clearInterval(renewal); socket?.disconnect(); clearPeer(); stream?.getTracks().forEach(track => track.stop()); controls.current = {} }
  }, [id, retry])
  const toggle = kind => {
    const tracks = kind === 'audio' ? controls.current.stream?.getAudioTracks() : controls.current.stream?.getVideoTracks()
    tracks?.forEach(t => { t.enabled = !t.enabled })
    if (kind === 'audio') setMuted(v => !v); else setCameraOff(v => !v)
  }
  const leave = async complete => {
    if (complete) { const result = await action(`/appointments/${id}/complete`, {}); if (!result) return }
    navigate(`/${currentUser.role}/appointments`)
  }
  return <div className="space-y-5 p-2"><h1 className="text-2xl font-semibold text-nexora-text">Video consultation</h1><p className="text-nexora-muted" role="status">{status}</p>{error && <Alert tone="error">{error}<Button className="ml-3" variant="secondary" onClick={() => setRetry(value => value + 1)}>Retry connection</Button></Alert>}<div className="grid gap-5 lg:grid-cols-[2fr_1fr]"><Card><video ref={remote} autoPlay playsInline className="aspect-video w-full rounded-xl bg-black" aria-label="Other participant video" /><video ref={local} autoPlay muted playsInline className="mt-3 aspect-video w-40 rounded-xl bg-black" aria-label="Your camera" /><div className="mt-4 flex flex-wrap gap-3"><Button variant="secondary" disabled={!joined} onClick={() => toggle('audio')}>{muted ? 'Unmute' : 'Mute'}</Button><Button variant="secondary" disabled={!joined} onClick={() => toggle('video')}>{cameraOff ? 'Camera on' : 'Camera off'}</Button><Button variant="danger" onClick={() => leave(false)}>Leave call</Button>{currentUser?.role === 'doctor' && <Button onClick={() => leave(true)}>Complete consultation</Button>}</div></Card><Card><h2 className="text-lg text-nexora-text">Consultation chat</h2><div className="my-4 h-80 space-y-3 overflow-auto" aria-live="polite">{messages.map(m => <div key={m.id} className="rounded-lg bg-nexora-surface p-3"><p className="text-xs text-nexora-cyan">{m.name}</p><p className="break-words text-sm text-nexora-text">{m.text}</p></div>)}</div><form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (joined && draft.trim()) { controls.current.socket?.emit('chat', draft); setDraft('') } }}><input aria-label="Chat message" maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-nexora-surface p-2 text-nexora-text" /><Button type="submit" disabled={!joined || !draft.trim()}>Send</Button></form></Card></div><ConsultationFiles appointmentId={id} /></div>
}
