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
