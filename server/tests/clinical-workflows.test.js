import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import request from 'supertest'
import { createApp } from '../app.js'
import { initializeDatabase } from '../seed.js'
import { vault } from '../security.js'

process.env.JWT_SECRET = 'workflow-session-secret-longer-than-thirty-two'
process.env.ENCRYPTION_KEY = 'workflow-encryption-secret-longer-than-thirty-two'
process.env.SEED_DEMO = 'true'; process.env.PAYMENT_MODE = 'demo'
let mongo, client, db, app, admin, patient, doctor, outsider, appointment, profile
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(mongo.getUri()); db = client.db('clinical-workflow')
  const encryption = vault(process.env.ENCRYPTION_KEY)
  await initializeDatabase(db, encryption)
  app = createApp({ db, encryption }).app
  admin = request.agent(app); patient = request.agent(app); doctor = request.agent(app); outsider = request.agent(app)
  await admin.post('/api/v1/auth/login').send({ identifier: 'NX-ADM-0001', password: 'NexoraAdmin2026!' }).expect(200)
  await patient.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  await doctor.post('/api/v1/auth/login').send({ identifier: 'NX-DOC-890214', password: 'NexoraDoctor2026!' }).expect(200)
  await outsider.post('/api/v1/auth/register').send({ firstName: 'Other', lastName: 'Person', email: 'other-workflow@example.com', password: 'PasswordLong123!' }).expect(200)
  const d = (await patient.get('/api/doctors')).body.doctors[0]
  const date = Object.keys(d.slots)[0]
  appointment = (await patient.post('/api/appointments').send({ doctorId: d.id, date, time: d.slots[date][0], reason: 'Workflow test' }).expect(201)).body.appointment
}, { timeout: 180000 })
after(async () => { await client?.close(); await mongo?.stop() })

test('admin creates editable clinician profiles and first assignment permanently binds their clinical identity', async () => {
  const body = { name: 'Dr New Clinician', specialty: 'Dermatology', credentials: 'MD', facility: 'Nexora Clinic', city: 'Delhi', languages: ['English', 'Hindi'], experience: 7, feeInr: 250, bio: 'Clinic profile', npi: 'TEST-REG-001' }
  await patient.post('/api/v1/admin/doctors').send(body).expect(403)
  await admin.post('/api/v1/admin/doctors').send({ ...body, feeInr: -1 }).expect(400)
  profile = (await admin.post('/api/v1/admin/doctors').send(body).expect(201)).body.doctor
  assert.equal(profile.approved, false); assert.ok(profile.availability.every(r => !r.active)); assert.equal(profile.rating, null)
  const edit = await admin.put(`/api/v1/admin/doctors/${profile.id}`).send({ ...body, version: 0, feeInr: 275.10 }).expect(200)
  assert.equal(edit.body.doctor.version, 1)
  await admin.put(`/api/v1/admin/doctors/${profile.id}`).send({ ...body, version: 0 }).expect(409)
  const user = (await outsider.get('/api/v1/auth/me')).body.user
  await admin.patch(`/api/v1/admin/users/${user.id}`).send({ role: 'doctor', doctorId: profile.id }).expect(200)
  await admin.patch(`/api/v1/admin/users/${user.id}`).send({ role: 'patient' }).expect(200)
  await admin.post('/api/v1/admin/users').send({ role: 'doctor', doctorId: profile.id, name: 'Different Doctor', email: 'different-doctor@example.com', password: 'StrongPassword123!' }).expect(409)
  await admin.patch(`/api/v1/admin/users/${user.id}`).send({ role: 'doctor', doctorId: profile.id }).expect(200)
  await outsider.post('/api/v1/auth/login').send({ identifier: user.email, password: 'PasswordLong123!' }).expect(200)
})

test('patient clinical history is encrypted, validated and available only to an assigned clinician', async () => {
  await patient.put('/api/v1/profile').send({ dateOfBirth: '1994-02-28', bloodGroup: 'O+', allergies: 'Private allergy marker', medicalHistory: 'Private medical history', emergencyContact: 'Family contact' }).expect(200)
  const stored = await db.collection('users').findOne({ id: 'NX-PAT-892401' })
  assert.ok(!JSON.stringify(stored).includes('Private allergy marker'))
  const result = await doctor.get('/api/v1/doctor/patients/NX-PAT-892401').expect(200)
  assert.equal(result.body.patient.allergies, 'Private allergy marker')
  await outsider.get('/api/v1/doctor/patients/NX-PAT-892401').expect(409) // unapproved clinician is denied before patient disclosure
  await admin.get('/api/v1/doctor/patients/NX-PAT-892401').expect(403)
  await patient.put('/api/v1/profile').send({ dateOfBirth: '2025-02-31' }).expect(400)
})

