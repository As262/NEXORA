import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import request from 'supertest'
import { createApp } from '../app.js'
import { initializeDatabase } from '../seed.js'
import { vault } from '../security.js'

process.env.JWT_SECRET = 'isolated-race-session-secret-more-than-32-characters'
process.env.ENCRYPTION_KEY = 'isolated-race-vault-secret-more-than-32-characters'
process.env.SEED_DEMO = 'true'
process.env.PAYMENT_MODE = 'demo'
let mongo, client, db, patient, doctor, admin, rules, doctorId, target
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(mongo.getUri())
  db = client.db('independent-race-tests')
  const encryption = vault(process.env.ENCRYPTION_KEY)
  await initializeDatabase(db, encryption)
  const { app } = createApp({ db, encryption })
  patient = request.agent(app); doctor = request.agent(app); admin = request.agent(app)
  await patient.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  await doctor.post('/api/v1/auth/login').send({ identifier: 'NX-DOC-890214', password: 'NexoraDoctor2026!' }).expect(200)
  await admin.post('/api/v1/auth/login').send({ identifier: 'NX-ADM-0001', password: 'NexoraAdmin2026!' }).expect(200)
  doctorId = 'dr-elena-rostova'
  rules = (await db.collection('doctors').findOne({ id: doctorId })).availability
  const doctors = (await patient.get('/api/v1/doctors').expect(200)).body.doctors
  const d = doctors.find(d => d.id === doctorId)
  const date = Object.keys(d.slots).find(date => date > new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))
  target = { doctorId, date, time: d.slots[date][0], mode: 'video', reason: 'Concurrent scheduling regression' }
}, { timeout: 180000 })
after(async () => { await client?.close(); await mongo?.stop() })

test('availability edit racing a booking cannot remove an accepted appointment', { timeout: 20000 }, async () => {
  const closed = rules.map(rule => ({ ...rule, active: false }))
  const [booking, availability] = await Promise.all([
    patient.post('/api/v1/appointments').send(target),
    doctor.put('/api/v1/availability').send({ availability: closed }),
  ])
  const outcomes = [booking.status, availability.status]
  assert.ok(JSON.stringify(outcomes) === '[201,409]' || JSON.stringify(outcomes) === '[409,200]', JSON.stringify(outcomes))
  const stored = await db.collection('appointments').find({ active: true }).toArray()
  assert.equal(stored.length, booking.status === 201 ? 1 : 0)
  const persisted = await db.collection('doctors').findOne({ id: doctorId })
  assert.equal(persisted.availability.some(r => r.active), booking.status === 201)
  await db.collection('appointments').deleteMany({})
  await db.collection('doctors').updateOne({ id: doctorId }, { $set: { availability: rules } })
})

test('one patient concurrently booking two doctors receives exactly one appointment', { timeout: 20000 }, async () => {
  const second = await db.collection('doctors').findOne({ id: { $ne: doctorId } })
  await db.collection('doctors').updateOne({ id: second.id }, { $set: { availability: rules, approved: true } })
  await admin.post('/api/v1/admin/users').send({ name: second.name, email: 'second-doctor@example.com', password: 'SecondDoctorPassword123!', role: 'doctor', doctorId: second.id }).expect(201)
  const results = await Promise.all([
    patient.post('/api/v1/appointments').send(target),
    patient.post('/api/v1/appointments').send({ ...target, doctorId: second.id }),
  ])
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409])
  assert.equal(await db.collection('appointments').countDocuments({ active: true, patientId: 'NX-PAT-892401' }), 1)
  await db.collection('appointments').deleteMany({})
})

test('doctor disable racing booking is serialized and prevents subsequent bookings', { timeout: 20000 }, async () => {
  const [booking, disable] = await Promise.all([
    patient.post('/api/v1/appointments').send(target),
    admin.patch('/api/v1/admin/users/NX-DOC-890214').send({ disabled: true }),
  ])
  assert.equal(disable.status, 200)
  assert.ok([201, 409].includes(booking.status), `Unexpected booking status ${booking.status}`)
  await patient.post('/api/v1/appointments').send(target).expect(409)
  const discovery = (await patient.get('/api/v1/doctors').expect(200)).body.doctors
  assert.equal(discovery.some(d => d.id === doctorId), false)
  assert.equal((await db.collection('users').findOne({ id: 'NX-DOC-890214' })).disabled, true)
})
