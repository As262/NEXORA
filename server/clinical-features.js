import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { consultationOpen } from './scheduling.js'

const signatureMessage = (document, signedAt, keyId) => JSON.stringify({
  format: 'nexora-prescription-v1', id: document.id, patientId: document.patientId,
  doctorId: document.doctorId, appointmentId: document.appointmentId,
  createdAt: new Date(document.createdAt).toISOString(), encrypted: document.encrypted, signedAt, keyId,
})
const signingKey = keyId => {
  if (keyId === 'dedicated-v1') {
    if (!process.env.PRESCRIPTION_SIGNING_KEY || process.env.PRESCRIPTION_SIGNING_KEY.length < 32) throw new Error('Prescription signing key is not configured.')
    return process.env.PRESCRIPTION_SIGNING_KEY
  }
  if (keyId !== 'encryption-derived-v1') throw new Error('Unknown prescription signing key.')
  if (!process.env.ENCRYPTION_KEY || process.env.ENCRYPTION_KEY.length < 32) throw new Error('Prescription signing key is not configured.')
  return createHmac('sha256', process.env.ENCRYPTION_KEY).update('nexora-prescription-integrity-v1').digest()
}
export function signPrescription(document) {
  const signedAt = new Date().toISOString()
  const keyId = process.env.PRESCRIPTION_SIGNING_KEY ? 'dedicated-v1' : 'encryption-derived-v1'
  return { algorithm: 'HMAC-SHA256', format: 'nexora-prescription-v1', signedAt, keyId, signature: createHmac('sha256', signingKey(keyId)).update(signatureMessage(document, signedAt, keyId)).digest('hex') }
}
export function verifyPrescription(document) {
  if (!document.integrity) return { valid: null, status: 'unsigned', message: 'This older prescription has no integrity signature.' }
  let valid
  try {
    const expected = createHmac('sha256', signingKey(document.integrity.keyId)).update(signatureMessage(document, document.integrity.signedAt, document.integrity.keyId)).digest()
    const supplied = Buffer.from(document.integrity.signature || '', 'hex')
    valid = document.integrity.algorithm === 'HMAC-SHA256' && document.integrity.format === 'nexora-prescription-v1' && supplied.length === expected.length && timingSafeEqual(supplied, expected)
  } catch { valid = false }
  return { valid, status: valid ? 'verified' : 'invalid', signedAt: document.integrity.signedAt, message: valid ? 'Server integrity verified. This is not a certified clinician digital signature or pharmacy authorization.' : 'Prescription integrity verification failed. Contact the clinic.' }
}

export function decodeUpload(input, fail) {
  if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 150 || typeof input.data !== 'string' || input.data.length > 2800000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(input.data)) throw fail(400, 'Provide a PDF, PNG or JPEG up to 2 MB.')
  const bytes = Buffer.from(input.data, 'base64')
  const magic = input.type === 'application/pdf' ? bytes.subarray(0, 5).toString() === '%PDF-'
    : input.type === 'image/png' ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : input.type === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
  if (!magic || !bytes.length || bytes.length > 2 * 1024 * 1024) throw fail(400, 'File contents must match PDF, PNG or JPEG, up to 2 MB.')
  const name = Array.from(input.name, char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 || '/\\'.includes(char) ? '_' : char).join('').trim()
  return { name, type: input.type, data: bytes.toString('base64'), size: bytes.length }
}

