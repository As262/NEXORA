import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import request from 'supertest'
import { createServer } from 'node:http'
import { io as socketClient } from 'socket.io-client'
import { createApp } from '../app.js'
import { initializeDatabase } from '../seed.js'
import { vault } from '../security.js'
import { slotsForDate, consultationOpen } from '../scheduling.js'
import { attachSignalling } from '../signalling.js'

process.env.JWT_SECRET = 'test-session-secret-with-more-than-32-characters'
process.env.ENCRYPTION_KEY = 'test-encryption-key-with-more-than-32-characters'
process.env.SEED_DEMO = 'true'
process.env.PAYMENT_MODE = 'demo'
let mongo, client, db, app, server, sockets, port, mail
let patient, doctor, admin, stranger, appointment, slot, otherSlot, rx
const encryption = vault(process.env.ENCRYPTION_KEY)
const cookie = agent => agent
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(mongo.getUri())
  db = client.db('test')
  await initializeDatabase(db, encryption)
  const result = createApp({ db, encryption, googleVerifier: async token => {
    if (token === 'invalid') throw new Error('invalid')
    return { sub: 'google-test-123', email: 'google@example.com', name: 'Google Patient', email_verified: token !== 'unverified' }
  }, mailer: { sendMail: async value => { mail = value } } })
  app = result.app
  server = createServer(app)
  sockets = attachSignalling(server, { db, authenticateSession: result.authenticateSession, encryption })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  port = server.address().port
  patient = request.agent(app); doctor = request.agent(app); admin = request.agent(app); stranger = request.agent(app)
}, { timeout: 180000 })
after(async () => { await sockets?.close(); await new Promise(resolve => server?.close(resolve)); await client?.close(); await mongo?.stop() })

