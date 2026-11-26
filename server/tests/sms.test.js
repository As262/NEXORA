import { before, after, test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { MongoClient } from 'mongodb'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { createApp } from '../app.js'
import { initializeDatabase } from '../seed.js'
import { vault } from '../security.js'
import { createPhoneVerifier, createSmsSender } from '../sms.js'
import { runReminderBatch } from '../clinical-features.js'

let mongo, client, db, encryption, patient, doctor, app
const sent = [], smsSender = { send: async message => { sent.push(message); return { id: 'mock-sms' } } }
before(async () => {
  process.env.JWT_SECRET = 'sms-test-session-secret-at-least-32-characters'
  process.env.ENCRYPTION_KEY = 'sms-test-encryption-secret-at-least-32-characters'
  process.env.SEED_DEMO = 'true'; process.env.PAYMENT_MODE = 'demo'; process.env.SMS_ENABLED = 'false'
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(mongo.getUri()); db = client.db('sms-tests'); encryption = vault(process.env.ENCRYPTION_KEY)
  await initializeDatabase(db, encryption)
  app = createApp({ db, encryption, smsSender }).app
  patient = request.agent(app); doctor = request.agent(app)
  await patient.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  await doctor.post('/api/v1/auth/login').send({ identifier: 'NX-DOC-890214', password: 'NexoraDoctor2026!' }).expect(200)
}, { timeout: 120000 })
after(async () => { await client?.close(); await mongo?.stop() })
const challenge = async phone => (await patient.post('/api/v1/sms/challenge').send({ phone, consent: true }).expect(200)).body.challengeId
const code = () => /code is (\d{6})/.exec(sent.at(-1).body)[1]

test('SMS verification is patient-only, requires consent and does not expose codes or plaintext phones', async () => {
  await request(app).get('/api/v1/sms/preferences').expect(401)
  await doctor.post('/api/v1/sms/challenge').send({ phone: '+919999000001', consent: true }).expect(403)
  await patient.put('/api/v1/sms/preferences').send({ enabled: true }).expect(409)
  await patient.post('/api/v1/sms/challenge').send({ phone: { $ne: null }, consent: true }).expect(400)
  await patient.post('/api/v1/sms/challenge').send({ phone: '+919999000001' }).expect(400)
  const id = await challenge('+919999000001'), otp = code()
  const stored = await db.collection('smsChallenges').findOne({ id })
  assert.ok(!JSON.stringify(stored).includes(otp)); assert.ok(!JSON.stringify(stored).includes('+919999000001'))
  await patient.post('/api/v1/sms/verify').send({ challengeId: id, code: otp }).expect(200)
  await patient.post('/api/v1/sms/verify').send({ challengeId: id, code: otp }).expect(400)
  const preferences = (await patient.get('/api/v1/sms/preferences')).body
  assert.equal(preferences.verified, true); assert.equal(preferences.enabled, false)
  assert.ok(!JSON.stringify(preferences).includes('+919999000001'))
  await patient.put('/api/v1/sms/preferences').send({ enabled: true }).expect(200)
  await patient.put('/api/v1/notification-preferences').send({ appointmentEmail: false }).expect(200)
  assert.equal((await patient.get('/api/v1/sms/preferences')).body.enabled, true)
})
test('wrong OTP attempts are consumed and expiry is enforced', async () => {
  const id = await challenge('+919999000002'), otp = code()
  for (let i = 0; i < 5; i++) await patient.post('/api/v1/sms/verify').send({ challengeId: id, code: '000000' }).expect(400)
  await patient.post('/api/v1/sms/verify').send({ challengeId: id, code: otp }).expect(400)
  const next = await challenge('+919999000003'), nextCode = code()
  await db.collection('smsChallenges').updateOne({ id: next }, { $set: { expiresAt: new Date(0) } })
  await patient.post('/api/v1/sms/verify').send({ challengeId: next, code: nextCode }).expect(400)
  await patient.post('/api/v1/sms/challenge').send({ phone: '+919999000004', consent: true }).expect(429)
})
test('SMS reminder requires verified opt-in and worker reruns do not repeat accepted sends', async () => {
  const now = new Date(), before = sent.length
  await db.collection('appointments').insertOne({ id: 'sms-appointment', patientId: 'NX-PAT-892401', doctorId: 'dr-elena-rostova', active: true, status: 'confirmed', startAt: new Date(+now + 1800000), endAt: new Date(+now + 3600000), version: 0 })
  await runReminderBatch({ db, encryption, smsSender, now })
  await runReminderBatch({ db, encryption, smsSender, now })
  assert.equal(sent.length, before + 1)
  assert.equal(sent.at(-1).to, '+919999000001')
  assert.match(sent.at(-1).body, /appointment is scheduled/)
  await patient.put('/api/v1/sms/preferences').send({ enabled: false }).expect(200)
  await db.collection('appointments').updateOne({ id: 'sms-appointment' }, { $inc: { version: 1 } })
  await runReminderBatch({ db, encryption, smsSender, now })
  assert.equal(sent.length, before + 1)
})
test('SMS adapter is disabled by default and uses fixed HTTPS provider endpoint when enabled', async () => {
  assert.equal(createSmsSender({}), undefined)
  let call
  const adapter = createSmsSender({ SMS_ENABLED: 'true', TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32), TWILIO_AUTH_TOKEN: 'mock-secret', TWILIO_FROM: '+15555550100' }, async (url, options) => { call = { url, ...options }; return { ok: true, json: async () => ({ sid: 'SMmock', status: 'queued' }) } })
  await adapter.send({ to: '+919999000001', body: 'Verification test' })
  assert.equal(new URL(call.url).hostname, 'api.twilio.com')
  assert.equal(new URLSearchParams(call.body).get('To'), '+919999000001')
  assert.ok(call.signal)
})