test('record sharing is explicit, participant scoped, revocable and reflected in downloads and workspace', async () => {
  const r = (await patient.post('/api/records').send({ title: 'Private lab', summary: 'Private laboratory findings', file: { name: 'lab.pdf', type: 'application/pdf', data: Buffer.from('%PDF-test').toString('base64') } }).expect(201)).body.record
  await doctor.get(`/api/records/${r.id}/file`).expect(404)
  await patient.patch(`/api/v1/records/${r.id}/sharing`).send({ appointmentId: 'not-owned', shared: true }).expect(409)
  await patient.patch(`/api/v1/records/${r.id}/sharing`).send({ appointmentId: appointment.id, shared: true }).expect(200)
  await doctor.get(`/api/records/${r.id}/file`).expect(200)
  assert.ok((await doctor.get('/api/v1/workspace')).body.records.some(item => item.id === r.id))
  await outsider.get(`/api/records/${r.id}/file`).expect(404)
  assert.ok((await patient.get('/api/records/me')).body.records.some(item => item.id === r.id))
  await doctor.get('/api/records/me').expect(403)
  await request(app).get('/api/records/me').expect(401)
  await patient.patch(`/api/v1/records/${r.id}/sharing`).send({ appointmentId: appointment.id, shared: false }).expect(200)
  await doctor.get(`/api/records/${r.id}/file`).expect(404)
  assert.ok(!(await doctor.get('/api/v1/workspace')).body.records.some(item => item.id === r.id))
})

test('prescribing checks clinician approval and cancellation under the scheduling transaction', async () => {
  const body = { appointmentId: appointment.id, medication: 'Test medicine', dose: 'As documented', instructions: ['Test instruction'] }
  await admin.patch('/api/v1/admin/doctors/dr-elena-rostova').send({ approved: false }).expect(200)
  await doctor.post('/api/prescriptions').send(body).expect(409)
  await admin.patch('/api/v1/admin/doctors/dr-elena-rostova').send({ approved: true }).expect(200)
  const results = await Promise.all([doctor.post('/api/prescriptions').send(body), patient.patch(`/api/appointments/${appointment.id}/cancel`).send({})])
  assert.equal(results[1].status, 200)
  assert.ok([201, 409].includes(results[0].status))
  await doctor.post('/api/prescriptions').send(body).expect(409)
  assert.equal(await db.collection('prescriptions').countDocuments({ appointmentId: appointment.id }), results[0].status === 201 ? 1 : 0)
})

test('original directory API supports city, specialty and specific availability date', async () => {
  const result = await patient.get('/api/doctors?city=heart&specialty=cardiology').expect(200)
  assert.equal(result.body.doctors.length, 1)
  const date = Object.keys(result.body.doctors[0].slots)[0]
  const filtered = await patient.get(`/api/doctors?availableOn=${date}`).expect(200)
  assert.ok(filtered.body.doctors.every(d => d.slots[date].length))
  await patient.get('/api/doctors?availableOn=2026-02-31').expect(400)
  assert.equal((await patient.get('/api/doctors?city=missing-city')).body.doctors.length, 0)
  await patient.get(`/api/doctors/dr-elena-rostova/slots?date=${date}`).expect(200)
})

test('historical consultation summaries and files stay private and cancellation respects the start cutoff', async () => {
  const d = (await patient.get('/api/doctors')).body.doctors[0], date = Object.keys(d.slots)[0]
  const a = (await patient.post('/api/appointments').send({ doctorId: d.id, date, time: d.slots[date][0], reason: 'History workflow' }).expect(201)).body.appointment
  await db.collection('appointments').updateOne({ id: a.id }, { $set: { startAt: new Date(Date.now() - 60000), endAt: new Date(Date.now() + 60000) } })
  await patient.patch(`/api/appointments/${a.id}/cancel`).send({}).expect(409)
  await doctor.patch(`/api/appointments/${a.id}/complete`).send({}).expect(200)
  await patient.put(`/api/appointments/${a.id}/notes`).send({ clinicianNotes: 'Denied', notesVersion: 0 }).expect(403)
  const note = await doctor.put(`/api/appointments/${a.id}/notes`).send({ clinicianNotes: 'Private clinician encounter note', notesVersion: 0 }).expect(200)
  assert.equal(note.body.appointment.notesVersion, 1)
  assert.equal(note.body.appointment.version, 1)
  await doctor.put(`/api/appointments/${a.id}/notes`).send({ clinicianNotes: 'Stale overwrite', notesVersion: 0 }).expect(409)
  assert.ok(!JSON.stringify(await db.collection('appointments').findOne({ id: a.id })).includes('Private clinician encounter note'))
  const summary = await patient.get(`/api/consults/${a.id}/summary`).expect(200)
  assert.equal(summary.body.appointment.status, 'completed')
  assert.equal(summary.body.appointment.clinicianNotes, 'Private clinician encounter note')
  await doctor.get(`/api/consults/${a.id}/summary`).expect(200)
  await outsider.get(`/api/consults/${a.id}/summary`).expect(404)
  await admin.get(`/api/consults/${a.id}/summary`).expect(403)
  await patient.post(`/api/consults/${a.id}/token`).send({}).expect(403)
})
