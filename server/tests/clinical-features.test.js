import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import request from 'supertest'
import { createApp } from '../app.js'
import { initializeDatabase } from '../seed.js'
import { vault } from '../security.js'
import { createEmailJsMailer } from '../mailer.js'
import { signPrescription, verifyPrescription, runReminderBatch, retentionDryRun } from '../clinical-features.js'

process.env.JWT_SECRET = 'clinical-test-session-key-with-more-than-32-characters'
process.env.ENCRYPTION_KEY = 'clinical-test-encryption-key-with-more-than-32-characters'
process.env.SEED_DEMO = 'true'
let mongo, client, db, patient, doctor, stranger, appointment, uploaded
const encryption = vault(process.env.ENCRYPTION_KEY)
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(mongo.getUri()); db = client.db('clinical-features')
  await initializeDatabase(db, encryption)
  const { app } = createApp({ db, encryption })
  patient = request.agent(app); doctor = request.agent(app); stranger = request.agent(app)
  await patient.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  await doctor.post('/api/v1/auth/login').send({ identifier: 'NX-DOC-890214', password: 'NexoraDoctor2026!' }).expect(200)
  await stranger.post('/api/v1/auth/register').send({ firstName: 'Other', lastName: 'Patient', email: 'clinical-stranger@example.com', password: 'AnotherPassword123!' }).expect(200)
  appointment = { id: 'clinical-test-appointment', patientId: 'NX-PAT-892401', patientName: 'Alex Mercer', doctorId: 'dr-elena-rostova', mode: 'HD video consultation', startAt: new Date(Date.now() - 60000), endAt: new Date(Date.now() + 29 * 60000), active: true, status: 'confirmed', version: 0, clinical: encryption.encrypt({ reason: 'Private reason' }) }
  await db.collection('appointments').insertOne({ ...appointment })
}, { timeout: 180000 })
after(async () => { await client?.close(); await mongo?.stop() })

test('consultation attachments encrypt bytes and restrict sharing/download to participants', async () => {
  const file = { name: 'private-lab.pdf', type: 'application/pdf', data: Buffer.from('%PDF-private-clinical-report').toString('base64') }
  const route = `/api/v1/consults/${appointment.id}/files`
  await stranger.post(route).send(file).expect(404)
  await patient.post(route).send({ ...file, data: Buffer.from('<html>bad</html>').toString('base64') }).expect(400)
  uploaded = (await patient.post(route).send(file).expect(201)).body.file
  const stored = await db.collection('consultFiles').findOne({ id: uploaded.id })
  assert.ok(!JSON.stringify(stored).includes('private-lab'))
  assert.ok(!JSON.stringify(stored).includes(file.data))
  assert.equal(encryption.decrypt(stored.encrypted).data, file.data)
  const download = await doctor.get(`${route}/${uploaded.id}`).expect(200)
  assert.match(download.headers['content-disposition'], /attachment/)
  assert.equal(download.headers['cache-control'], 'private, no-store')
  assert.equal(download.body.toString(), '%PDF-private-clinical-report')
  await stranger.get(`${route}/${uploaded.id}`).expect(404)
  assert.equal((await doctor.get(route).expect(200)).body.files[0].id, uploaded.id)
})

test('attachment quota is atomic and closed consultations deny downloads', async () => {
  const route = `/api/v1/consults/${appointment.id}/files`
  await db.collection('appointments').updateOne({ id: appointment.id }, { $set: { sharedFileCount: 19 } })
  const file = { name: 'quota.pdf', type: 'application/pdf', data: Buffer.from('%PDF-quota').toString('base64') }
  const outcomes = await Promise.all([patient.post(route).send(file), doctor.post(route).send(file)])
  assert.deepEqual(outcomes.map(result => result.status).sort(), [201, 409])
  await db.collection('appointments').updateOne({ id: appointment.id }, { $set: { active: false } })
  await patient.get(`${route}/${uploaded.id}`).expect(403)
  await db.collection('appointments').updateOne({ id: appointment.id }, { $set: { active: true } })
})

test('prescription signature binds content, ownership and signed time without public disclosure', async () => {
  const document = { id: 'rx-signed-test', appointmentId: appointment.id, patientId: appointment.patientId, doctorId: appointment.doctorId, createdAt: new Date(), encrypted: encryption.encrypt({ medication: 'Private medicine', dose: 'Prescribed dose' }) }
  document.integrity = signPrescription(document)
  assert.equal(verifyPrescription(document).valid, true)
  for (const change of [{ patientId: 'attacker' }, { encrypted: encryption.encrypt({ medication: 'Changed' }) }, { integrity: { ...document.integrity, signedAt: '2000-01-01' } }]) assert.equal(verifyPrescription({ ...document, ...change }).valid, false)
  assert.equal(verifyPrescription({ ...document, integrity: undefined }).status, 'unsigned')
  await db.collection('prescriptions').insertOne(document)
  const result = await patient.get(`/api/v1/prescriptions/${document.id}/verify`).expect(200)
  assert.equal(result.body.valid, true)
  assert.ok(!JSON.stringify(result.body).includes('Private medicine'))
  await doctor.get(`/api/v1/prescriptions/${document.id}/verify`).expect(200)
  await stranger.get(`/api/v1/prescriptions/${document.id}/verify`).expect(404)
})