test('health uses MongoDB, unauthenticated access denied, malformed API rejected', async () => {
  const health = await request(app).get('/api/health').expect(200)
  assert.equal(health.body.database, 'mongodb')
  await request(app).get('/api/v1/workspace').expect(401)
  await request(app).post('/api/v1/auth/login').send({ identifier: { $ne: null }, password: 'bad' }).expect(400)
  await request(app).post('/api/v1/auth/login').set('Origin', 'https://evil.example').send({}).expect(403)
})
test('seed credentials authenticate all roles, password hashes never leave server', async () => {
  for (const [agent, identifier, password, role] of [[patient, 'NX-PAT-892401', 'NexoraPatient2026!', 'patient'], [doctor, 'NX-DOC-890214', 'NexoraDoctor2026!', 'doctor'], [admin, 'NX-ADM-0001', 'NexoraAdmin2026!', 'admin']]) {
    const result = await agent.post('/api/v1/auth/login').send({ identifier, password }).expect(200)
    assert.equal(result.body.user.role, role)
    assert.equal(result.body.user.passwordHash, undefined)
    assert.match(result.headers['set-cookie'][0], /HttpOnly/)
    assert.equal((await agent.get('/api/v1/auth/me').expect(200)).body.user.role, role)
  }
  await request(app).post('/api/v1/auth/login').send({ identifier: 'NX-ADM-0001', password: 'wrong-password' }).expect(401)
})
test('patient registration ignores attempted role escalation and persists', async () => {
  const result = await stranger.post('/api/v1/auth/register').send({ firstName: 'Other', lastName: 'Patient', email: 'other@example.com', password: 'StrongPassword123!', role: 'admin' }).expect(200)
  assert.equal(result.body.user.role, 'patient')
  const user = await db.collection('users').findOne({ email: 'other@example.com' })
  assert.notEqual(user.passwordHash, 'StrongPassword123!')
  await request(app).post('/api/v1/auth/register').send({ firstName: 'Other', lastName: 'Patient', email: 'other@example.com', password: 'StrongPassword123!' }).expect(409)
  const workspace = await stranger.get('/api/v1/workspace').expect(200)
  assert.equal(workspace.body.records.length, 0)
  assert.equal(workspace.body.prescriptions.length, 0)
  assert.equal(workspace.body.patient.email, 'other@example.com')
})
test('Google credentials are verified, new account is patient, existing role retained', async () => {
  await request(app).post('/api/v1/auth/google').send({ credential: 'invalid' }).expect(401)
  await request(app).post('/api/v1/auth/google').send({ credential: 'unverified' }).expect(401)
  const googleAgent = request.agent(app)
  const result = await googleAgent.post('/api/v1/auth/google').send({ credential: 'valid', role: 'admin' }).expect(200)
  assert.equal(result.body.user.role, 'patient')
  const again = await googleAgent.post('/api/v1/auth/google').send({ credential: 'valid' }).expect(200)
  assert.equal(again.body.user.id, result.body.user.id)
  await admin.patch(`/api/v1/admin/users/${result.body.user.id}`).send({ role: 'doctor', doctorId: 'dr-julian-okafor' }).expect(200)
  await googleAgent.get('/api/v1/auth/me').expect(401)
  const assigned = await googleAgent.post('/api/v1/auth/google').send({ credential: 'valid', role: 'admin' }).expect(200)
  assert.equal(assigned.body.user.role, 'doctor')
})
test('slots are future UTC instants in IST and enforce availability', async () => {
  const list = await patient.get('/api/v1/doctors').expect(200)
  const d = list.body.doctors.find(d => d.id === 'dr-elena-rostova')
  const date = Object.keys(d.slots)[0]
  const result = await patient.get(`/api/v1/doctors/${d.id}/slots?date=${date}`).expect(200)
  slot = result.body.slots[0]; otherSlot = result.body.slots[1]
  assert.ok(new Date(slot.startAt) > new Date())
  assert.equal(result.body.timezone, 'Asia/Kolkata')
  assert.equal(slotsForDate(d, '2020-01-01').length, 0)
  assert.equal(slotsForDate(d, '2026-02-31').length, 0)
  await patient.post('/api/v1/appointments').send({ doctorId: d.id, date, time: '03:17 AM', reason: 'test' }).expect(409)
})
test('concurrent booking yields exactly one success; clinical notes encrypted', async () => {
  const body = { doctorId: 'dr-elena-rostova', date: slot.date, time: slot.time, reason: 'Confidential consultation reason', intakeNotes: 'Private clinical notes', mode: 'video' }
  const results = await Promise.all([patient.post('/api/v1/appointments').send(body), stranger.post('/api/v1/appointments').send(body)])
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409])
  appointment = results.find(r => r.status === 201).body.appointment
  // Keep the subsequent clinical workflow on the seeded patient even if the stranger won.
  if (appointment.patientId !== 'NX-PAT-892401') { const temp = patient; patient = stranger; stranger = temp }
  const stored = await db.collection('appointments').findOne({ id: appointment.id })
  assert.ok(!JSON.stringify(stored).includes(body.reason))
  assert.equal(encryption.decrypt(stored.clinical).reason, body.reason)
  const workspace = await patient.get('/api/v1/workspace').expect(200)
  assert.equal(workspace.body.appointments[0].id, appointment.id)
  const hidden = await stranger.get('/api/v1/workspace').expect(200)
  assert.equal(hidden.body.appointments.length, 0)
})
test('roles and ownership protect prescriptions, consultations and appointments', async () => {
  await patient.post('/api/v1/prescriptions').send({}).expect(403)
  await doctor.post('/api/v1/appointments').send({}).expect(403)
  await patient.post('/api/v1/admin/users').send({}).expect(403)
  await stranger.patch(`/api/v1/appointments/${appointment.id}/cancel`).send({}).expect(404)
  await stranger.get(`/api/v1/consults/${appointment.id}`).expect(404)
  await patient.get(`/api/v1/consults/${appointment.id}`).expect(403)
  await doctor.patch(`/api/v1/appointments/${appointment.id}/complete`).send({}).expect(409)
  // Move only this isolated fixture inside the join window; production never bypasses it.
  await db.collection('appointments').updateOne({ id: appointment.id }, { $set: { startAt: new Date(Date.now() - 60000), endAt: new Date(Date.now() + 29 * 60000) } })
  await patient.get(`/api/v1/consults/${appointment.id}`).expect(200)
  const result = await doctor.post('/api/v1/prescriptions').send({ appointmentId: appointment.id, medication: 'Test medication', dose: 'One tablet daily', instructions: ['Take with water'] }).expect(201)
  rx = result.body.prescription
  const workspace = await patient.get('/api/v1/workspace').expect(200)
  assert.ok(workspace.body.prescriptions.some(p => p.id === rx.id))
  const pdf = await patient.get(`/api/v1/prescriptions/${rx.id}/pdf`).expect(200)
  assert.match(pdf.headers['content-type'], /application\/pdf/)
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF')
  await stranger.get(`/api/v1/prescriptions/${rx.id}/pdf`).expect(404)
})
test('private record upload encrypts attached bytes and blocks other patients', async () => {
  const result = await patient.post('/api/v1/records').send({ title: 'My report', summary: 'Private lab findings', file: { name: 'report.pdf', type: 'application/pdf', data: Buffer.from('%PDF-test').toString('base64') } }).expect(201)
  const stored = await db.collection('records').findOne({ id: result.body.record.id })
  assert.ok(!JSON.stringify(stored).includes('Private lab findings'))
  await patient.get(`/api/v1/records/${stored.id}/file`).expect(200)
  await stranger.get(`/api/v1/records/${stored.id}/file`).expect(404)
  await patient.post('/api/v1/records').send({ title: 'Bad file', summary: 'test', file: { name: 'test.html', type: 'text/html', data: 'dGVzdA==' } }).expect(400)
  await patient.post('/api/v1/records').send({ title: 'Forged PDF', summary: 'test', file: { name: 'report.pdf', type: 'application/pdf', data: Buffer.from('<script>bad</script>').toString('base64') } }).expect(400)
})
test('socket room authorization, signalling and encrypted live chat', async () => {
  const patientLogin = await patient.post('/api/v1/auth/login').send({ identifier: appointment.patientId, password: appointment.patientId === 'NX-PAT-892401' ? 'NexoraPatient2026!' : 'StrongPassword123!' }).expect(200)
  const doctorLogin = await doctor.post('/api/v1/auth/login').send({ identifier: 'NX-DOC-890214', password: 'NexoraDoctor2026!' }).expect(200)
  const connect = headers => new Promise((resolve, reject) => {
    const socket = socketClient(`http://127.0.0.1:${port}`, { extraHeaders: { Cookie: headers['set-cookie'][0].split(';')[0] }, transports: ['websocket'], reconnection: false })
    socket.once('connect', () => resolve(socket)); socket.once('connect_error', reject)
  })
  const p = await connect(patientLogin.headers), d = await connect(doctorLogin.headers)
  try {
    const pToken = (await patient.post(`/api/v1/consults/${appointment.id}/token`).send({}).expect(200)).body.token
    const dToken = (await doctor.post(`/api/v1/consults/${appointment.id}/token`).send({}).expect(200)).body.token
    const join = (s, id) => new Promise(resolve => s.emit('join', { appointmentId: id, token: s === p ? pToken : dToken }, resolve))
    assert.ok((await join(p, 'not-owned')).error)
    assert.equal((await join(p, appointment.id)).ok, true)
    assert.equal((await join(d, appointment.id)).ok, true)
    const offer = new Promise(resolve => d.once('webrtc:offer', resolve))
    p.emit('webrtc:offer', { type: 'offer', sdp: 'test-sdp' })
    assert.equal((await offer).sdp, 'test-sdp')
    const message = new Promise(resolve => d.once('chat', resolve))
    p.emit('chat', 'Private consultation message')
    assert.equal((await message).text, 'Private consultation message')
    assert.ok(!JSON.stringify(await db.collection('messages').findOne({ appointmentId: appointment.id })).includes('Private consultation message'))
  } finally { p.disconnect(); d.disconnect() }
}, { timeout: 15000 })
test('rescheduling preserves unique slots, cancellation releases slot and closes consult', async () => {
  await db.collection('appointments').updateOne({ id: appointment.id }, { $set: { startAt: new Date(slot.startAt), endAt: new Date(slot.endAt) } })
  await patient.patch(`/api/v1/appointments/${appointment.id}/reschedule`).send({ date: otherSlot.date, time: otherSlot.time, version: 0 }).expect(200)
  const result = await patient.get('/api/v1/workspace').expect(200)
  assert.equal(result.body.appointments[0].time, otherSlot.time)
  await patient.patch(`/api/v1/appointments/${appointment.id}/cancel`).send({}).expect(200)
  await patient.get(`/api/v1/consults/${appointment.id}`).expect(403)
  const open = await patient.get(`/api/v1/doctors/dr-elena-rostova/slots?date=${otherSlot.date}`).expect(200)
  assert.ok(open.body.slots.some(s => s.time === otherSlot.time))
})
test('profile updates and notifications persist; admin audit excludes clinical content', async () => {
  await patient.put('/api/v1/profile').send({ firstName: 'Updated', lastName: 'Patient', address: 'Private address' }).expect(200)
  const result = await patient.get('/api/v1/workspace').expect(200)
  assert.equal(result.body.patient.address, 'Private address')
  await patient.patch('/api/v1/notifications/all').send({}).expect(200)
  assert.ok((await patient.get('/api/v1/workspace')).body.notifications.every(n => n.read))
  const logs = (await admin.get('/api/v1/workspace').expect(200)).body
  assert.ok(logs.auditLogs.some(l => l.action === 'Booked appointment'))
  assert.equal(logs.records.length, 0)
  assert.ok(!JSON.stringify(logs.auditLogs).includes('Private address'))
})
test('reset tokens expire, work once, and revoke sessions; logout invalidates cookie', async () => {
  await request(app).post('/api/v1/auth/forgot-password').send({ email: 'other@example.com' }).expect(200)
  const token = /token=([a-f0-9]+)/.exec(mail.text)[1]
  await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'NewStrongPassword123!' }).expect(200)
  await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'NewStrongPassword123!' }).expect(400)
  await request(app).post('/api/v1/auth/login').send({ identifier: 'other@example.com', password: 'StrongPassword123!' }).expect(401)
  const agent = request.agent(app)
  const login = await agent.post('/api/v1/auth/login').send({ identifier: 'other@example.com', password: 'NewStrongPassword123!' }).expect(200)
  const oldCookie = cookie(login.headers['set-cookie'][0].split(';')[0])
  await agent.post('/api/v1/auth/logout').send({}).expect(200)
  await request(app).get('/api/v1/auth/me').set('Cookie', oldCookie).expect(401)
})
test('admin creates doctor, disables sessions, and can restore suspended doctor bookings', async () => {
  const created = await admin.post('/api/v1/admin/users').send({ role: 'doctor', name: 'Doctor Test', email: 'doctor-test@example.com', password: 'DoctorPassword123!', doctorId: 'dr-marcus-chen' }).expect(201)
  assert.equal(created.body.user.role, 'doctor')
  const account = request.agent(app)
  await account.post('/api/v1/auth/login').send({ identifier: created.body.user.id, password: 'DoctorPassword123!' }).expect(200)
  await account.get('/api/v1/workspace').expect(200)
  await admin.patch(`/api/v1/admin/users/${created.body.user.id}`).send({ disabled: true }).expect(200)
  await account.get('/api/v1/auth/me').expect(401)
  await admin.patch(`/api/v1/admin/users/${created.body.user.id}`).send({ disabled: false }).expect(200)
  await account.get('/api/v1/auth/me').expect(401)
  await admin.patch('/api/v1/admin/doctors/dr-marcus-chen').send({ approved: false }).expect(200)
  assert.ok(!(await admin.get('/api/v1/doctors')).body.doctors.some(d => d.id === 'dr-marcus-chen'))
  assert.ok((await admin.get('/api/v1/workspace')).body.doctors.some(d => d.id === 'dr-marcus-chen' && !d.approved))
  await admin.patch('/api/v1/admin/doctors/dr-marcus-chen').send({ approved: true }).expect(200)
  assert.ok((await admin.get('/api/v1/doctors')).body.doctors.some(d => d.id === 'dr-marcus-chen'))
})
test('doctor schedule validation rejects bad hours and overlaps and saves real weekly changes', async () => {
  const original = (await doctor.get('/api/v1/workspace')).body.availability
  const bad = structuredClone(original)
  bad[0].blocks = ['13:00 AM – 02:00 PM']
  await doctor.put('/api/v1/availability').send({ availability: bad }).expect(400)
  bad[0].blocks = ['09:00 AM – 11:00 AM', '10:00 AM – 12:00 PM']
  await doctor.put('/api/v1/availability').send({ availability: bad }).expect(400)
  bad[0].blocks = ['09:15 AM – 11:15 AM']
  await doctor.put('/api/v1/availability').send({ availability: bad }).expect(400)
  const updated = structuredClone(original)
  updated[0] = { ...updated[0], active: false }
  await doctor.put('/api/v1/availability').send({ availability: updated }).expect(200)
  assert.equal((await doctor.get('/api/v1/workspace')).body.availability[0].active, false)
  await doctor.put('/api/v1/availability').send({ availability: original }).expect(200)
  const patientRole = request.agent(app)
  await patientRole.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  await patientRole.put('/api/v1/availability').send({ availability: original }).expect(403)
})

