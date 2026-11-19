import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import { createApp } from '../app.js'
import { initializeDatabase } from '../seed.js'
import { vault } from '../security.js'

let mongo, client, db, app, patient, doctor, admin
before(async () => {
  process.env.PAYMENT_MODE = 'demo'
  process.env.SEED_DEMO = 'true'
  process.env.JWT_SECRET = 'catalog-test-session-secret-at-least-32-characters'
  process.env.ENCRYPTION_KEY = 'catalog-test-record-secret-at-least-32-characters'
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(mongo.getUri()); db = client.db('catalog-tests')
  const encryption = vault(process.env.ENCRYPTION_KEY)
  await initializeDatabase(db, encryption)
  app = createApp({ db, encryption }).app
  patient = request.agent(app); doctor = request.agent(app); admin = request.agent(app)
  for (const [agent, identifier, password] of [[patient, 'NX-PAT-892401', 'NexoraPatient2026!'], [doctor, 'NX-DOC-890214', 'NexoraDoctor2026!'], [admin, 'NX-ADM-0001', 'NexoraAdmin2026!']]) await agent.post('/api/v1/auth/login').send({ identifier, password }).expect(200)
}, { timeout: 120000 })
after(async () => { await client?.close(); await mongo?.stop() })

test('clinic medicine catalog enforces roles, duplicate protection, escaped search and versioned deactivation', async () => {
  await patient.get('/api/v1/medicines').expect(403)
  await doctor.post('/api/v1/medicines').send({}).expect(403)
  const details = { name: 'Test catalog item [A]', strength: 'Clinic entry only', form: 'Test form' }
  const created = (await admin.post('/api/v1/medicines').send(details).expect(201)).body.medicine
  await admin.post('/api/v1/medicines').send(details).expect(409)
  assert.equal((await doctor.get('/api/v1/medicines?q=%5BA%5D').expect(200)).body.medicines[0].id, created.id)
  await admin.patch(`/api/v1/medicines/${created.id}`).send({ version: 0, active: false }).expect(200)
  assert.equal((await doctor.get('/api/v1/medicines').expect(200)).body.medicines.length, 0)
  await admin.patch(`/api/v1/medicines/${created.id}`).send({ version: 0, active: true }).expect(409)
  await admin.patch(`/api/v1/medicines/${created.id}`).send({ version: 1, active: true }).expect(200)
  await admin.post('/api/v1/medicines').send({ ...details, name: { $ne: null } }).expect(400)
})

test('doctor duration, buffer and leave updates cannot change an existing appointment', async () => {
  const original = await db.collection('doctors').findOne({ id: 'dr-elena-rostova' })
  await doctor.put('/api/v1/availability').send({ availability: original.availability, slotMinutes: 60, bufferMinutes: 30, leaves: [] }).expect(200)
  const directory = (await patient.get('/api/v1/doctors')).body.doctors[0]
  const date = Object.keys(directory.slots)[0]
  const slot = (await patient.get(`/api/v1/doctors/${directory.id}/slots?date=${date}`)).body.slots[0]
  assert.equal(+new Date(slot.endAt) - +new Date(slot.startAt), 60 * 60000)
  assert.equal(+new Date(slot.busyUntil) - +new Date(slot.endAt), 30 * 60000)
  const booked = (await patient.post('/api/v1/appointments').send({ doctorId: directory.id, date, time: slot.time, reason: 'Schedule duration test' }).expect(201)).body.appointment
  assert.equal(booked.duration, '60 min')
  await doctor.put('/api/v1/availability').send({ availability: original.availability, leaves: [date] }).expect(409)
  await doctor.put('/api/v1/availability').send({ availability: original.availability, slotMinutes: 30 }).expect(409)
  await doctor.put('/api/v1/availability').send({ availability: original.availability, bufferMinutes: 0 }).expect(409)
  await patient.patch(`/api/v1/appointments/${booked.id}/cancel`).send({}).expect(200)
  await doctor.put('/api/v1/availability').send({ availability: original.availability, leaves: [date] }).expect(200)
  assert.equal((await patient.get(`/api/v1/doctors/${directory.id}/slots?date=${date}`)).body.slots.length, 0)
  await doctor.put('/api/v1/availability').send({ availability: original.availability, leaves: ['2026-02-31'] }).expect(400)
})
