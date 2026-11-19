import { test, before, after, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import request from 'supertest'
import { createApp } from '../app.js'
import { initializeDatabase } from '../seed.js'
import { vault } from '../security.js'

process.env.JWT_SECRET = 'payment-test-session-secret-longer-than-32'
process.env.ENCRYPTION_KEY = 'payment-test-encryption-secret-longer-than-32'
process.env.SEED_DEMO = 'true'
process.env.PAYMENT_MODE = 'razorpay_test'
process.env.RAZORPAY_KEY_ID = 'rzp_test_mockonly'
process.env.RAZORPAY_KEY_SECRET = 'mock-provider-secret-no-network'
process.env.RAZORPAY_WEBHOOK_SECRET = 'mock-webhook-secret-no-network'
let mongo, client, db, app, patient, other, admin, clinician, slotIndex = 0, failOrder = false, ambiguousRefund = false
const orders = new Map(), providerPayments = new Map(), refunds = new Map()
let orderCalls = 0, refundCalls = 0
const provider = {
  createOrder: async data => { orderCalls++; if (failOrder) throw new Error('Simulated provider timeout'); const order = { ...data, id: `order_mock${orderCalls}`, status: 'created', amount_paid: 0 }; orders.set(order.id, order); return order },
  fetchOrder: async id => structuredClone(orders.get(id)),
  fetchPayment: async id => structuredClone(providerPayments.get(id)),
  orderPayments: async id => ({ items: [...providerPayments.values()].filter(p => p.order_id === id) }),
  refund: async (id, data) => { refundCalls++; const refund = { ...data, id: `rfnd_mock${refundCalls}`, payment_id: id, currency: 'INR', status: 'processed' }; refunds.set(id, refund); if (ambiguousRefund) throw new Error('Simulated lost response after refund'); return refund },
  refunds: async id => ({ items: refunds.has(id) ? [refunds.get(id)] : [] }),
}
before(async () => {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  client = await MongoClient.connect(mongo.getUri()); db = client.db('payment-tests')
  const encryption = vault(process.env.ENCRYPTION_KEY)
  await initializeDatabase(db, encryption)
  app = createApp({ db, encryption, paymentProvider: provider }).app
  patient = request.agent(app); other = request.agent(app); admin = request.agent(app); clinician = request.agent(app)
  await patient.post('/api/v1/auth/login').send({ identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' }).expect(200)
  await clinician.post('/api/v1/auth/login').send({ identifier: 'NX-DOC-890214', password: 'NexoraDoctor2026!' }).expect(200)
  await admin.post('/api/v1/auth/login').send({ identifier: 'NX-ADM-0001', password: 'NexoraAdmin2026!' }).expect(200)
  await other.post('/api/v1/auth/register').send({ firstName: 'Other', lastName: 'Patient', email: 'payment-other@example.com', password: 'StrongPassword123!' }).expect(200)
}, { timeout: 180000 })
after(async () => { await client?.close(); await mongo?.stop() })
afterEach(async () => { await db.collection('appointments').updateMany({ status: 'payment_pending', active: true }, { $set: { holdExpiresAt: new Date(Date.now() - 1) } }); await admin.get('/api/v1/admin/payments').expect(200) })
async function draft() {
  const d = (await patient.get('/api/v1/doctors')).body.doctors.find(d => d.id === 'dr-elena-rostova')
  const all = Object.entries(d.slots).flatMap(([date, times]) => times.map(time => ({ date, time })))
  return { doctorId: d.id, ...all[slotIndex++ % all.length], reason: 'Private payment consultation reason', mode: 'video', requestId: randomUUID(), amount: 1, currency: 'USD' }
}
async function start(body) { return (await patient.post('/api/v1/payments/orders').send(body || await draft()).expect(201)).body }
function capture(p, status = 'captured') {
  const id = `pay_mock${providerPayments.size + 1}`
  const payment = { id, order_id: p.orderId, amount: p.amount, currency: 'INR', status, captured: status === 'captured', amount_refunded: 0 }
  providerPayments.set(id, payment)
  if (status === 'captured') Object.assign(orders.get(p.orderId), { status: 'paid', amount_paid: p.amount })
  return { razorpay_order_id: p.orderId, razorpay_payment_id: id, razorpay_signature: createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${p.orderId}|${id}`).digest('hex') }
}
async function verify(p, fields) { return patient.post(`/api/v1/payments/${p.id}/verify`).send(fields) }
function webhook(event, eventId = randomUUID()) {
  const raw = JSON.stringify(event)
  return request(app).post('/api/v1/payments/webhook/razorpay').set('Content-Type', 'application/json').set('x-razorpay-event-id', eventId)
    .set('x-razorpay-signature', createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(raw).digest('hex')).send(raw)
}

test('test mode is fail-closed without test keys, rejects live keys and bypass booking', async () => {
  const body = await draft()
  await patient.post('/api/v1/appointments').send(body).expect(409)
  const key = process.env.RAZORPAY_KEY_ID
  for (const value of ['', 'rzp_live_forbidden']) {
    process.env.RAZORPAY_KEY_ID = value
    assert.equal((await patient.get('/api/v1/config')).body.paymentReady, false)
    await patient.post('/api/v1/payments/orders').send(body).expect(503)
  }
  process.env.RAZORPAY_KEY_ID = key
})
test('server-priced hold and order are idempotent, encrypted and never clinically confirmed', async () => {
  const body = await draft(), beforeCalls = orderCalls
  const result = (await patient.post('/api/appointments/hold').send(body).expect(201)).body, p = result.payment
  assert.equal(p.amount, 12000); assert.equal(p.currency, 'INR')
  assert.equal(result.keyId, 'rzp_test_mockonly')
  assert.equal(result.appointment, undefined)
  assert.equal(p.status, 'awaiting_payment')
  const repeated = await patient.post('/api/v1/payments/orders').send(body).expect(200)
  assert.equal(repeated.body.payment.id, p.id); assert.equal(orderCalls, beforeCalls + 1)
  await patient.post('/api/v1/payments/orders').send({ ...body, reason: 'Different booking intent' }).expect(409)
  const a = await db.collection('appointments').findOne({ id: p.appointmentId })
  assert.ok(!JSON.stringify(a).includes(body.reason)); assert.equal(a.status, 'payment_pending')
  assert.ok(!(await patient.get('/api/v1/workspace')).body.appointments.some(a => a.id === p.appointmentId))
  await patient.get(`/api/v1/consults/${p.appointmentId}`).expect(403)
  await clinician.post('/api/v1/prescriptions').send({ appointmentId: p.appointmentId, medication: 'Test', dose: 'Test' }).expect(409)
  await other.get(`/api/v1/payments/${p.id}`).expect(404)
  await other.post('/api/v1/payments/orders').send({ ...body, requestId: randomUUID() }).expect(409)
})
test('signature, provider ownership, currency and amount all verified before confirmation', async () => {
  const { payment: p } = await start(), fields = capture(p)
  await verify(p, { ...fields, razorpay_signature: '0'.repeat(64) }).then(r => assert.equal(r.status, 400))
  await other.post(`/api/v1/payments/${p.id}/verify`).send(fields).expect(404)
  const external = providerPayments.get(fields.razorpay_payment_id)
  external.amount = 1; assert.equal((await verify(p, fields)).status, 409); external.amount = p.amount
  external.currency = 'USD'; assert.equal((await verify(p, fields)).status, 409); external.currency = 'INR'
  external.order_id = 'order_unrelated'; assert.equal((await verify(p, fields)).status, 409); external.order_id = p.orderId
  await other.post(`/api/appointments/${p.appointmentId}/confirm`).send(fields).expect(404)
  await patient.post(`/api/appointments/${p.appointmentId}/confirm`).send({ ...fields, razorpay_signature: '0'.repeat(64) }).expect(400)
  const results = await Promise.all([patient.post(`/api/appointments/${p.appointmentId}/confirm`).send(fields), verify(p, fields)])
  assert.deepEqual(results.map(r => r.status), [200, 200])
  assert.ok(results.every(r => r.body.payment.status === 'confirmed'))
  assert.equal(await db.collection('appointments').countDocuments({ id: p.appointmentId, active: true, status: 'confirmed' }), 1)
  assert.equal(await db.collection('notifications').countDocuments({ title: 'Appointment confirmed', message: { $regex: 'Test payment captured' } }), 1)
})
test('authorized payment does not confirm until provider capture reconciliation', async () => {
  const { payment: p } = await start(), fields = capture(p, 'authorized')
  assert.equal((await verify(p, fields)).body.payment.status, 'awaiting_payment')
  Object.assign(providerPayments.get(fields.razorpay_payment_id), { status: 'captured', captured: true })
  Object.assign(orders.get(p.orderId), { status: 'paid', amount_paid: p.amount })
  const reconciled = await patient.post(`/api/v1/payments/${p.id}/reconcile`).send({}).expect(200)
  assert.equal(reconciled.body.payment.status, 'confirmed')
})
test('late capture after expiry never steals a newly reserved slot and requires refund', async () => {
  const body = await draft(), { payment: p } = await start(body)
  await db.collection('appointments').updateOne({ id: p.appointmentId }, { $set: { holdExpiresAt: new Date(Date.now() - 1) } })
  const next = await other.post('/api/v1/payments/orders').send({ ...body, requestId: randomUUID() }).expect(201)
  const fields = capture(p)
  const result = await verify(p, fields)
  assert.equal(result.status, 200); assert.equal(result.body.payment.status, 'refund_required'); assert.equal(result.body.appointment, undefined)
  assert.equal((await db.collection('appointments').findOne({ id: next.body.payment.appointmentId })).active, true)
  assert.equal((await db.collection('appointments').findOne({ id: p.appointmentId })).active, false)
  await patient.get(`/api/v1/payments/${p.id}`).expect(200)
  assert.ok(await db.collection('payments').findOne({ id: p.id }))
})
test('raw webhook signatures, duplicate delivery and callback replay are idempotent', async () => {
  const { payment: p } = await start(), fields = capture(p)
  const event = { event: 'payment.captured', payload: { payment: { entity: providerPayments.get(fields.razorpay_payment_id) } } }
  await request(app).post('/api/v1/payments/webhook/razorpay').set('x-razorpay-signature', '0'.repeat(64)).send(event).expect(400)
  const id = randomUUID()
  const results = await Promise.all([webhook(event, id), webhook(event, id), verify(p, fields)])
  assert.ok(results.every(r => r.status === 200))
  assert.equal((await db.collection('payments').findOne({ id: p.id })).status, 'confirmed')
  assert.equal(await db.collection('paymentEvents').countDocuments({ _id: id }), 1)
  assert.equal((await webhook(event, id)).body.duplicate, true)
})
test('cancel captured booking requires admin refund; uncertain refund is reconciled without repeat POST', async () => {
  const { payment: p } = await start(), fields = capture(p)
  await verify(p, fields)
  await patient.patch(`/api/v1/appointments/${p.appointmentId}/cancel`).send({}).expect(200)
  assert.equal((await patient.get(`/api/v1/payments/${p.id}`)).body.payment.status, 'refund_required')
  await patient.post(`/api/v1/admin/payments/${p.id}/refund`).send({}).expect(403)
  const beforeCalls = refundCalls; ambiguousRefund = true
  const requested = await admin.post(`/api/v1/admin/payments/${p.id}/refund`).send({}).expect(200)
  assert.equal(requested.body.payment.status, 'reconciliation_required')
  ambiguousRefund = false
  await admin.post(`/api/v1/admin/payments/${p.id}/refund`).send({}).expect(200)
  assert.equal(refundCalls, beforeCalls + 1)
  const reconciled = await admin.post(`/api/v1/admin/payments/${p.id}/reconcile`).send({}).expect(200)
  assert.equal(reconciled.body.payment.status, 'refunded')
  assert.equal(refundCalls, beforeCalls + 1)
})
test('provider order failure releases hold and client cannot retry it into another charge', async () => {
  const body = await draft(); failOrder = true
  await patient.post('/api/v1/payments/orders').send(body).expect(500)
  failOrder = false
  const payment = await db.collection('payments').findOne({ requestId: body.requestId })
  assert.equal(payment.status, 'order_failed')
  assert.equal((await db.collection('appointments').findOne({ id: payment.appointmentId })).active, false)
  const calls = orderCalls
  await patient.post('/api/v1/payments/orders').send(body).expect(200)
  assert.equal(orderCalls, calls)
  await other.post('/api/v1/payments/orders').send({ ...body, requestId: randomUUID() }).expect(201)
})
test('browser mutation metadata requires same-origin custom header, webhook remains signature-only', async () => {
  await patient.post('/api/v1/payments/orders').set('Sec-Fetch-Site', 'cross-site').send(await draft()).expect(403)
  await patient.post('/api/v1/payments/orders').set('Origin', 'http://localhost:5173').send(await draft()).expect(403)
  await patient.post('/api/v1/payments/orders').set('Origin', 'http://localhost:5173').set('X-Nexora-Request', '1').send(await draft()).expect(201)
})

test('webhook recovers order response race by provider receipt and never drops unknown orders', async () => {
  const { payment: p } = await start(), fields = capture(p)
  await db.collection('payments').updateOne({ id: p.id }, { $unset: { orderId: '' }, $set: { status: 'order_creating' } })
  const event = { event: 'payment.captured', payload: { payment: { entity: providerPayments.get(fields.razorpay_payment_id) } } }
  await webhook(event).expect(200)
  assert.equal((await db.collection('payments').findOne({ id: p.id })).status, 'confirmed')
  const missingId = randomUUID()
  await webhook({ event: 'payment.captured', payload: { payment: { entity: { order_id: 'order_missing', id: 'pay_missing' } } } }, missingId).expect(503)
  assert.equal(await db.collection('paymentEvents').findOne({ _id: missingId }), null)
  const missingRefundId = randomUUID()
  await webhook({ event: 'refund.processed', payload: { refund: { entity: { payment_id: 'pay_notyetlinked' } } } }, missingRefundId).expect(503)
  assert.equal(await db.collection('paymentEvents').findOne({ _id: missingRefundId }), null)
  const adminResult = await admin.get(`/api/v1/payments/${p.id}`).expect(200)
  assert.equal(adminResult.body.appointment, undefined)
  assert.ok(!JSON.stringify(adminResult.body).includes('Private payment consultation'))
})

test('hold quota prevents slot hoarding and refund reconciliation cannot regress terminal state', async () => {
  await start(); await start(); await start()
  await patient.post('/api/v1/payments/orders').send(await draft()).expect(429)
  const p = await db.collection('payments').findOne({ status: 'refunded', refundAttemptedAt: { $exists: true } })
  const refund = refunds.get(p.providerPaymentId)
  refund.status = 'pending'
  const result = await admin.post(`/api/v1/admin/payments/${p.id}/reconcile`).send({}).expect(200)
  assert.equal(result.body.payment.status, 'refunded')
  Object.assign(providerPayments.get(p.providerPaymentId), { status: 'refunded', amount_refunded: p.amount })
  const version = (await db.collection('appointments').findOne({ id: p.appointmentId })).version
  const fields = { razorpay_order_id: p.orderId, razorpay_payment_id: p.providerPaymentId, razorpay_signature: createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${p.orderId}|${p.providerPaymentId}`).digest('hex') }
  await verify(p, fields); await verify(p, fields)
  assert.equal((await db.collection('appointments').findOne({ id: p.appointmentId })).version, version)
})