test('admin role changes preserve account identity, require free profiles and revoke sessions', async () => {
  const account = request.agent(app)
  const signed = await account.post('/api/v1/auth/register').send({ firstName: 'Future', lastName: 'Doctor', email: 'future-doctor@example.com', password: 'StrongPassword123!', role: 'doctor' }).expect(200)
  const id = signed.body.user.id
  assert.equal(signed.body.user.role, 'patient')
  await account.patch(`/api/v1/admin/users/${id}`).send({ role: 'doctor', doctorId: 'dr-elena-rostova' }).expect(403)
  await admin.patch(`/api/v1/admin/users/${id}`).send({ role: 'admin' }).expect(400)
  await admin.patch(`/api/v1/admin/users/${id}`).send({ role: 'doctor', doctorId: 'missing' }).expect(400)
  await admin.patch(`/api/v1/admin/users/${id}`).send({ role: 'doctor', doctorId: 'dr-elena-rostova' }).expect(409)
  await admin.patch('/api/v1/admin/users/missing').send({ disabled: true }).expect(404)
  await admin.patch('/api/v1/admin/users/NX-ADM-0001').send({ role: 'patient' }).expect(400)
  const profiles = await db.collection('doctors').find().toArray()
  const claimed = await db.collection('users').distinct('doctorId')
  const profile = profiles.find(d => !claimed.includes(d.id))
  await admin.patch(`/api/v1/admin/users/${id}`).send({ role: 'doctor', doctorId: profile.id }).expect(200)
  await account.get('/api/v1/auth/me').expect(401)
  const login = await account.post('/api/v1/auth/login').send({ identifier: signed.body.user.email, password: 'StrongPassword123!' }).expect(200)
  assert.equal(login.body.user.id, id)
  assert.equal(login.body.user.role, 'doctor')
  assert.equal(login.body.user.doctorId, profile.id)
  await account.post('/api/v1/appointments').send({}).expect(403)
  await admin.patch(`/api/v1/admin/users/${id}`).send({ role: 'patient' }).expect(200)
  assert.equal((await db.collection('users').findOne({ id })).doctorId, undefined)
  await account.get('/api/v1/auth/me').expect(401)
})

