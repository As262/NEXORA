import { Server } from 'socket.io'
import { randomUUID } from 'node:crypto'
import { consultationOpen } from './scheduling.js'
import { verifyConsultationToken } from './consultation-access.js'
export function attachSignalling(server, { db, authenticateSession, encryption }) {
  const io = new Server(server, { cors: { origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173', credentials: true }, maxHttpBufferSize: 64000 })
  // This service runs as one signalling instance. Serialize admission across
  // sockets so simultaneous joins cannot bypass the two-person room limit.
  let admissions = Promise.resolve()
  async function authorize(socket, id, roomToken = socket.data.roomToken) {
    const user = await authenticateSession(socket.data.token)
    const a = await db.collection('appointments').findOne({ id })
    const owns = a && ((user.role === 'patient' && a.patientId === user.id) || (user.role === 'doctor' && a.doctorId === user.doctorId))
    if (!owns || !consultationOpen(a)) throw new Error('Consultation is unavailable. Video opens 15 minutes before the appointment and closes 30 minutes after it ends.')
    verifyConsultationToken(roomToken, user, a, socket.data.token)
    const [doctor, account] = await Promise.all([
      db.collection('doctors').findOne({ id: a.doctorId, approved: true }),
      db.collection('users').findOne({ doctorId: a.doctorId, role: 'doctor', disabled: { $ne: true } }),
    ])
    if (!doctor || !account) throw new Error('The clinician is not available for this consultation.')
    socket.data.user = user
    return { user, appointment: a }
  }
  function revoke(socket, message) {
    socket.emit('session-error', message)
    socket.disconnect(true)
  }
  io.use(async (socket, next) => {
    try {
      if (socket.handshake.headers.origin && socket.handshake.headers.origin !== (process.env.FRONTEND_ORIGIN || 'http://localhost:5173')) throw new Error('Origin denied')
      const cookies = Object.fromEntries((socket.handshake.headers.cookie || '').split(';').filter(v => v.includes('=')).map(v => v.trim().split('=')))
      socket.data.user = await authenticateSession(cookies.nexora_session)
      socket.data.token = cookies.nexora_session
      next()
    } catch { next(new Error('Please sign in.')) }
  })
  io.on('connection', socket => {
    let windowStart = Date.now(), eventCount = 0
    const permit = () => {
      if (Date.now() - windowStart >= 10000) { windowStart = Date.now(); eventCount = 0 }
      if (++eventCount > 240) { revoke(socket, 'Too many consultation events. Rejoin after a short pause.'); return false }
      return true
    }
    socket.on('join', (request, callback) => {
      const ack = typeof callback === 'function' ? callback : () => {}
      if (!permit()) return
      admissions = admissions.then(async () => {
      try {
        const { appointmentId: id, token } = request || {}
        if (typeof id !== 'string' || id.length > 150 || typeof token !== 'string' || token.length > 4096) return ack({ error: 'A valid consultation token is required.' })
        const { user } = await authorize(socket, id, token)
        if (!socket.connected) return
        const room = `consult:${id}`
        const members = await io.in(room).fetchSockets()
        if (members.length >= 2 || members.some(m => m.data.user.id === user.id)) return ack({ error: 'Room full or already joined in another tab.' })
        if (socket.data.room) { socket.to(socket.data.room).emit('peer-left'); await socket.leave(socket.data.room) }
        socket.data.room = room
        socket.data.appointmentId = id
        socket.data.roomToken = token
        await socket.join(room)
        ack({ ok: true, initiator: members.length === 0 })
        socket.to(room).emit('peer-joined')
        io.to(room).emit('consult:joined', { appointmentId: id, userId: user.id })
      } catch (error) { ack({ error: error.message || 'Unable to join consultation.' }) }
      }).catch(() => ack({ error: 'Unable to join consultation.' }))
    })
    socket.on('consult:renew', async (token, callback) => {
      const ack = typeof callback === 'function' ? callback : () => {}
      if (!permit()) return
      try {
        if (!socket.data.appointmentId || typeof token !== 'string' || token.length > 4096) throw new Error('Invalid consultation renewal.')
        await authorize(socket, socket.data.appointmentId, token)
        socket.data.roomToken = token
        ack({ ok: true })
      } catch { ack({ error: 'Consultation authorization expired. Rejoin the room.' }); revoke(socket, 'Consultation authorization expired. Rejoin the room.') }
    })
    for (const event of ['webrtc:offer', 'webrtc:answer', 'webrtc:ice-candidate', 'chat']) socket.on(event, async payload => {
      try {
        if (!permit()) return
        if (!socket.data.room || !socket.data.appointmentId) return
        const room = socket.data.room, appointmentId = socket.data.appointmentId
        const { user, appointment: a } = await authorize(socket, appointmentId)
        // A room switch can finish while database authorization is pending.
        if (!socket.connected || socket.data.room !== room || socket.data.appointmentId !== appointmentId) return
        if (event === 'chat') {
          if (typeof payload !== 'string' || !payload.trim() || payload.length > 2000) return
          const message = { id: randomUUID(), appointmentId: a.id, name: user.name, createdAt: new Date() }
          await db.collection('messages').insertOne({ ...message, encrypted: encryption.encrypt(payload.trim()) })
          io.to(room).emit('chat', { ...message, text: payload.trim() })
        } else {
          if (event === 'webrtc:ice-candidate') {
            if (!payload || typeof payload.candidate !== 'string' || payload.candidate.length > 4096 || (payload.sdpMid != null && typeof payload.sdpMid !== 'string') || (payload.sdpMLineIndex != null && (!Number.isInteger(payload.sdpMLineIndex) || payload.sdpMLineIndex < 0))) return
          } else if (!payload || payload.type !== event.slice(7) || typeof payload.sdp !== 'string' || !payload.sdp || payload.sdp.length > 48000) return
          socket.to(room).emit(event, payload)
        }
      } catch (error) { revoke(socket, error.message || 'Session expired. Please sign in again.') }
    })
    const recheck = setInterval(() => {
      if (socket.data.appointmentId) authorize(socket, socket.data.appointmentId).catch(error => revoke(socket, error.message))
    }, 15000)
    recheck.unref()
    socket.on('disconnect', () => clearInterval(recheck))
    socket.on('disconnecting', () => { if (socket.data.room) socket.to(socket.data.room).emit('peer-left') })
  })
  return io
}
