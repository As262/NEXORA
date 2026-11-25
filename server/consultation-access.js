import jwt from 'jsonwebtoken'
import { createHash } from 'node:crypto'

const sessionDigest = token => createHash('sha256').update(token || '').digest('hex')
export function createConsultationToken(user, appointment, sessionToken) {
  const token = jwt.sign({ appointmentId: appointment.id, version: appointment.version || 0, sessionDigest: sessionDigest(sessionToken) }, process.env.JWT_SECRET, { subject: user.id, issuer: 'nexora', audience: 'nexora-consultation', algorithm: 'HS256', expiresIn: '5m' })
  return { token, expiresAt: new Date(jwt.decode(token).exp * 1000).toISOString() }
}
export function verifyConsultationToken(token, user, appointment, sessionToken) {
  const claims = jwt.verify(token, process.env.JWT_SECRET, { issuer: 'nexora', audience: 'nexora-consultation', algorithms: ['HS256'] })
  if (claims.sub !== user.id || claims.appointmentId !== appointment.id || claims.version !== (appointment.version || 0) || claims.sessionDigest !== sessionDigest(sessionToken)) throw new Error('Consultation authorization changed. Rejoin the room.')
  return claims
}

export function consultationTransportDiagnostics() {
  const urls = (process.env.TURN_URL || '').split(',').map(value => value.trim()).filter(Boolean)
  const validUrls = urls.length > 0 && urls.every(value => /^turns?:[^\s/?@]+(?:\?transport=(?:udp|tcp))?$/.test(value))
  return { turnUrlPresent: urls.length > 0, turnUsernamePresent: Boolean(process.env.TURN_USERNAME), turnCredentialPresent: Boolean(process.env.TURN_CREDENTIAL), relayConfigured: validUrls && Boolean(process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL) }
}
export function consultationIceServers() {
  const servers = [{ urls: 'stun:stun.l.google.com:19302' }]
  if (consultationTransportDiagnostics().relayConfigured) servers.push({ urls: process.env.TURN_URL.split(',').map(value => value.trim()).filter(Boolean), username: process.env.TURN_USERNAME, credential: process.env.TURN_CREDENTIAL })
  return servers
}

export async function consultationTransport(env = process.env, request = fetch) {
  const transport = consultationTransportDiagnostics()
  const iceServers = consultationIceServers()
  const { CLOUDFLARE_TURN_KEY_ID: keyId, CLOUDFLARE_TURN_API_TOKEN: token } = env
  if (transport.relayConfigured || !keyId || !token) return { iceServers, transport }

  try {
    const response = await request(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 7200 }),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    if (!response.ok) throw new Error('TURN credential request failed')
    const payload = await response.json()
    const relays = payload.iceServers.flatMap(server => {
      const urls = [server.urls].flat().filter(url => typeof url === 'string' && /^turns?:turn\.cloudflare\.com:(?:80|443|3478|5349)(?:\?transport=(?:udp|tcp))?$/.test(url))
      return urls.length && typeof server.username === 'string' && server.username && typeof server.credential === 'string' && server.credential
        ? [{ urls, username: server.username, credential: server.credential }]
        : []
    })
    if (!relays.length) throw new Error('TURN credentials missing')
    return { iceServers: [...iceServers, ...relays], transport: { ...transport, relayConfigured: true } }
  } catch {
    console.warn('Cloudflare TURN credential generation is unavailable.')
    return { iceServers, transport }
  }
}