test('reschedule CAS prevents lost updates and availability cannot remove booked slots', async () => {
  const account = request.agent(app)
  await account.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  const d = (await account.get('/api/v1/doctors')).body.doctors.find(d => d.id === 'dr-elena-rostova')
  const date = Object.keys(d.slots).find(day => d.slots[day].length >= 3)
  const booked = (await account.post('/api/v1/appointments').send({ doctorId: d.id, date, time: d.slots[date][0], reason: 'CAS test' }).expect(201)).body.appointment
  const changes = await Promise.all(d.slots[date].slice(1, 3).map(time => account.patch(`/api/v1/appointments/${booked.id}/reschedule`).send({ date, time, version: booked.version })))
  assert.deepEqual(changes.map(r => r.status).sort(), [200, 409])
  const winning = changes.find(r => r.status === 200).body.appointment
  assert.equal(winning.version, 1)
  await account.patch(`/api/v1/appointments/${booked.id}/reschedule`).send({ date, time: d.slots[date][0] }).expect(409)
  const original = (await doctor.get('/api/v1/workspace')).body.availability
  const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
  await doctor.put('/api/v1/availability').send({ availability: original.map(rule => rule.day === weekday ? { ...rule, active: false } : rule) }).expect(409)
  await admin.patch('/api/v1/admin/users/NX-DOC-890214').send({ role: 'patient' }).expect(409)
  const patientUser = await db.collection('users').findOne({ id: 'NX-PAT-892401' })
  const free = (await db.collection('doctors').find().toArray()).find(p => !['dr-elena-rostova', 'dr-julian-okafor', 'dr-marcus-chen'].includes(p.id))
  await admin.patch(`/api/v1/admin/users/${patientUser.id}`).send({ role: 'doctor', doctorId: free.id }).expect(409)
  await account.patch(`/api/v1/appointments/${booked.id}/cancel`).send({}).expect(200)
})