export function registerClinicalRoutes({ app, db, encryption, guard, audit, fail, ownAppointment, availableDoctor, schedulingWrite }) {
  async function consultation(req, allowHistory = false) {
    const appointment = await ownAppointment(req, req.params.id)
    if (allowHistory && appointment.status === 'completed') return appointment
    if (!consultationOpen(appointment) || appointment.status === 'payment_pending') throw fail(403, 'File sharing is available only during an active video consultation.')
    await availableDoctor(appointment.doctorId)
    return appointment
  }
  const metadata = document => {
    const { name, type, size } = encryption.decrypt(document.encrypted)
    return { id: document.id, name, type, size, authorId: document.authorId, createdAt: document.createdAt }
  }
  app.get('/api/v1/consults/:id/files', guard('patient', 'doctor'), async (req, res) => {
    await consultation(req, true)
    const files = await db.collection('consultFiles').find({ appointmentId: req.params.id }).sort({ createdAt: 1 }).limit(20).toArray()
    res.json({ files: files.map(metadata) })
  })
  app.post('/api/v1/consults/:id/files', guard('patient', 'doctor'), async (req, res) => {
    const appointment = await consultation(req)
    const file = decodeUpload(req.body, fail)
    // One-document quota increment is atomic even when several uploads race.
    const document = { id: `file-${randomUUID()}`, appointmentId: appointment.id, authorId: req.user.id, createdAt: new Date(), encrypted: encryption.encrypt(file) }
    await schedulingWrite(req.user, async (session, user) => {
      const current = await db.collection('appointments').findOne({ id: appointment.id }, { session })
      if (!consultationOpen(current) || current.status === 'payment_pending' || !(user.role === 'patient' ? current.patientId === user.id : current.doctorId === user.doctorId)) throw fail(409, 'Consultation access changed. Refresh and retry.')
      await availableDoctor(current.doctorId, session)
      const quota = await db.collection('appointments').updateOne({ id: current.id, $or: [{ sharedFileCount: { $exists: false } }, { sharedFileCount: { $lt: 20 } }] }, { $inc: { sharedFileCount: 1 } }, { session })
      if (!quota.modifiedCount) throw fail(409, 'This consultation has reached its 20-file limit.')
      await db.collection('consultFiles').insertOne(document, { session })
    })
    await audit(req.user, 'Shared consultation file', document.id)
    res.status(201).json({ file: metadata(document) })
  })
  app.get('/api/v1/consults/:id/files/:fileId', guard('patient', 'doctor'), async (req, res) => {
    await consultation(req, true)
    const document = await db.collection('consultFiles').findOne({ id: req.params.fileId, appointmentId: req.params.id })
    if (!document) throw fail(404, 'File not found.')
    const file = encryption.decrypt(document.encrypted)
    await audit(req.user, 'Downloaded consultation file', document.id)
    res.set({ 'Content-Type': file.type, 'Content-Disposition': `attachment; filename="consultation-file"; filename*=UTF-8''${encodeURIComponent(file.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }).send(Buffer.from(file.data, 'base64'))
  })
  app.get('/api/v1/prescriptions/:id/verify', guard('patient', 'doctor'), async (req, res) => {
    const document = await db.collection('prescriptions').findOne({ id: req.params.id })
    if (!document || !(req.user.role === 'patient' ? document.patientId === req.user.id : document.doctorId === req.user.doctorId)) throw fail(404, 'Prescription not found.')
    await audit(req.user, 'Verified prescription integrity', document.id)
    res.set('Cache-Control', 'private, no-store').json(verifyPrescription(document))
  })
  app.get('/api/v1/notification-preferences', guard(), (req, res) => res.json({ preferences: { appointmentEmail: req.user.notificationPreferences?.appointmentEmail === true } }))
  app.put('/api/v1/notification-preferences', guard(), async (req, res) => {
    const appointmentEmail = req.body.preferences?.appointmentEmail ?? req.body.appointmentEmail
    if (typeof appointmentEmail !== 'boolean') throw fail(400, 'Choose whether to receive appointment emails.')
    const preferences = { appointmentEmail }
    await db.collection('users').updateOne({ id: req.user.id }, { $set: { 'notificationPreferences.appointmentEmail': preferences.appointmentEmail } })
    await audit(req.user, 'Updated reminder preferences', req.user.id)
    res.json({ preferences })
  })
}

// An outbox survives restarts. Email delivery is at-least-once: a provider may
// accept a message immediately before a worker crashes. Its stable Message-ID
// helps deduplication but cannot guarantee it across all SMTP providers.
export async function runReminderBatch({ db, mailer, smsSender, encryption, now = new Date(), maxJobs = 50 }) {
  const jobs = db.collection('reminderJobs')
  await jobs.updateMany({ status: 'processing', attempts: { $gte: 5 }, leaseUntil: { $lte: now } }, { $set: { status: 'failed', errorCode: 'WORKER_LEASE_EXPIRED' }, $unset: { claim: '', leaseUntil: '' } })
  const eligible = await db.collection('appointments').find({ active: true, status: 'confirmed', startAt: { $gt: now, $lte: new Date(now.getTime() + 86400000) } }).limit(1000).toArray()
  for (const appointment of eligible) {
    const window = appointment.startAt.getTime() - now.getTime() <= 3600000 ? '1h' : '24h'
    const key = createHash('sha256').update(`${appointment.id}:${appointment.version || 0}:${appointment.startAt.toISOString()}:${window}`).digest('hex')
    await jobs.updateOne({ _id: key }, { $setOnInsert: { appointmentId: appointment.id, patientId: appointment.patientId, startAt: appointment.startAt, version: appointment.version || 0, window, status: 'pending', attempts: 0, nextAttemptAt: now, createdAt: now } }, { upsert: true })
  }
  const summary = { completed: 0, suppressed: 0, retried: 0 }
  for (let i = 0; i < Math.min(Math.max(maxJobs, 1), 100); i++) {
    const claim = randomUUID()
    const job = await jobs.findOneAndUpdate({ attempts: { $lt: 5 }, $or: [{ status: { $in: ['pending', 'retry'] }, nextAttemptAt: { $lte: now } }, { status: 'processing', leaseUntil: { $lte: now } }] }, { $set: { status: 'processing', claim, leaseUntil: new Date(now.getTime() + 300000) }, $inc: { attempts: 1 } }, { sort: { nextAttemptAt: 1 }, returnDocument: 'after' })
    if (!job) break
    const finish = changes => jobs.updateOne({ _id: job._id, claim }, { $set: changes, $unset: { claim: '', leaseUntil: '' } })
    try {
      const appointment = await db.collection('appointments').findOne({ id: job.appointmentId, active: true, status: 'confirmed', startAt: job.startAt })
      const user = await db.collection('users').findOne({ id: job.patientId, disabled: { $ne: true }, role: 'patient' })
      const clinician = appointment && await db.collection('doctors').findOne({ id: appointment.doctorId, approved: true })
      const clinicianAccount = clinician && await db.collection('users').findOne({ doctorId: clinician.id, role: 'doctor', disabled: { $ne: true } })
      if (!appointment || !user || !clinicianAccount || (appointment.version || 0) !== job.version || appointment.startAt <= now) { await finish({ status: 'suppressed', completedAt: now }); summary.suppressed++; continue }
      const when = appointment.startAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })
      const body = `Your NEXORA appointment is scheduled for ${when} IST. Sign in to review its details.`
      await db.collection('notifications').updateOne({ _id: `reminder-${job._id}` }, { $setOnInsert: { id: `reminder-${job._id}`, userId: user.id, type: 'appointment', title: 'Upcoming appointment', message: body, read: false, time: 'Just now', createdAt: now } }, { upsert: true })
      if (user.notificationPreferences?.appointmentEmail === true && !job.emailSentAt) {
        if (!mailer) throw new Error('MAIL_NOT_CONFIGURED')
        await mailer.sendMail({ from: process.env.SMTP_FROM || 'NEXORA <noreply@example.invalid>', to: user.email, subject: 'NEXORA appointment reminder', text: body, messageId: `<reminder-${job._id}@nexora.local>` })
        await jobs.updateOne({ _id: job._id, claim }, { $set: { emailSentAt: now } })
      }
      if (user.notificationPreferences?.appointmentSms === true && user.smsPhoneVerifiedAt && user.smsPhoneEncrypted && !job.smsSentAt) {
        if (!smsSender || !encryption) throw new Error('SMS_NOT_CONFIGURED')
        await smsSender.send({ to: encryption.decrypt(user.smsPhoneEncrypted), body })
        await jobs.updateOne({ _id: job._id, claim }, { $set: { smsSentAt: now } })
      }
      await finish({ status: 'completed', completedAt: now }); summary.completed++
    } catch (error) {
      await finish({ status: job.attempts >= 5 ? 'failed' : 'retry', nextAttemptAt: new Date(now.getTime() + Math.min(60, 2 ** job.attempts) * 60000), errorCode: ['MAIL_NOT_CONFIGURED', 'SMS_NOT_CONFIGURED'].includes(error.message) ? error.message : 'DELIVERY_FAILED' })
      summary.retried++
    }
  }
  return summary
}

// Report only. Never automatically erase patient records or clinical history.
export async function retentionDryRun(db, now = new Date()) {
  const before = new Date(now.getTime() - 90 * 86400000)
  return { dryRun: true, policy: 'Review nonclinical delivery jobs older than 90 days; no deletion performed.', reminderJobs: await db.collection('reminderJobs').countDocuments({ status: { $in: ['completed', 'suppressed', 'failed'] }, createdAt: { $lt: before } }) }
}
