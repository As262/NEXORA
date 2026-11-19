import { createHmac, timingSafeEqual, randomUUID, createHash } from 'node:crypto'
import { slotsForDate } from './scheduling.js'
import rateLimit from 'express-rate-limit'

const error = (status, message) => Object.assign(new Error(message), { status })
const providerId = (value, prefix) => typeof value === 'string' && new RegExp(`^${prefix}_[A-Za-z0-9]+$`).test(value)
export const paymentMode = () => process.env.PAYMENT_MODE === 'demo' ? 'demo' : 'razorpay_test'
export function testPaymentReady() {
  return /^rzp_test_[A-Za-z0-9]+$/.test(process.env.RAZORPAY_KEY_ID || '') && Boolean(process.env.RAZORPAY_KEY_SECRET)
}
export function signatureMatches(body, signature, secret) {
  if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false
  const expected = createHmac('sha256', secret).update(body).digest()
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'))
}
export function razorpayProvider() {
  async function call(path, method = 'GET', body) {
    if (!testPaymentReady()) throw error(503, 'Configure Razorpay TEST keys. Live keys are not supported.')
    let response
    try {
      response = await fetch(`https://api.razorpay.com/v1/${path}`, { method,
        headers: { Authorization: `Basic ${Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64')}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(12000) })
    } catch { throw error(503, 'Payment provider could not be reached. Reconcile the payment before retrying.') }
    const result = await response.json().catch(() => null)
    if (!response.ok || !result) throw error(502, 'Payment provider request failed. Check test-mode configuration or reconcile this payment.')
    return result
  }
  return {
    createOrder: body => call('orders', 'POST', body),
    fetchOrder: id => call(`orders/${encodeURIComponent(id)}`),
    fetchPayment: id => call(`payments/${encodeURIComponent(id)}`),
    orderPayments: id => call(`orders/${encodeURIComponent(id)}/payments`),
    refund: (id, body) => call(`payments/${encodeURIComponent(id)}/refund`, 'POST', body),
    refunds: id => call(`payments/${encodeURIComponent(id)}/refunds?count=100`),
  }
}

export function registerPaymentRoutes({ app, db, encryption, guard, schedulingWrite, availableDoctor, assertSlotFree, visibleAppointment, text, provider = razorpayProvider() }) {
  const c = name => db.collection(name)
  const ready = () => { if (paymentMode() !== 'razorpay_test' || !testPaymentReady()) throw error(503, 'Razorpay TEST checkout is not configured. Ask the administrator to configure test keys.') }
  const publicPayment = p => ({ id: p.id, appointmentId: p.appointmentId, status: p.status, amount: p.amount, currency: p.currency,
    doctorId: p.doctorId, date: p.date, time: p.time, orderId: p.orderId, holdExpiresAt: p.holdExpiresAt, refundId: p.refundId, paymentId: p.providerPaymentId, createdAt: p.createdAt })
  async function view(p, user) {
    const a = user?.role === 'patient' && user.id === p.patientId && ['confirmed', 'refund_required', 'refund_processing', 'refunded', 'reconciliation_required', 'refund_failed'].includes(p.status) && await c('appointments').findOne({ id: p.appointmentId, status: { $nin: ['payment_pending', 'payment_expired'] } })
    return { payment: publicPayment(p), ...(a ? { appointment: visibleAppointment(a) } : {}) }
  }
  async function owned(id, user) {
    const p = await c('payments').findOne({ id, ...(user.role === 'admin' ? {} : { patientId: user.id }) })
    if (!p) throw error(404, 'Payment not found.')
    return p
  }
  async function recordProviderPayment(p, paymentId) {
    if (!providerId(paymentId, 'pay')) throw error(400, 'Invalid provider payment identifier.')
    const [payment, order] = await Promise.all([provider.fetchPayment(paymentId), provider.fetchOrder(p.orderId)])
    if (payment.id !== paymentId || payment.order_id !== p.orderId || payment.amount !== p.amount || payment.currency !== 'INR'
      || order.id !== p.orderId || order.amount !== p.amount || order.currency !== 'INR' || order.receipt !== p.id) throw error(409, 'Payment details do not match the server order.')
    if (payment.status === 'refunded' || payment.amount_refunded > 0) {
      if (payment.amount_refunded !== p.amount) throw error(409, 'A partial refund requires administrator reconciliation.')
      return schedulingWrite(null, async session => {
        const current = await c('payments').findOne({ id: p.id }, { session })
        if (current.providerPaymentId && current.providerPaymentId !== paymentId) throw error(409, 'This order already has a different payment. Administrator reconciliation is required.')
        if (current.status === 'refunded') return current
        await c('payments').updateOne({ id: p.id }, { $set: { status: 'refunded', providerPaymentId: paymentId, updatedAt: new Date() } }, { session })
        await c('appointments').updateOne({ id: p.appointmentId }, { $set: { active: false, status: 'cancelled', paymentStatus: 'Razorpay TEST refunded' }, $inc: { version: 1 } }, { session })
        return { ...current, status: 'refunded', providerPaymentId: paymentId }
      })
    }
    if (payment.status !== 'captured' || payment.captured === false || order.status !== 'paid' || order.amount_paid !== p.amount) return p
    return schedulingWrite(null, async session => {
      const current = await c('payments').findOne({ id: p.id }, { session })
      if (current.providerPaymentId && current.providerPaymentId !== paymentId) throw error(409, 'This order already has a different payment. Administrator reconciliation is required.')
      if (['confirmed', 'refund_required', 'refund_processing', 'refunded', 'refund_failed', 'reconciliation_required'].includes(current.status)) return current
      const a = await c('appointments').findOne({ id: p.appointmentId }, { session })
      const patient = await c('users').findOne({ id: p.patientId, role: 'patient', disabled: { $ne: true } }, { session })
      let confirmable = a?.active && a.status === 'payment_pending' && a.holdExpiresAt > new Date() && a.startAt > new Date() && patient
      if (confirmable) {
        try { await availableDoctor(a.doctorId, session); await assertSlotFree(a, a.doctorId, a.patientId, session, a.id) } catch (e) { if (e.status !== 409) throw e; confirmable = false }
      }
      const status = confirmable ? 'confirmed' : 'refund_required'
      await c('payments').updateOne({ id: p.id }, { $set: { status, providerPaymentId: paymentId, capturedAt: new Date(), updatedAt: new Date() } }, { session })
      await c('appointments').updateOne({ id: p.appointmentId }, { $set: { active: Boolean(confirmable), status: confirmable ? 'confirmed' : 'payment_expired', paymentStatus: confirmable ? 'Razorpay TEST captured' : 'Razorpay TEST refund required' }, $inc: { version: 1 } }, { session })
      await c('notifications').insertOne({ id: randomUUID(), userId: p.patientId, title: confirmable ? 'Appointment confirmed' : 'Payment requires refund', message: confirmable ? `${a.date} ${a.time} IST. Test payment captured.` : 'The test payment arrived after the booking could be confirmed. No appointment was booked; an administrator must process the test refund.', read: false, type: 'payment', time: 'Just now', createdAt: new Date() }, { session })
      return { ...current, status, providerPaymentId: paymentId }
    })
  }
  async function reconcile(p) {
    if (!p.orderId) return p
    if (p.refundAttemptedAt) return reconcileRefund(p)
    const results = await provider.orderPayments(p.orderId)
    const payment = (results.items || []).find(item => ['captured', 'refunded'].includes(item.status))
    return payment ? recordProviderPayment(p, payment.id) : p
  }
  async function reconcileRefund(p) {
    if (!p.providerPaymentId) return p
    const list = await provider.refunds(p.providerPaymentId)
    const refund = (list.items || []).find(r => r.id === p.refundId || r.receipt === p.id)
    if (!refund) return p // Uncertain POSTs must never be blindly reissued.
    if (refund.payment_id !== p.providerPaymentId || refund.amount !== p.amount || refund.currency !== 'INR') throw error(409, 'Refund details do not match. Reconcile manually in Razorpay TEST dashboard.')
    const status = refund.status === 'processed' ? 'refunded' : refund.status === 'failed' ? 'refund_failed' : 'refund_processing'
    return schedulingWrite(null, async session => {
      const current = await c('payments').findOne({ id: p.id }, { session })
      if (current.status === 'refunded') return current
      await c('payments').updateOne({ id: p.id }, { $set: { status, refundId: refund.id, updatedAt: new Date() } }, { session })
      await c('appointments').updateOne({ id: p.appointmentId }, { $set: { paymentStatus: `Razorpay TEST ${status.replaceAll('_', ' ')}` } }, { session })
      return { ...p, status, refundId: refund.id }
    })
  }
  const checkoutLimit = rateLimit({ windowMs: 15 * 60000, limit: 30, keyGenerator: req => req.user.id, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many checkout attempts. Wait before trying again.' } })
  app.post('/api/v1/payments/orders', guard('patient'), checkoutLimit, async (req, res) => {
    ready()
    const requestId = text(req.body.requestId, 16, 80)
    if (!/^[A-Za-z0-9_-]+$/.test(requestId)) throw error(400, 'Use a unique checkout request identifier.')
    let created = false
    const requestFingerprint = createHash('sha256').update(JSON.stringify([req.body.doctorId, req.body.date, req.body.time, req.body.mode || 'video', req.body.reason, req.body.intakeNotes || ''])).digest('hex')
    let p = await schedulingWrite(req.user, async (session, patient) => {
      created = false
      const prior = await c('payments').findOne({ patientId: patient.id, requestId }, { session })
      if (prior) {
        if (prior.requestFingerprint !== requestFingerprint) throw error(409, 'This checkout identifier belongs to different appointment details. Start a new checkout.')
        return prior
      }
      if (await c('appointments').countDocuments({ patientId: patient.id, status: 'payment_pending', active: true }, { session }) >= 3) throw error(429, 'Finish or wait for an existing checkout to expire before reserving more appointments.')
      const doctor = await availableDoctor(text(req.body.doctorId), session)
      const slot = slotsForDate(doctor, text(req.body.date, 10, 10)).find(s => s.time === req.body.time)
      if (!slot) throw error(409, 'This appointment time is no longer available.')
      await assertSlotFree(slot, doctor.id, patient.id, session)
      if (!['video', 'in-person'].includes(req.body.mode || 'video')) throw error(400, 'Choose video or in-person.')
      const amount = Math.round(doctor.feeInr * 100)
      if (!Number.isSafeInteger(amount) || amount < 100 || amount > 10000000) throw error(503, 'The clinician test fee must be configured in INR.')
      const id = `nx_${randomUUID().replaceAll('-', '')}`
      const holdExpiresAt = new Date(Math.min(Date.now() + 10 * 60000, slot.startAt.getTime()))
      const appointmentId = `apt-${randomUUID()}`
      const value = { id, requestId, requestFingerprint, patientId: patient.id, doctorId: doctor.id, date: slot.date, time: slot.time, appointmentId, amount, currency: 'INR', status: 'order_creating', holdExpiresAt, createdAt: new Date() }
      await c('payments').insertOne(value, { session })
      await c('appointments').insertOne({ id: appointmentId, patientId: patient.id, patientName: patient.name, doctorId: doctor.id, ...slot,
        version: 0, active: true, status: 'payment_pending', mode: req.body.mode === 'in-person' ? 'In-person examination' : 'HD video consultation', location: doctor.facility,
        paymentId: id, paymentStatus: 'Razorpay TEST payment pending', holdExpiresAt, questionnaire: 'Complete',
        clinical: encryption.encrypt({ reason: text(req.body.reason, 3, 500), intakeNotes: typeof req.body.intakeNotes === 'string' ? req.body.intakeNotes.slice(0, 2000) : '' }), createdAt: new Date() }, { session })
      created = true
      return value
    })
    if (created) {
      try {
        const order = await provider.createOrder({ amount: p.amount, currency: 'INR', receipt: p.id, partial_payment: false, notes: { nexora_payment_id: p.id } })
        if (!providerId(order.id, 'order') || order.amount !== p.amount || order.currency !== 'INR' || order.receipt !== p.id) throw error(502, 'Payment provider returned an invalid order.')
        p = await schedulingWrite(null, async session => {
          const current = await c('payments').findOne({ id: p.id }, { session })
          const changes = { orderId: order.id, ...(current.status === 'order_creating' ? { status: 'awaiting_payment' } : {}) }
          await c('payments').updateOne({ id: p.id }, { $set: changes }, { session })
          return { ...current, ...changes }
        })
      } catch (e) {
        await schedulingWrite(null, async session => {
          await c('payments').updateOne({ id: p.id, status: 'order_creating' }, { $set: { status: 'order_failed' } }, { session })
          await c('appointments').updateOne({ id: p.appointmentId, status: 'payment_pending' }, { $set: { active: false, status: 'payment_expired' } }, { session })
        })
        throw e
      }
    }
    res.status(created ? 201 : 200).json({ ...await view(p, req.user), keyId: process.env.RAZORPAY_KEY_ID })
  })
  app.get('/api/v1/payments/:id', guard('patient', 'admin'), async (req, res) => {
    await schedulingWrite(null, async () => {})
    res.json(await view(await owned(req.params.id, req.user), req.user))
  })
  app.post('/api/v1/payments/:id/verify', guard('patient'), async (req, res) => {
    ready()
    const p = await owned(req.params.id, req.user)
    if (!p.orderId || req.body.razorpay_order_id !== p.orderId || !providerId(req.body.razorpay_payment_id, 'pay')
      || !signatureMatches(`${p.orderId}|${req.body.razorpay_payment_id}`, req.body.razorpay_signature, process.env.RAZORPAY_KEY_SECRET)) throw error(400, 'The payment signature could not be verified.')
    res.json(await view(await recordProviderPayment(p, req.body.razorpay_payment_id), req.user))
  })
  app.post('/api/v1/payments/:id/reconcile', guard('patient', 'admin'), async (req, res) => {
    ready(); await schedulingWrite(null, async () => {})
    res.json(await view(await reconcile(await owned(req.params.id, req.user)), req.user))
  })
  app.get('/api/v1/admin/payments', guard('admin'), async (_req, res) => {
    await schedulingWrite(null, async () => {})
    res.json({ payments: (await c('payments').find().sort({ createdAt: -1 }).limit(200).toArray()).map(publicPayment) })
  })
  app.get('/api/v1/doctor/earnings', guard('doctor'), async (req, res) => {
    const payments = await c('payments').find({ doctorId: req.user.doctorId || '__unassigned__', providerPaymentId: { $exists: true } }).sort({ createdAt: -1 }).limit(500).toArray()
    const total = status => payments.filter(p => status.includes(p.status)).reduce((sum, p) => sum + p.amount, 0)
    res.json({ currency: 'INR', mode: 'razorpay_test', captured: total(['confirmed']), refunded: total(['refunded']), pendingRefund: total(['refund_required', 'refund_processing', 'refund_failed', 'reconciliation_required']), payments: payments.map(publicPayment) })
  })
  app.post('/api/v1/admin/payments/:id/reconcile', guard('admin'), async (req, res) => {
    ready(); res.json(await view(await reconcile(await owned(req.params.id, req.user))))
  })
  app.post('/api/v1/admin/payments/:id/refund', guard('admin'), async (req, res) => {
    ready()
    let submit = false
    let p = await schedulingWrite(req.user, async session => {
      submit = false
      const value = await c('payments').findOne({ id: req.params.id }, { session })
      if (!value) throw error(404, 'Payment not found.')
      if (value.refundAttemptedAt) return value
      if (value.status !== 'refund_required' || !value.providerPaymentId) throw error(409, 'This payment is not awaiting a refund.')
      submit = true
      const changes = { status: 'refund_processing', refundAttemptedAt: new Date(), refundRequestedBy: req.user.id }
      await c('payments').updateOne({ id: value.id }, { $set: changes }, { session })
      return { ...value, ...changes }
    })
    if (submit) {
      try {
        const refund = await provider.refund(p.providerPaymentId, { amount: p.amount, speed: 'normal', receipt: p.id, notes: { nexora_payment_id: p.id } })
        if (!providerId(refund.id, 'rfnd') || refund.payment_id !== p.providerPaymentId || refund.amount !== p.amount || refund.currency !== 'INR') throw error(502, 'Unexpected refund response. Reconciliation is required.')
        const status = refund.status === 'processed' ? 'refunded' : refund.status === 'failed' ? 'refund_failed' : 'refund_processing'
        p = await schedulingWrite(null, async session => {
          const current = await c('payments').findOne({ id: p.id }, { session })
          if (current.status === 'refunded') return current
          await c('payments').updateOne({ id: p.id }, { $set: { status, refundId: refund.id } }, { session })
          await c('appointments').updateOne({ id: p.appointmentId }, { $set: { paymentStatus: `Razorpay TEST ${status.replaceAll('_', ' ')}` } }, { session })
          return { ...current, status, refundId: refund.id }
        })
      } catch {
        p = await schedulingWrite(null, async session => {
          const current = await c('payments').findOne({ id: p.id }, { session })
          if (['refunded', 'refund_failed'].includes(current.status)) return current
          await c('payments').updateOne({ id: p.id }, { $set: { status: 'reconciliation_required' } }, { session })
          return { ...current, status: 'reconciliation_required' }
        })
      }
    }
    res.json(await view(p))
  })
  app.post('/api/v1/payments/webhook/razorpay', async (req, res) => {
    ready()
    if (!req.rawBody || !signatureMatches(req.rawBody, req.get('x-razorpay-signature'), process.env.RAZORPAY_WEBHOOK_SECRET)) throw error(400, 'Invalid webhook signature.')
    const hash = createHash('sha256').update(req.rawBody).digest('hex')
    const eventId = req.get('x-razorpay-event-id') || hash
    if (eventId.length > 200) throw error(400, 'Invalid webhook identifier.')
    const previous = await c('paymentEvents').findOne({ _id: eventId, processed: true })
    if (previous) {
      if (previous.hash !== hash) throw error(409, 'Webhook event identifier was reused with different content.')
      return res.json({ ok: true, duplicate: true })
    }
    const event = req.body
    const paymentEntity = event.payload?.payment?.entity
    const refundEntity = event.payload?.refund?.entity
    const orderId = paymentEntity?.order_id || event.payload?.order?.entity?.id
    let p = typeof orderId === 'string' ? await c('payments').findOne({ orderId }) : refundEntity?.payment_id ? await c('payments').findOne({ providerPaymentId: String(refundEntity.payment_id) }) : null
    if (!p && providerId(orderId, 'order') && ['payment.captured', 'payment.authorized', 'order.paid'].includes(event.event)) {
      // A webhook can beat the create-order response or recover an uncertain
      // response. Bind only after authenticated provider lookup of our receipt.
      const order = await provider.fetchOrder(orderId)
      const candidate = typeof order?.receipt === 'string' && await c('payments').findOne({ id: order.receipt })
      if (!candidate || order.amount !== candidate.amount || order.currency !== 'INR' || order.id !== orderId) throw error(503, 'Order reconciliation is pending. Retry this webhook.')
      p = await schedulingWrite(null, async session => {
        const current = await c('payments').findOne({ id: candidate.id }, { session })
        if (current.orderId && current.orderId !== orderId) throw error(409, 'Provider order does not match the payment record.')
        await c('payments').updateOne({ id: current.id }, { $set: { orderId } }, { session })
        return { ...current, orderId }
      })
    }
    if (!p && event.event?.startsWith('refund.') && providerId(refundEntity?.payment_id, 'pay')) throw error(503, 'Refund reconciliation is pending. Retry after the payment is linked.')
    if (p) {
      if (event.event?.startsWith('refund.')) await reconcileRefund(p)
      else if (paymentEntity?.id && ['payment.captured', 'payment.authorized', 'order.paid'].includes(event.event)) await recordProviderPayment(p, paymentEntity.id)
      else if (event.event === 'order.paid') await reconcile(p)
    }
    // State transitions are idempotent under the scheduling transaction even if
    // concurrent deliveries pass this marker. Record only after successful work.
    await c('paymentEvents').updateOne({ _id: eventId }, { $setOnInsert: { hash, event: String(event.event || ''), processed: true, createdAt: new Date() } }, { upsert: true })
    res.json({ ok: true })
  })
  return { expire: () => schedulingWrite(null, async () => {}) }
}