test('legacy off-grid intervals block overlapping doctor and patient bookings', async () => {
  const account = request.agent(app)
  await account.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  const d = await db.collection('doctors').findOne({ id: 'dr-elena-rostova' })
  const date = Object.keys((await account.get('/api/v1/doctors')).body.doctors.find(item => item.id === d.id).slots)[0]
  const target = slotsForDate(d, date)[0]
  const legacy = { id: 'legacy-off-grid', doctorId: d.id, patientId: 'legacy-patient', date, active: true, startAt: new Date(target.startAt.getTime() + 15 * 60000), endAt: new Date(target.endAt.getTime() + 15 * 60000) }
  await db.collection('appointments').insertOne(legacy)
  try {
    await account.post('/api/v1/appointments').send({ doctorId: d.id, date, time: target.time, reason: 'Overlap test' }).expect(409)
    const available = (await account.get(`/api/v1/doctors/${d.id}/slots?date=${date}`).expect(200)).body.slots
    assert.ok(!available.some(s => s.time === target.time))
    await db.collection('appointments').updateOne({ id: legacy.id }, { $set: { doctorId: 'different-doctor', patientId: 'NX-PAT-892401' } })
    await account.post('/api/v1/appointments').send({ doctorId: d.id, date, time: target.time, reason: 'Overlap test' }).expect(409)
  } finally { await db.collection('appointments').deleteOne({ id: legacy.id }) }
})