test('reminder email preferences are explicit opt-in and persist', async () => {
  assert.equal((await patient.get('/api/v1/notification-preferences').expect(200)).body.preferences.appointmentEmail, false)
  await patient.put('/api/v1/notification-preferences').send({ preferences: { appointmentEmail: true } }).expect(200)
  assert.equal((await patient.get('/api/v1/notification-preferences').expect(200)).body.preferences.appointmentEmail, true)
  await patient.put('/api/v1/notification-preferences').send({ appointmentEmail: 'true' }).expect(400)
})

test('durable reminders deduplicate concurrent workers and suppress stale cancelled/rescheduled jobs', async () => {
  const now = new Date()
  const a = { ...appointment, id: 'reminder-test', startAt: new Date(now.getTime() + 7200000), endAt: new Date(now.getTime() + 9000000) }
  await db.collection('appointments').insertOne(a)
  const sent = []
  const mailer = createEmailJsMailer({ EMAILJS_SERVICE_ID: 'service_mock', EMAILJS_TEMPLATE_ID: 'template_mock', EMAILJS_PUBLIC_KEY: 'public-mock', EMAILJS_PRIVATE_KEY: 'private-mock' }, async (_url, { body }) => {
    sent.push(JSON.parse(body).template_params)
    return new Response('OK')
  })
  await Promise.all([runReminderBatch({ db, mailer, now }), runReminderBatch({ db, mailer, now })])
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to_email, 'alex.mercer@nexora.io')
  assert.ok(!sent[0].message.includes('Private reason'))
  assert.equal(await db.collection('notifications').countDocuments({ title: 'Upcoming appointment' }), 1)
  const job = await db.collection('reminderJobs').findOne({ appointmentId: a.id })
  await db.collection('reminderJobs').insertOne({ ...job, _id: 'stale-rescheduled', status: 'pending', attempts: 0 })
  await db.collection('appointments').updateOne({ id: a.id }, { $inc: { version: 1 }, $set: { startAt: new Date(now.getTime() + 172800000) } })
  assert.equal((await runReminderBatch({ db, mailer, now })).suppressed, 1)
  await db.collection('reminderJobs').insertOne({ ...job, _id: 'stale-cancelled', status: 'pending', attempts: 0 })
  await db.collection('appointments').updateOne({ id: a.id }, { $set: { active: false } })
  assert.equal((await runReminderBatch({ db, mailer, now })).suppressed, 1)
  assert.equal(sent.length, 1)
})

test('reminder delivery failures retry without duplicate in-app notices; retention is dry-run', async () => {
  const now = new Date()
  const a = { ...appointment, id: 'reminder-retry', startAt: new Date(now.getTime() + 7200000), endAt: new Date(now.getTime() + 9000000) }
  await db.collection('appointments').insertOne(a)
  assert.equal((await runReminderBatch({ db, now, mailer: { sendMail: async () => { throw new Error('SMTP unavailable') } } })).retried, 1)
  let sent = 0
  assert.equal((await runReminderBatch({ db, now: new Date(now.getTime() + 5 * 60000), mailer: { sendMail: async () => { sent++ } } })).completed, 1)
  assert.equal(sent, 1)
  const job = await db.collection('reminderJobs').findOne({ appointmentId: a.id })
  assert.equal(job.attempts, 2)
  assert.equal(await db.collection('notifications').countDocuments({ id: `reminder-${job._id}` }), 1)
  const before = await db.collection('reminderJobs').countDocuments()
  const report = await retentionDryRun(db, new Date(now.getTime() + 100 * 86400000))
  assert.equal(report.dryRun, true)
  assert.ok(report.reminderJobs > 0)
  assert.equal(await db.collection('reminderJobs').countDocuments(), before)
})

test('reminder workers reclaim expired leases and fail exhausted leases without duplicate in-app notices', async () => {
  const now = new Date()
  const job = await db.collection('reminderJobs').findOne({ appointmentId: 'reminder-retry' })
  await db.collection('reminderJobs').updateOne({ _id: job._id }, { $set: { status: 'processing', claim: 'crashed-worker', attempts: 4, leaseUntil: new Date(now.getTime() - 1000) } })
  let sent = 0
  await runReminderBatch({ db, now, mailer: { sendMail: async () => { sent++ } } })
  assert.equal(sent, 0, 'an acknowledged channel is not resent after worker recovery')
  assert.equal((await db.collection('reminderJobs').findOne({ _id: job._id })).attempts, 5)
  assert.equal(await db.collection('notifications').countDocuments({ id: `reminder-${job._id}` }), 1)
  await db.collection('reminderJobs').updateOne({ _id: job._id }, { $set: { status: 'processing', attempts: 4, claim: 'unacknowledged-worker', leaseUntil: new Date(now.getTime() - 1000) }, $unset: { emailSentAt: '' } })
  await runReminderBatch({ db, now, mailer: { sendMail: async () => { sent++ } } })
  assert.equal(sent, 1)
  await db.collection('reminderJobs').updateOne({ _id: job._id }, { $set: { status: 'processing', claim: 'crashed-final-worker', leaseUntil: new Date(now.getTime() - 1000) } })
  await runReminderBatch({ db, now, mailer: { sendMail: async () => { sent++ } } })
  const failed = await db.collection('reminderJobs').findOne({ _id: job._id })
  assert.equal(failed.status, 'failed')
  assert.equal(failed.errorCode, 'WORKER_LEASE_EXPIRED')
  assert.equal(sent, 1)
})
