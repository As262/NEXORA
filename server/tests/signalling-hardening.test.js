import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { io as connectSocket } from 'socket.io-client'
import jwt from 'jsonwebtoken'
import { attachSignalling } from '../signalling.js'
import { consultationOpen } from '../scheduling.js'
import { createConsultationToken, verifyConsultationToken, consultationIceServers, consultationTransportDiagnostics, consultationTransport } from '../consultation-access.js'

process.env.JWT_SECRET = 'signalling-test-session-secret-longer-than-32'

test('Cloudflare TURN returns only short-lived relay credentials to the client', async () => {
  const env = { CLOUDFLARE_TURN_KEY_ID: 'test-key', CLOUDFLARE_TURN_API_TOKEN: 'server-only-token' }
  const result = await consultationTransport(env, async (url, options) => {
    assert.equal(url, 'https://rtc.live.cloudflare.com/v1/turn/keys/test-key/credentials/generate-ice-servers')
    assert.equal(options.headers.Authorization, 'Bearer server-only-token')
    assert.equal(JSON.parse(options.body).ttl, 7200)
    return Response.json({ iceServers: [{ urls: ['turns:turn.cloudflare.com:443?transport=tcp', 'turn:turn.cloudflare.com:53'], username: 'relay-user', credential: 'relay-password' }] }, { status: 201 })
  })
  assert.equal(result.transport.relayConfigured, true)
  assert.deepEqual(result.iceServers[1], { urls: ['turns:turn.cloudflare.com:443?transport=tcp'], username: 'relay-user', credential: 'relay-password' })
  assert.doesNotMatch(JSON.stringify(result), /server-only-token/)
})

const activeAppointment = () => ({ id: 'appointment', patientId: 'patient', doctorId: 'doctor-profile', active: true, status: 'confirmed', mode: 'HD video consultation', startAt: new Date(Date.now() - 60000), endAt: new Date(Date.now() + 29 * 60000) })
async function fixture(t) {
  const state = { appointment: activeAppointment(), approved: true, disabled: false }
  const users = { patient: { id: 'patient', role: 'patient' }, doctor: { id: 'doctor', role: 'doctor', doctorId: 'doctor-profile' }, admin: { id: 'patient', role: 'admin' } }
  const db = { collection: name => ({
    findOne: async query => name === 'appointments' ? (query.id === state.appointment.id ? state.appointment : null)
      : name === 'doctors' ? (state.approved ? { id: 'doctor-profile' } : null)
        : name === 'users' ? (state.disabled ? null : users.doctor) : null,
    insertOne: async () => ({}),
  }) }
  const server = createServer()
  const io = attachSignalling(server, { db, encryption: { encrypt: value => value }, authenticateSession: async token => {
    if (!users[token] || (token === 'doctor' && state.disabled)) throw new Error('Session revoked')
    return users[token]
  } })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const sockets = []
  t.after(async () => { sockets.forEach(s => s.disconnect()); await new Promise(resolve => io.close(resolve)) })
  const connect = (token, transport = 'websocket') => new Promise((resolve, reject) => {
    const socket = connectSocket(`http://127.0.0.1:${server.address().port}`, { transports: [transport], upgrade: false, reconnection: false, extraHeaders: { Cookie: `nexora_session=${token}` } })
    sockets.push(socket)
    socket.testUser = token
    socket.once('connect', () => resolve(socket)); socket.once('connect_error', reject)
  })
  const token = socket => createConsultationToken(users[socket.testUser], state.appointment, socket.testUser).token
  return { state, connect, token, join: socket => socket.timeout(3000).emitWithAck('join', { appointmentId: 'appointment', token: token(socket) }) }
}

test('HTTP polling authenticates both participants and relays WebRTC signalling', { timeout: 15000 }, async t => {
  const f = await fixture(t)
  const p = await f.connect('patient', 'polling'), d = await f.connect('doctor', 'polling')
  assert.equal((await f.join(p)).ok, true)
  assert.equal((await f.join(d)).ok, true)
  const received = new Promise(resolve => d.once('webrtc:offer', resolve))
  p.emit('webrtc:offer', { type: 'offer', sdp: 'v=0\r\n' })
  assert.deepEqual(await received, { type: 'offer', sdp: 'v=0\r\n' })
})

test('consultation window boundaries use UTC instants and reject closed, in-person, invalid appointments', () => {
  const a = activeAppointment()
  const opening = a.startAt.getTime() - 15 * 60000
  const closing = a.endAt.getTime() + 30 * 60000
  assert.equal(consultationOpen(a, new Date(opening)), true)
  assert.equal(consultationOpen(a, new Date(opening - 1)), false)
  assert.equal(consultationOpen(a, new Date(closing)), true)
  assert.equal(consultationOpen(a, new Date(closing + 1)), false)
  for (const change of [{ active: false }, { mode: 'In-person examination' }, { startAt: 'bad date' }, { endAt: 'bad date' }]) assert.equal(consultationOpen({ ...a, ...change }), false)
})