test('consultation window includes exact boundaries and excludes in-person and closed rooms', () => {
  const a = { active: true, status: 'confirmed', mode: 'HD video consultation', startAt: new Date('2030-01-01T04:30:00Z'), endAt: new Date('2030-01-01T05:00:00Z') }
  assert.equal(consultationOpen(a, new Date('2030-01-01T04:14:59.999Z')), false)
  assert.equal(consultationOpen(a, new Date('2030-01-01T04:15:00Z')), true)
  assert.equal(consultationOpen(a, new Date('2030-01-01T05:30:00Z')), true)
  assert.equal(consultationOpen(a, new Date('2030-01-01T05:30:00.001Z')), false)
  assert.equal(consultationOpen({ ...a, active: false }, a.startAt), false)
  assert.equal(consultationOpen({ ...a, mode: 'In-person examination' }, a.startAt), false)
})

test('urgent clinician suspension retains bookings and notifies the patient and clinician', async () => {
  const account = request.agent(app)
  await account.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  const d = (await account.get('/api/v1/doctors')).body.doctors.find(d => d.id === 'dr-elena-rostova')
  const date = Object.keys(d.slots)[0]
  const booked = (await account.post('/api/v1/appointments').send({ doctorId: d.id, date, time: d.slots[date][0], reason: 'Suspension notification test' }).expect(201)).body.appointment
  await admin.patch(`/api/v1/admin/doctors/${d.id}`).send({ approved: false }).expect(200)
  for (const userId of ['NX-PAT-892401', 'NX-DOC-890214']) {
    const notice = await db.collection('notifications').findOne({ userId, title: 'Clinician access suspended' })
    assert.ok(notice)
    assert.match(notice.message, /appointments are retained/)
  }
  assert.equal((await db.collection('appointments').findOne({ id: booked.id })).active, true)
  await account.post('/api/v1/appointments').send({ doctorId: d.id, date, time: d.slots[date][1], reason: 'Blocked booking' }).expect(409)
  await account.patch(`/api/v1/appointments/${booked.id}/cancel`).send({}).expect(200)
  await admin.patch(`/api/v1/admin/doctors/${d.id}`).send({ approved: true }).expect(200)
  const beforeCount = await db.collection('notifications').countDocuments({ userId: 'NX-DOC-890214', title: 'Clinician access suspended' })
  await admin.patch('/api/v1/admin/users/NX-DOC-890214').send({ disabled: true }).expect(200)
  assert.equal(await db.collection('notifications').countDocuments({ userId: 'NX-DOC-890214', title: 'Clinician access suspended' }), beforeCount + 1)
  await admin.patch('/api/v1/admin/users/NX-DOC-890214').send({ disabled: false }).expect(200)
})

test('session checks and logout do not exhaust credential-attempt limits', async () => {
  const isolatedApp = createApp({ db, encryption }).app
  const account = request.agent(isolatedApp)
  const credentials = { identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }
  await account.post('/api/v1/auth/login').send(credentials).expect(200)
  for (let i = 0; i < 65; i++) await account.get('/api/v1/auth/me').expect(200)
  for (let i = 0; i < 65; i++) await account.post('/api/v1/auth/logout').send({}).expect(200)
  await account.post('/api/v1/auth/login').send(credentials).expect(200)
  for (let i = 0; i < 58; i++) await request(isolatedApp).post('/api/v1/auth/login').send({ identifier: 'does-not-exist', password: 'invalid-password' }).expect(401)
  await request(isolatedApp).post('/api/v1/auth/login').send(credentials).expect(429)
  await account.get('/api/v1/auth/me').expect(200)
  await account.post('/api/v1/auth/logout').send({}).expect(200)
})