test('Twilio Verify sends and checks through the trial API without a Messaging sender', async () => {
  const env = {
    SMS_ENABLED: 'true', TWILIO_ACCOUNT_SID: `AC${'a'.repeat(32)}`, TWILIO_AUTH_TOKEN: 'mock-secret',
    TWILIO_VERIFY_SERVICE_SID: `VA${'b'.repeat(32)}`,
  }
  const phone = '+919999000010', sid = `VE${'c'.repeat(32)}`
  const calls = []
  const phoneVerifier = createPhoneVerifier(env, async (url, options) => {
    const fields = Object.fromEntries(new URLSearchParams(options.body))
    calls.push({ url, method: options.method, fields })
    const checking = url.endsWith('/VerificationCheck')
    return { ok: true, json: async () => ({ sid, service_sid: env.TWILIO_VERIFY_SERVICE_SID, to: phone, status: checking && fields.Code === '123456' ? 'approved' : 'pending' }) }
  })
  assert.equal(createPhoneVerifier({ ...env, TWILIO_VERIFY_SERVICE_SID: 'invalid' }), undefined)
  assert.equal(createSmsSender(env), undefined)

  const verifyDb = client.db('sms-verify-tests')
  await initializeDatabase(verifyDb, encryption)
  const verifyApp = createApp({ db: verifyDb, encryption, phoneVerifier }).app
  const member = request.agent(verifyApp)
  await member.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  const preferences = (await member.get('/api/v1/sms/preferences').expect(200)).body
  assert.deepEqual({ configured: preferences.configured, remindersConfigured: preferences.remindersConfigured }, { configured: true, remindersConfigured: false })
  const result = (await member.post('/api/v1/sms/challenge').send({ phone, consent: true }).expect(200)).body
  const stored = await verifyDb.collection('smsChallenges').findOne({ id: result.challengeId })
  assert.equal(stored.verificationSid, sid)
  assert.equal(stored.codeHash, undefined)
  assert.ok(!JSON.stringify(stored).includes(phone))
  assert.deepEqual(calls[0], {
    url: `https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID}/Verifications`, method: 'POST', fields: { To: phone, Channel: 'sms' },
  })

  const verify = code => member.post('/api/v1/sms/verify').send({ challengeId: result.challengeId, code })
  await verify('000000').expect(400)
  assert.equal((await verifyDb.collection('smsChallenges').findOne({ id: result.challengeId })).attempts, 1)
  await verify('123456').expect(200, { verified: true })
  await verify('123456').expect(400)
  assert.equal(calls.length, 3)
  assert.deepEqual(calls[2], {
    url: `https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID}/VerificationCheck`, method: 'POST', fields: { To: phone, Code: '123456' },
  })
  assert.equal((await member.get('/api/v1/sms/preferences').expect(200)).body.verified, true)
  await member.put('/api/v1/sms/preferences').send({ enabled: true }).expect(409)
})