test('room tokens cannot cross sessions or survive appointment changes and support renewal', { timeout: 15000 }, async t => {
  const f = await fixture(t)
  const p = await f.connect('patient'), d = await f.connect('doctor')
  assert.ok((await p.timeout(3000).emitWithAck('join', 'appointment')).error)
  assert.ok((await d.timeout(3000).emitWithAck('join', { appointmentId: 'appointment', token: f.token(p) })).error)
  const old = f.token(p)
  f.state.appointment.version = 1
  assert.ok((await p.timeout(3000).emitWithAck('join', { appointmentId: 'appointment', token: old })).error)
  assert.equal((await f.join(p)).ok, true)
  assert.equal((await p.timeout(3000).emitWithAck('consult:renew', f.token(p))).ok, true)
})

test('room token expires, is audience-isolated and rejects another login of the same user', () => {
  const user = { id: 'patient' }, appointment = activeAppointment()
  const { token } = createConsultationToken(user, appointment, 'session-one')
  assert.equal(verifyConsultationToken(token, user, appointment, 'session-one').sub, user.id)
  assert.throws(() => verifyConsultationToken(token, user, appointment, 'session-two'))
  const claims = jwt.decode(token)
  const expired = jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 1 }, process.env.JWT_SECRET)
  assert.throws(() => verifyConsultationToken(expired, user, appointment, 'session-one'))
  const wrongAudience = jwt.sign({ ...claims, aud: 'nexora-web' }, process.env.JWT_SECRET)
  assert.throws(() => verifyConsultationToken(wrongAudience, user, appointment, 'session-one'))
})

test('signalling rejects role mismatch, in-person, future, suspended and disabled clinician access', { timeout: 15000 }, async t => {
  const f = await fixture(t)
  assert.ok((await f.join(await f.connect('admin'))).error)
  const patient = await f.connect('patient')
  f.state.appointment.mode = 'In-person examination'
  assert.ok((await f.join(patient)).error)
  f.state.appointment = { ...activeAppointment(), startAt: new Date(Date.now() + 86400000) }
  assert.ok((await f.join(patient)).error)
  f.state.appointment = activeAppointment(); f.state.approved = false
  assert.ok((await f.join(patient)).error)
  f.state.approved = true; f.state.disabled = true
  assert.ok((await f.join(patient)).error)
})

test('concurrent duplicate socket admission allows only one tab per account', { timeout: 15000 }, async t => {
  const f = await fixture(t)
  const [p1, p2, doctor] = await Promise.all([f.connect('patient'), f.connect('patient'), f.connect('doctor')])
  const results = await Promise.all([f.join(p1), f.join(p2), f.join(doctor)])
  assert.equal(results.filter(r => r.ok).length, 2)
  assert.equal(results.filter(r => r.error).length, 1)
})

test('joined socket is revoked before relaying messages after appointment closes', { timeout: 15000 }, async t => {
  const f = await fixture(t)
  const patient = await f.connect('patient')
  assert.equal((await f.join(patient)).ok, true)
  f.state.appointment.active = false
  const revoked = new Promise(resolve => patient.once('session-error', resolve))
  const disconnected = new Promise(resolve => patient.once('disconnect', resolve))
  patient.emit('chat', 'must not be delivered')
  assert.match(await revoked, /unavailable/)
  await disconnected
  assert.equal(patient.connected, false)
})

test('malformed SDP is not relayed and documented room event names are emitted', { timeout: 15000 }, async t => {
  const f = await fixture(t), p = await f.connect('patient'), d = await f.connect('doctor')
  assert.equal((await f.join(p)).ok, true)
  const joined = new Promise(resolve => p.once('consult:joined', resolve))
  assert.equal((await f.join(d)).ok, true)
  assert.equal((await joined).appointmentId, 'appointment')
  const received = new Promise(resolve => d.once('webrtc:offer', resolve))
  p.emit('webrtc:offer', { type: 'answer', sdp: 'wrong-type' })
  p.emit('webrtc:offer', { type: 'offer', sdp: 'valid-test-offer' })
  assert.equal((await received).sdp, 'valid-test-offer')
})

test('TURN diagnostics do not disclose credentials and invalid relay config is excluded', () => {
  const previous = [process.env.TURN_URL, process.env.TURN_USERNAME, process.env.TURN_CREDENTIAL]
  try {
    process.env.TURN_URL = 'turn:relay.example:3478?transport=udp,turns:relay.example:5349?transport=tcp'
    process.env.TURN_USERNAME = 'private-user'; process.env.TURN_CREDENTIAL = 'private-credential'
    assert.equal(consultationTransportDiagnostics().relayConfigured, true)
    assert.equal(consultationIceServers()[1].urls.length, 2)
    assert.ok(!JSON.stringify(consultationTransportDiagnostics()).includes('private'))
    process.env.TURN_URL = 'https://invalid.example'
    assert.equal(consultationTransportDiagnostics().relayConfigured, false)
    assert.equal(consultationIceServers().length, 1)
  } finally {
    for (const [index, name] of ['TURN_URL', 'TURN_USERNAME', 'TURN_CREDENTIAL'].entries()) {
      if (previous[index] === undefined) delete process.env[name]; else process.env[name] = previous[index]
    }
  }
})
