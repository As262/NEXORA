import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import { OAuth2Client } from 'google-auth-library'
import { randomUUID, randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import nodemailer from 'nodemailer'
import PDFDocument from 'pdfkit'
import { hashPassword, verifyPassword, digest } from './security.js'
import { slotsForDate, validateAvailability, validateScheduleSettings, consultationOpen } from './scheduling.js'
import { registerPaymentRoutes, paymentMode, testPaymentReady } from './payments.js'
import { registerClinicalRoutes, signPrescription, verifyPrescription, decodeUpload } from './clinical-features.js'
import { registerMedicineRoutes } from './medicines.js'
import { registerDoctorProfileRoutes } from './doctor-profiles.js'
import { createConsultationToken, consultationTransport } from './consultation-access.js'
import { registerSmsRoutes } from './sms.js'
import { signPrescriptionPdf } from './pdf-signing.js'

const fail = (status, message) => Object.assign(new Error(message), { status })
const clean = ({ _id, ...value }) => value
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, role: u.role, picture: u.picture || '', doctorId: u.doctorId })
const text = (v, min = 1, max = 500) => {
  if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw fail(400, 'Please provide valid form values.')
  return v.trim()
}
const emailAddress = value => {
  const email = text(value, 3, 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'A valid email is required.')
  return email
}

export function createApp({ db, encryption, googleVerifier, mailer, paymentProvider, smsSender, phoneVerifier }) {
  const app = express()
  const origin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
  const secret = process.env.JWT_SECRET
  const google = new OAuth2Client(process.env.GOOGLE_CLIENT_ID)
  const c = name => db.collection(name)
  const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' }
  app.use((req, _res, next) => { req.url = req.url.replace(/^\/api\/(doctors|appointments|consults|prescriptions|records)(?=\/|\?|$)/, '/api/v1/$1'); next() })
  app.set('trust proxy', 1)
  app.use(helmet({ contentSecurityPolicy: process.env.NODE_ENV === 'production' ? { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client', 'https://checkout.razorpay.com'],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://accounts.google.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com'], imgSrc: ["'self'", 'data:', 'https:'],
    connectSrc: ["'self'", 'https://accounts.google.com', 'https://*.razorpay.com'],
    frameSrc: ['https://accounts.google.com', 'https://*.razorpay.com'], mediaSrc: ["'self'", 'blob:'],
    objectSrc: ["'none'"], baseUri: ["'self'"], formAction: ["'self'"], frameAncestors: ["'none'"],
  } } : false, crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, referrerPolicy: { policy: process.env.NODE_ENV === 'production' ? 'strict-origin-when-cross-origin' : 'no-referrer-when-downgrade' } }))
  app.use(cors({ origin, credentials: true }), express.json({ limit: '3mb', verify: (req, _res, buffer) => { if (req.originalUrl === '/api/v1/payments/webhook/razorpay') req.rawBody = Buffer.from(buffer) } }), cookieParser())
  app.use('/api', (req, _res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.originalUrl !== '/api/v1/payments/webhook/razorpay') {
      if (req.headers.origin && req.headers.origin !== origin) return next(fail(403, 'Request origin is not allowed.'))
      if (req.get('sec-fetch-site') === 'cross-site') return next(fail(403, 'Cross-site requests are not allowed.'))
      if ((req.headers.origin || req.get('sec-fetch-site')) && req.get('x-nexora-request') !== '1') return next(fail(403, 'Use the NEXORA application to submit this request.'))
      if (Number(req.get('content-length')) > 0 && !req.is('application/json')) return next(fail(415, 'API requests must use JSON.'))
    }
    next()
  })
  app.use('/api/v1/auth', rateLimit({ windowMs: 15 * 60000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false,
    skip: req => ['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path === '/logout',
    message: { error: 'Too many attempts. Try again later.' } }))
  async function audit(user, action, resource) {
    await c('auditLogs').insertOne({ id: randomUUID(), timestamp: new Date().toISOString(), actor: user.name, actorId: user.id, action, resource, method: 'Authenticated session', result: 'Success' })
  }
  async function notify(userId, title, message, type = 'appointment') {
    await c('notifications').insertOne({ id: randomUUID(), userId, title, message, type, read: false, time: 'Just now', createdAt: new Date() })
  }
  async function authenticateSession(token) {
    let payload
    try { payload = jwt.verify(token, secret, { issuer: 'nexora', audience: 'nexora-web', algorithms: ['HS256'] }) } catch { throw fail(401, 'Please sign in again.') }
    const session = await c('sessions').findOne({ id: payload.jti, userId: payload.sub, expiresAt: { $gt: new Date() } })
    const user = session && await c('users').findOne({ id: payload.sub, disabled: { $ne: true } })
    if (!user) throw fail(401, 'Please sign in again.')
    return user
  }
  async function establish(user, res) {
    const id = randomUUID()
    await c('sessions').insertOne({ id, userId: user.id, expiresAt: new Date(Date.now() + 8 * 3600000) })
    res.cookie('nexora_session', jwt.sign({}, secret, { subject: user.id, jwtid: id, expiresIn: '8h', issuer: 'nexora', audience: 'nexora-web' }), { ...cookieOptions, maxAge: 8 * 3600000 })
    await audit(user, 'Signed in', user.id)
    return res.json({ user: publicUser(user) })
  }
  const guard = (...roles) => async (req, _res, next) => {
    try { req.user = await authenticateSession(req.cookies.nexora_session); if (roles.length && !roles.includes(req.user.role)) throw fail(403, 'Your role cannot perform this action.'); next() } catch (error) { next(error) }
  }
  // All schedule/access changes share a durable transaction write. MongoDB retries
  // write conflicts with a fresh snapshot, including across multiple app instances.
  // This deliberately favors simple correctness over scheduling write throughput.
  async function schedulingWrite(actor, operation) {
    const session = db.client.startSession()
    try {
      return await session.withTransaction(async () => {
        await c('scheduleLocks').updateOne({ _id: 'scheduling' }, { $inc: { revision: 1 } }, { session })
        const expired = await c('appointments').find({ status: 'payment_pending', active: true, holdExpiresAt: { $lte: new Date() } }, { session }).project({ paymentId: 1 }).toArray()
        if (expired.length) {
          await c('appointments').updateMany({ paymentId: { $in: expired.map(a => a.paymentId) }, status: 'payment_pending' }, { $set: { active: false, status: 'payment_expired', paymentStatus: 'Razorpay TEST checkout expired' } }, { session })
          await c('payments').updateMany({ id: { $in: expired.map(a => a.paymentId) }, status: { $in: ['order_creating', 'awaiting_payment'] } }, { $set: { status: 'expired' } }, { session })
        }
        if (!actor) return operation(session, null)
        const current = await c('users').findOne({ id: actor.id, disabled: { $ne: true }, role: actor.role }, { session })
        if (!current || current.doctorId !== actor.doctorId) throw fail(401, 'Your access changed. Sign in again.')
        return operation(session, current)
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, timeoutMS: 15000 })
    } finally { await session.endSession() }
  }
  async function availableDoctor(id, session) {
    const options = session ? { session } : {}
    const doctor = await c('doctors').findOne({ id, approved: true }, options)
    if (!doctor || !await c('users').findOne({ doctorId: id, role: 'doctor', disabled: { $ne: true } }, options)) throw fail(409, 'This doctor is not accepting bookings.')
    return doctor
  }
  async function assertSlotFree(slot, doctorId, patientId, session, exceptId) {
    const overlapping = await c('appointments').findOne({ active: true, ...(exceptId ? { id: { $ne: exceptId } } : {}), $or: [
      { doctorId, startAt: { $lt: slot.busyUntil || slot.endAt }, $expr: { $gt: [{ $ifNull: ['$busyUntil', '$endAt'] }, slot.startAt] } },
      { patientId, startAt: { $lt: slot.endAt }, endAt: { $gt: slot.startAt } },
    ] }, { session })
    if (overlapping) throw fail(409, 'This time overlaps an existing appointment for the doctor or patient. Choose another slot.')
  }
  async function notifyDoctorAccessChange(doctorId, session) {
    const appointments = await c('appointments').find({ doctorId, active: true, endAt: { $gt: new Date() } }, { session }).toArray()
    const clinician = await c('users').findOne({ doctorId, role: 'doctor' }, { session })
    const recipientIds = new Set(appointments.map(a => a.patientId))
    if (clinician) recipientIds.add(clinician.id)
    if (recipientIds.size) await c('notifications').insertMany([...recipientIds].map(userId => ({
      id: randomUUID(), userId, title: 'Clinician access suspended',
      message: 'This clinician is temporarily unavailable. Existing appointments are retained, but video access is suspended. Contact the administrator to restore access, or cancel and book another clinician.',
      type: 'appointment', read: false, time: 'Just now', createdAt: new Date(),
    })), { session })
  }
  const ownAppointment = async (req, id) => {
    const a = await c('appointments').findOne({ id })
    if (!a || !(req.user.role === 'patient' ? a.patientId === req.user.id : req.user.role === 'doctor' && a.doctorId === req.user.doctorId)) throw fail(404, 'Appointment not found.')
    return a
  }
  const visibleAppointment = a => ({ ...clean(a), ...encryption.decrypt(a.clinical), clinical: undefined })
  // Assignment API compatibility: both routes use the same verified payment flow.
  app.post('/api/v1/appointments/hold', (req, _res, next) => { req.url = '/api/v1/payments/orders'; next() })
  app.post('/api/v1/appointments/:id/confirm', guard('patient'), async (req, _res, next) => {
    const appointment = await ownAppointment(req, req.params.id)
    if (!appointment.paymentId) throw fail(409, 'This appointment has no checkout to verify.')
    req.url = `/api/v1/payments/${encodeURIComponent(appointment.paymentId)}/verify`
    next()
  })
  const paymentService = registerPaymentRoutes({ app, db, encryption, guard, schedulingWrite, availableDoctor, assertSlotFree, visibleAppointment, text, provider: paymentProvider })
  registerClinicalRoutes({ app, db, encryption, guard, audit, fail, ownAppointment, availableDoctor, schedulingWrite })
  registerMedicineRoutes({ app, db, guard, audit, fail })
  registerDoctorProfileRoutes({ app, db, guard, schedulingWrite, audit, fail, text })
  registerSmsRoutes({ app, db, encryption, guard, audit, fail, schedulingWrite, smsSender, phoneVerifier })
  app.get('/api/health', async (_req, res) => { await db.command({ ping: 1 }); res.json({ status: 'ok', database: 'mongodb' }) })
  app.get('/api/v1/config', (_req, res) => res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || '', paymentMode: paymentMode(), paymentReady: paymentMode() === 'demo' || testPaymentReady(), timezone: 'Asia/Kolkata' }))
  app.post('/api/v1/auth/register', async (req, res) => {
    const { firstName, lastName, password } = req.body
    const user = { id: `NX-PAT-${randomBytes(6).toString('hex').toUpperCase()}`, name: `${text(firstName, 2, 80)} ${text(lastName, 2, 80)}`, email: emailAddress(req.body.email), role: 'patient', passwordHash: await hashPassword(text(password, 8, 128)), profileEncrypted: encryption.encrypt({ firstName, lastName, timezone: 'Asia/Kolkata' }), createdAt: new Date() }
    await c('users').insertOne(user)
    return establish(user, res)
  })
  app.post('/api/v1/auth/login', async (req, res) => {
    const identifier = text(req.body.identifier, 3, 254)
    const password = text(req.body.password, 1, 128)
    if (process.env.NODE_ENV === 'production' && ['NexoraPatient2026!', 'NexoraDoctor2026!', 'NexoraAdmin2026!'].includes(password)) throw fail(401, 'Public demo passwords are disabled on the deployed site. Use a private account.')
    const user = await c('users').findOne({ $or: [{ id: { $in: [identifier, identifier.toUpperCase()] } }, { email: identifier.toLowerCase() }] })
    if (!user || !await verifyPassword(password, user.passwordHash) || user.disabled) throw fail(401, 'The ID/email or password is incorrect.')
    return establish(user, res)
  })
  app.post('/api/v1/auth/google', async (req, res) => {
    if (!process.env.GOOGLE_CLIENT_ID && !googleVerifier) throw fail(503, 'Google sign-in has not been configured by the site owner.')
    let payload
    try {
      const credential = text(req.body.credential, 1, 8192)
      payload = googleVerifier ? await googleVerifier(credential) : (await google.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID })).getPayload()
    } catch { throw fail(401, 'Google authentication could not be verified.') }
    if (!payload?.sub || payload.email_verified !== true) throw fail(401, 'Google email is not verified.')
    const email = emailAddress(payload.email)
    let user = await c('users').findOne({ googleId: payload.sub })
    if (!user) {
      if (await c('users').findOne({ email })) throw fail(409, 'Sign in with your password, then link Google from your profile.')
      user = { id: `NX-PAT-${randomUUID()}`, googleId: payload.sub, name: payload.name || email.split('@')[0], email, picture: payload.picture || '', role: 'patient', createdAt: new Date(), profileEncrypted: encryption.encrypt({}) }
      try { await c('users').insertOne(user) } catch (error) {
        if (error.code !== 11000) throw error
        user = await c('users').findOne({ googleId: payload.sub })
        if (!user) throw fail(409, 'An account already uses this email. Sign in with your password and link Google in your profile.')
      }
    }
    if (user.disabled) throw fail(403, 'This account is disabled.')
    return establish(user, res)
  })
  app.post('/api/v1/auth/link-google', guard(), async (req, res) => {
    if (!process.env.GOOGLE_CLIENT_ID && !googleVerifier) throw fail(503, 'Google sign-in is not configured.')
    let payload
    try { const credential = text(req.body.credential, 1, 8192); payload = googleVerifier ? await googleVerifier(credential) : (await google.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID })).getPayload() } catch { throw fail(401, 'Invalid Google identity.') }
    if (!payload?.sub || payload.email_verified !== true || payload.email?.toLowerCase() !== req.user.email) throw fail(400, 'Use the Google account with your profile email.')
    await c('users').updateOne({ id: req.user.id }, { $set: { googleId: payload.sub } })
    await audit(req.user, 'Linked Google account', req.user.id)
    res.json({ ok: true })
  })
  app.get('/api/v1/auth/me', guard(), (req, res) => res.json({ user: publicUser(req.user) }))
  app.post('/api/v1/auth/logout', async (req, res) => {
    try { const token = jwt.verify(req.cookies.nexora_session, secret); await c('sessions').deleteOne({ id: token.jti }) } catch { /* already expired */ }
    res.clearCookie('nexora_session', cookieOptions).json({ ok: true })
  })
  app.post('/api/v1/auth/forgot-password', async (req, res) => {
    const email = emailAddress(req.body.email)
    if (!mailer && !process.env.SMTP_HOST) throw fail(503, 'Email recovery requires SMTP configuration. Contact the site administrator.')
    const user = await c('users').findOne({ email })
    if (user) {
      const token = randomBytes(32).toString('hex')
      await c('resetTokens').insertOne({ tokenHash: digest(token), userId: user.id, expiresAt: new Date(Date.now() + 30 * 60000) })
      const transport = mailer || nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_PORT === '465', auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } })
      await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: email, subject: 'Reset your NEXORA password', text: `Reset within 30 minutes: ${origin}/auth/reset-password?token=${token}` })
    }
    res.json({ message: 'If the account exists, a recovery link has been sent.' })
  })
  app.post('/api/v1/auth/reset-password', async (req, res) => {
    const passwordHash = await hashPassword(text(req.body.password, 8, 128))
    const token = await c('resetTokens').findOneAndDelete({ tokenHash: digest(text(req.body.token, 64, 64)), expiresAt: { $gt: new Date() } })
    if (!token) throw fail(400, 'Recovery link is invalid or expired.')
    await c('users').updateOne({ id: token.userId }, { $set: { passwordHash } })
    await c('sessions').deleteMany({ userId: token.userId })
    await c('resetTokens').deleteMany({ userId: token.userId })
    res.json({ ok: true })
  })
  async function doctorList(availableOn) {
    const list = await c('doctors').find({ approved: true }).toArray()
    const active = await c('appointments').find({ active: true, $expr: { $gt: [{ $ifNull: ['$busyUntil', '$endAt'] }, new Date()] }, $or: [{ status: { $ne: 'payment_pending' } }, { holdExpiresAt: { $gt: new Date() } }] }).project({ doctorId: 1, startAt: 1, endAt: 1, busyUntil: 1 }).toArray()
    const assigned = await c('users').find({ role: 'doctor', disabled: { $ne: true } }).project({ doctorId: 1 }).toArray()
    return list.filter(item => assigned.some(u => u.doctorId === item.id)).map(item => {
      const slots = {}
      for (let i = 0; i < (availableOn ? 1 : 14); i++) {
        const date = availableOn || new Date(Date.now() + i * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        const open = slotsForDate(item, date).filter(s => !active.some(a => a.doctorId === item.id && a.startAt < (s.busyUntil || s.endAt) && (a.busyUntil || a.endAt) > s.startAt))
        if (open.length) slots[date] = open.map(s => s.time)
      }
      const date = Object.keys(slots)[0]
      return { ...clean(item), slots, nextSlot: date ? `${date} · ${slots[date][0]} IST` : 'No slots available', nextSlotShort: date ? `${date} ${slots[date][0]} IST` : 'Unavailable' }
    })
  }
  app.get('/api/v1/doctors', async (req, res) => {
    const specialty = req.query.specialisation ?? req.query.specialty
    const city = req.query.city
    const availableOn = req.query.availableOn === undefined ? undefined : text(req.query.availableOn, 10, 10)
    if (specialty !== undefined) text(specialty, 1, 160)
    if (city !== undefined) text(city, 1, 160)
    if (availableOn && (!/^\d{4}-\d{2}-\d{2}$/.test(availableOn) || Number.isNaN(Date.parse(availableOn)) || new Date(availableOn).toISOString().slice(0, 10) !== availableOn)) throw fail(400, 'Use a valid YYYY-MM-DD availability date.')
    res.json({ doctors: (await doctorList(availableOn)).filter(d => (!specialty || d.specialty.toLowerCase().includes(specialty.toLowerCase())) && (!city || `${d.city || ''} ${d.facility}`.toLowerCase().includes(city.toLowerCase())) && (!availableOn || d.slots[availableOn]?.length)) })
  })
  app.get('/api/v1/doctors/:id/slots', async (req, res) => {
    const doctor = await availableDoctor(req.params.id)
    const date = text(req.query.date, 10, 10)
    const booked = await c('appointments').find({ doctorId: doctor.id, active: true, $expr: { $gt: [{ $ifNull: ['$busyUntil', '$endAt'] }, new Date()] }, $or: [{ status: { $ne: 'payment_pending' } }, { holdExpiresAt: { $gt: new Date() } }] }).toArray()
    res.json({ timezone: doctor.timezone, slots: slotsForDate(doctor, date).filter(s => !booked.some(a => a.startAt < (s.busyUntil || s.endAt) && (a.busyUntil || a.endAt) > s.startAt)) })
  })
  app.get('/api/v1/workspace', guard(), async (req, res) => {
    const u = req.user
    const scope = u.role === 'patient' ? { patientId: u.id } : u.role === 'doctor' ? { doctorId: u.doctorId || 'unassigned' } : { id: '__none__' }
    const appointments = (await c('appointments').find({ ...scope, status: { $nin: ['payment_pending', 'payment_expired'] } }).sort({ startAt: 1 }).toArray()).map(visibleAppointment)
    const decode = async name => (await c(name).find(name === 'records' && u.role === 'doctor' ? { $or: [scope, { sharedWith: { $elemMatch: { doctorUserId: u.id, doctorId: u.doctorId } } }] } : scope).toArray()).map(({ encrypted, fileEncrypted, _id, ...r }) => ({ ...r, ...encryption.decrypt(encrypted), hasFile: Boolean(fileEncrypted), sharedWithDoctorIds: (r.sharedWith || []).map(g => g.doctorId) }))
    const result = {
      doctors: await doctorList(), appointments, records: await decode('records'), prescriptions: await decode('prescriptions'),
      patient: { ...encryption.decrypt(u.profileEncrypted), id: u.id, name: u.name, email: u.email },
      notifications: (await c('notifications').find({ userId: u.id }).sort({ createdAt: -1 }).limit(100).toArray()).map(clean),
      scheduleSettings: u.doctorId ? await c('doctors').findOne({ id: u.doctorId }, { projection: { _id: 0, slotMinutes: 1, bufferMinutes: 1, leaves: 1 } }) : {},
      availability: u.doctorId ? (await c('doctors').findOne({ id: u.doctorId }))?.availability || [] : [],
      doctorQueue: appointments.filter(a => a.status !== 'cancelled').map(a => ({ id: a.id, time: `${a.date} ${a.time}`, patient: a.patientName, mrn: a.patientId, complaint: a.reason, status: a.status, action: 'Join room' })), users: [], auditLogs: [],
    }
    if (u.role === 'admin') {
      result.doctors = (await c('doctors').find().toArray()).map(clean)
      result.users = (await c('users').find().limit(500).toArray()).map(user => ({ ...publicUser(user), role: user.role[0].toUpperCase() + user.role.slice(1), status: user.disabled ? 'Disabled' : 'Active', lastActive: user.createdAt?.toISOString(), risk: 'Low' }))
      result.auditLogs = (await c('auditLogs').find().sort({ timestamp: -1 }).limit(200).toArray()).map(clean)
    }
    await audit(u, 'Viewed workspace records', u.id)
    res.json(result)
  })
  app.post('/api/v1/appointments', guard('patient'), async (req, res) => {
    if (paymentMode() !== 'demo') throw fail(409, 'Complete Razorpay TEST checkout before confirming an appointment.')
    const a = await schedulingWrite(req.user, async (session, user) => {
      const doctor = await availableDoctor(text(req.body.doctorId), session)
      const slot = slotsForDate(doctor, text(req.body.date, 10, 10)).find(s => s.time === req.body.time)
      if (!slot) throw fail(409, 'This slot is no longer available. Select another time.')
      await assertSlotFree(slot, doctor.id, user.id, session)
      if (!['video', 'in-person'].includes(req.body.mode || 'video')) throw fail(400, 'Choose video or in-person consultation.')
      const appointment = { id: `apt-${randomUUID()}`, patientId: user.id, patientName: user.name, doctorId: doctor.id, ...slot, version: 0, active: true, status: 'confirmed', mode: req.body.mode === 'in-person' ? 'In-person examination' : 'HD video consultation', location: doctor.facility, paymentStatus: 'Demo payment · no money charged', questionnaire: 'Complete', clinical: encryption.encrypt({ reason: text(req.body.reason, 3, 500), intakeNotes: typeof req.body.intakeNotes === 'string' ? req.body.intakeNotes.slice(0, 2000) : '' }), createdAt: new Date() }
      await c('appointments').insertOne(appointment, { session })
      return appointment
    })
    await notify(req.user.id, 'Appointment confirmed', `${a.date} ${a.time} IST`)
    await audit(req.user, 'Booked appointment', a.id)
    res.status(201).json({ appointment: visibleAppointment(a) })
  })
  app.patch('/api/v1/appointments/:id/:action', guard('patient', 'doctor'), async (req, res) => {
    const updated = await schedulingWrite(req.user, async (session, user) => {
      const owner = user.role === 'patient' ? { patientId: user.id } : { doctorId: user.doctorId || '__unassigned__' }
      const a = await c('appointments').findOne({ id: req.params.id, ...owner }, { session })
      if (!a) throw fail(404, 'Appointment not found.')
      if (!a.active) throw fail(409, 'This appointment is already closed.')
      if (a.status !== 'confirmed') throw fail(409, 'Payment must be captured before changing the appointment.')
      let changes
      if (req.params.action === 'cancel') {
        if (user.role === 'patient' && a.startAt <= new Date()) throw fail(409, 'Patients can cancel only before the scheduled start. Contact the clinician for a missed appointment.')
        if (user.role === 'doctor' && Date.now() > a.endAt.getTime() + 30 * 60000) throw fail(409, 'This visit is past the cancellation window. Complete the visit or contact the administrator.')
        changes = { status: 'cancelled', active: false, paymentStatus: a.paymentId ? 'Razorpay TEST refund required' : 'Demo cancelled · no charge' }
        if (a.paymentId) await c('payments').updateOne({ id: a.paymentId, status: 'confirmed' }, { $set: { status: 'refund_required', refundReason: 'Appointment cancelled', updatedAt: new Date() } }, { session })
      }
      else if (req.params.action === 'complete' && user.role === 'doctor') {
        if (a.startAt > new Date()) throw fail(409, 'An appointment cannot be completed before its scheduled start.')
        changes = { status: 'completed', active: false }
      } else if (req.params.action === 'reschedule' && user.role === 'patient') {
        if (!Number.isInteger(req.body.version) || req.body.version !== (a.version || 0)) throw fail(409, 'Appointment changed. Refresh before rescheduling.')
        if (a.startAt <= new Date()) throw fail(409, 'An appointment that has started cannot be rescheduled.')
        const doctor = await availableDoctor(a.doctorId, session)
        changes = slotsForDate(doctor, text(req.body.date, 10, 10)).find(s => s.time === req.body.time)
        if (!changes) throw fail(409, 'Choose a valid available slot.')
        await assertSlotFree(changes, doctor.id, user.id, session, a.id)
      } else throw fail(400, 'Invalid appointment action.')
      return c('appointments').findOneAndUpdate({ id: a.id, active: true }, { $set: changes, $inc: { version: 1 } }, { session, returnDocument: 'after' })
    })
    await notify(updated.patientId, 'Appointment updated', `${updated.status}: ${updated.date} ${updated.time} IST`)
    await audit(req.user, `Appointment ${req.params.action}`, updated.id)
    res.json({ appointment: visibleAppointment(updated) })
  })
  app.put('/api/v1/availability', guard('doctor'), async (req, res) => {
    if (!req.user.doctorId) throw fail(403, 'No doctor profile assigned.')
    const rules = req.body.availability
    if (!validateAvailability(rules)) throw fail(400, 'Use non-overlapping intervals on the :00/:30 grid with at least 30 minutes on each active day.')
    await schedulingWrite(req.user, async (session, user) => {
      const doctor = await c('doctors').findOne({ id: user.doctorId }, { session })
      if (!doctor) throw fail(404, 'Doctor profile not found.')
      const settings = { slotMinutes: req.body.slotMinutes ?? doctor.slotMinutes ?? 30, bufferMinutes: req.body.bufferMinutes ?? doctor.bufferMinutes ?? 0, leaves: req.body.leaves ?? doctor.leaves ?? [] }
      if (!validateScheduleSettings(settings)) throw fail(400, 'Choose 30 or 60 minute consultations, 0 or 30 minute buffers, and unique valid leave dates.')
      const booked = await c('appointments').find({ doctorId: user.doctorId, active: true, $or: [{ endAt: { $gt: new Date() } }, { busyUntil: { $gt: new Date() } }] }, { session }).toArray()
      const proposed = { ...doctor, ...settings, availability: rules }
      if (booked.some(a => !slotsForDate(proposed, a.date, new Date(a.startAt.getTime() - 1)).some(s => +s.startAt === +a.startAt && +s.endAt === +a.endAt && +s.busyUntil === +(a.busyUntil || a.endAt)))) throw fail(409, 'These settings would change an existing appointment or its buffer. Resolve it first.')
      await c('doctors').updateOne({ id: user.doctorId }, { $set: { availability: rules, ...settings } }, { session })
    })
    await audit(req.user, 'Updated availability', req.user.doctorId)
    res.json({ ok: true })
  })
  app.post('/api/v1/prescriptions', guard('doctor'), async (req, res) => {
    const p = { id: `rx-${randomUUID()}`, medication: text(req.body.medication, 2, 200), dose: text(req.body.dose, 2, 500), instructions: Array.isArray(req.body.instructions) ? req.body.instructions.map(i => text(i, 1, 1000)).slice(0, 20) : [], date: new Date().toISOString().slice(0, 10), pharmacy: typeof req.body.pharmacy === 'string' ? req.body.pharmacy.slice(0, 200) : '', refill: 'Contact your clinician for refills', status: 'Active', doctorId: req.user.doctorId }
    await schedulingWrite(req.user, async (session, user) => {
      const a = await c('appointments').findOne({ id: text(req.body.appointmentId), doctorId: user.doctorId }, { session })
      if (!a) throw fail(404, 'Appointment not found.')
      await availableDoctor(user.doctorId, session)
      if (!['confirmed', 'completed'].includes(a.status)) throw fail(409, 'Cannot prescribe before payment confirmation or for a cancelled appointment.')
      const document = { id: p.id, appointmentId: a.id, patientId: a.patientId, doctorId: user.doctorId, encrypted: encryption.encrypt(p), createdAt: new Date(), verification: randomBytes(16).toString('hex') }
      await c('prescriptions').insertOne({ ...document, integrity: signPrescription(document) }, { session })
      await c('notifications').insertOne({ id: randomUUID(), userId: a.patientId, title: 'New prescription', message: 'Your clinician saved a prescription.', type: 'prescription', read: false, time: 'Just now', createdAt: new Date() }, { session })
      await c('auditLogs').insertOne({ id: randomUUID(), actor: user.name, actorId: user.id, action: 'Created prescription', resource: p.id, timestamp: new Date().toISOString(), result: 'Success' }, { session })
    })
    res.status(201).json({ prescription: p })
  })
  app.put('/api/v1/appointments/:id/notes', guard('doctor'), async (req, res) => {
    if (typeof req.body.clinicianNotes !== 'string' || req.body.clinicianNotes.length > 5000 || !Number.isInteger(req.body.notesVersion) || req.body.notesVersion < 0) throw fail(400, 'Provide notes up to 5000 characters and the current notes version.')
    const appointment = await schedulingWrite(req.user, async (session, user) => {
      const current = await c('appointments').findOne({ id: req.params.id, doctorId: user.doctorId }, { session })
      if (!current) throw fail(404, 'Appointment not found.')
      await availableDoctor(user.doctorId, session)
      if (!['confirmed', 'completed'].includes(current.status)) throw fail(409, 'Notes require a confirmed or completed consultation.')
      if ((current.notesVersion || 0) !== req.body.notesVersion) throw fail(409, 'Clinical notes changed. Refresh before saving.')
      const clinical = { ...encryption.decrypt(current.clinical), clinicianNotes: req.body.clinicianNotes.trim() }
      return c('appointments').findOneAndUpdate({ id: current.id }, { $set: { clinical: encryption.encrypt(clinical), notesUpdatedAt: new Date() }, $inc: { notesVersion: 1 } }, { session, returnDocument: 'after' })
    })
    await audit(req.user, 'Updated encounter notes', appointment.id)
    res.json({ appointment: visibleAppointment(appointment) })
  })
  app.post('/api/v1/records', guard('patient'), async (req, res) => {
    const r = { id: `record-${randomUUID()}`, title: text(req.body.title, 2, 200), type: 'Patient upload', date: new Date().toISOString().slice(0, 10), source: req.user.name, status: 'Uploaded', summary: text(req.body.summary, 1, 2000), details: [], accent: 'cyan' }
    let file
    if (req.body.file) {
      file = decodeUpload(req.body.file, fail)
    }
    await schedulingWrite(req.user, async session => {
      if (await c('records').countDocuments({ patientId: req.user.id }, { session }) >= 200) throw fail(409, 'Your account has reached the 200-record upload limit. Contact the clinic.')
      await c('records').insertOne({ id: r.id, patientId: req.user.id, encrypted: encryption.encrypt(r), ...(file ? { fileEncrypted: encryption.encrypt(file) } : {}), createdAt: new Date() }, { session })
    })
    await audit(req.user, 'Uploaded record', r.id)
    res.status(201).json({ record: r })
  })
  app.get('/api/v1/records/me', guard('patient'), async (req, res) => {
    const records = (await c('records').find({ patientId: req.user.id }).sort({ createdAt: -1 }).toArray()).map(({ encrypted, fileEncrypted, _id, ...record }) => ({ ...record, ...encryption.decrypt(encrypted), hasFile: Boolean(fileEncrypted), sharedWithDoctorIds: (record.sharedWith || []).map(g => g.doctorId) }))
    await audit(req.user, 'Viewed own records', req.user.id)
    res.set('Cache-Control', 'private, no-store').json({ records })
  })
  app.patch('/api/v1/records/:id/sharing', guard('patient'), async (req, res) => {
    const appointmentId = text(req.body.appointmentId)
    if (typeof req.body.shared !== 'boolean') throw fail(400, 'Choose whether to share this record.')
    await schedulingWrite(req.user, async (session, user) => {
      const record = await c('records').findOne({ id: req.params.id, patientId: user.id }, { session })
      if (!record) throw fail(404, 'Record not found.')
      if (!req.body.shared) {
        await c('records').updateOne({ id: record.id }, { $pull: { sharedWith: { appointmentId } } }, { session })
        return
      }
      const appointment = await c('appointments').findOne({ id: appointmentId, patientId: user.id, status: { $in: ['confirmed', 'completed'] } }, { session })
      if (!appointment) throw fail(409, 'Choose one of your confirmed or completed appointments.')
      await availableDoctor(appointment.doctorId, session)
      const clinician = await c('users').findOne({ role: 'doctor', doctorId: appointment.doctorId, disabled: { $ne: true } }, { session })
      const grant = { appointmentId, doctorId: clinician.doctorId, doctorUserId: clinician.id }
      await c('records').updateOne({ id: record.id }, { $addToSet: { sharedWith: grant } }, { session })
    })
    await audit(req.user, req.body.shared ? 'Shared medical record' : 'Revoked medical record sharing', req.params.id)
    res.json({ ok: true })
  })
  async function ownedDocument(req, name) {
    const item = await c(name).findOne({ id: req.params.id })
    if (!item || !(req.user.role === 'patient' ? item.patientId === req.user.id : req.user.role === 'doctor' && (item.doctorId === req.user.doctorId || (name === 'records' && item.sharedWith?.some(grant => grant.doctorUserId === req.user.id && grant.doctorId === req.user.doctorId))))) throw fail(404, 'Document not found.')
    await audit(req.user, 'Downloaded clinical document', item.id)
    return item
  }
  app.get('/api/v1/records/:id/file', guard('patient', 'doctor'), async (req, res) => {
    const item = await ownedDocument(req, 'records')
    if (!item.fileEncrypted) throw fail(404, 'No attached file.')
    const file = encryption.decrypt(item.fileEncrypted)
    res.set('Cache-Control', 'private, no-store').set('Content-Type', file.type).set('Content-Disposition', 'attachment; filename="medical-record"').send(Buffer.from(file.data, 'base64'))
  })
  app.get('/api/v1/:kind/:id/pdf', guard('patient', 'doctor'), async (req, res) => {
    if (!['records', 'prescriptions'].includes(req.params.kind)) throw fail(404, 'Document not found.')
    const item = await ownedDocument(req, req.params.kind)
    if (req.params.kind === 'prescriptions' && verifyPrescription(item).valid === false) throw fail(409, 'Prescription integrity verification failed. Contact the clinic.')
    const data = encryption.decrypt(item.encrypted)
    const doc = new PDFDocument({ margin: 50 })
    const bytes = []
    const rendered = new Promise((resolve, reject) => { doc.on('data', chunk => bytes.push(chunk)); doc.on('end', () => resolve(Buffer.concat(bytes))); doc.on('error', reject) })
    doc.fontSize(22).text('NEXORA Health').moveDown().fontSize(14).text(data.medication || data.title).moveDown().fontSize(11)
    for (const value of [data.dose, data.summary, ...(data.instructions || data.details || []), `Date: ${data.date}`, `Record: ${item.id}`, `Clinician: ${item.doctorId || 'Patient upload'}`, `Integrity reference: ${item.verification || digest(item.encrypted)}`, ...(req.params.kind === 'prescriptions' ? [verifyPrescription(item).message] : []), 'Educational project. Not a certified EPCS prescription.']) if (value) doc.text(value).moveDown(0.5)
    if (req.params.kind === 'prescriptions') doc.text(process.env.PDF_SIGNING_P12_BASE64 ? 'PDF signed with the configured service certificate. Verify certificate identity and trust in your PDF viewer.' : 'Unsigned PDF: no certificate signature is configured. Server record integrity is a separate check.')
    doc.end()
    const pdf = req.params.kind === 'prescriptions' ? await signPrescriptionPdf(await rendered) : { buffer: await rendered, signed: false }
    res.set('Cache-Control', 'private, no-store').set('Content-Type', 'application/pdf').set('Content-Disposition', `attachment; filename="${item.id}.pdf"`).set('X-Nexora-PDF-Signature', pdf.signed ? 'certificate' : 'unsigned').send(pdf.buffer)
  })
  app.patch('/api/v1/notifications/:id', guard(), async (req, res) => {
    await c('notifications').updateMany({ userId: req.user.id, ...(req.params.id === 'all' ? {} : { id: req.params.id }) }, { $set: { read: true } })
    res.json({ ok: true })
  })
  app.put('/api/v1/profile', guard(), async (req, res) => {
    await schedulingWrite(req.user, async (session, user) => {
      const profile = encryption.decrypt(user.profileEncrypted)
      for (const key of ['firstName', 'lastName', 'phone', 'pronouns', 'address', 'insurance', 'planId', 'dateOfBirth', 'bloodGroup', 'allergies', 'medicalHistory', 'emergencyContact']) if (req.body[key] !== undefined) {
        if (typeof req.body[key] !== 'string' || req.body[key].length > (['allergies', 'medicalHistory'].includes(key) ? 4000 : 500)) throw fail(400, 'Provide valid profile fields.')
        profile[key] = req.body[key].trim()
      }
      if (profile.dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(profile.dateOfBirth) || Number.isNaN(Date.parse(profile.dateOfBirth)) || new Date(profile.dateOfBirth) > new Date() || new Date(profile.dateOfBirth).toISOString().slice(0, 10) !== profile.dateOfBirth)) throw fail(400, 'Use a valid birth date in the past.')
      if (profile.bloodGroup && !['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'].includes(profile.bloodGroup)) throw fail(400, 'Choose a valid blood group or Unknown.')
      profile.timezone = 'Asia/Kolkata'
      const name = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || user.name
      await c('users').updateOne({ id: user.id }, { $set: { profileEncrypted: encryption.encrypt(profile), name } }, { session })
    })
    await audit(req.user, 'Updated profile', req.user.id)
    res.json({ ok: true })
  })
  app.post('/api/v1/admin/users', guard('admin'), async (req, res) => {
    const role = req.body.role
    if (!['doctor', 'patient'].includes(role)) throw fail(400, 'Choose patient or doctor.')
    const u = { id: `NX-${role === 'doctor' ? 'DOC' : 'PAT'}-${randomBytes(6).toString('hex').toUpperCase()}`, name: text(req.body.name, 2, 150), email: emailAddress(req.body.email), role, passwordHash: await hashPassword(text(req.body.password, 12, 128)), profileEncrypted: encryption.encrypt({}), createdAt: new Date() }
    await schedulingWrite(req.user, async session => {
      if (role === 'doctor') {
        const doctor = await c('doctors').findOne({ id: text(req.body.doctorId) }, { session })
        if (!doctor) throw fail(400, 'Choose a valid doctor profile.')
        if (doctor.ownerUserId && doctor.ownerUserId !== u.id) throw fail(409, 'This profile belongs to another clinician. Create a new profile to preserve clinical privacy.')
        if (await c('users').findOne({ doctorId: doctor.id }, { session })) throw fail(409, 'This doctor profile already has an account.')
        u.doctorId = doctor.id
        await c('doctors').updateOne({ id: doctor.id }, { $set: { ownerUserId: u.id } }, { session })
      }
      await c('users').insertOne(u, { session })
    })
    await audit(req.user, 'Created user', u.id)
    res.status(201).json({ user: publicUser(u) })
  })
  app.patch('/api/v1/admin/users/:id', guard('admin'), async (req, res) => {
    if (req.params.id === req.user.id) throw fail(400, 'You cannot change your own access.')
    if (req.body.role === undefined && typeof req.body.disabled !== 'boolean') throw fail(400, 'Provide a role or account status.')
    if (req.body.role !== undefined && !['patient', 'doctor'].includes(req.body.role)) throw fail(400, 'Choose patient or doctor.')
    if (req.body.disabled !== undefined && typeof req.body.disabled !== 'boolean') throw fail(400, 'Provide a valid account status.')
    await schedulingWrite(req.user, async session => {
      const user = await c('users').findOne({ id: req.params.id }, { session })
      if (!user) throw fail(404, 'User not found.')
      if (user.role === 'admin') throw fail(400, 'Administrator access cannot be changed here.')
      const changes = {}, unset = {}
      if (req.body.disabled !== undefined) changes.disabled = req.body.disabled
      if (req.body.role !== undefined) {
        const role = req.body.role
        const doctorId = role === 'doctor' ? text(req.body.doctorId) : undefined
        const changing = role !== user.role || doctorId !== user.doctorId
        if (changing) {
          const scope = user.role === 'doctor' ? { doctorId: user.doctorId } : { patientId: user.id }
          if (await c('appointments').findOne({ ...scope, active: true, endAt: { $gt: new Date() } }, { session })) throw fail(409, 'Resolve upcoming appointments before changing this role or doctor assignment.')
          if (role === 'doctor') {
            const profile = await c('doctors').findOne({ id: doctorId }, { session })
            if (!profile) throw fail(400, 'Choose a valid doctor profile.')
            if (profile.ownerUserId && profile.ownerUserId !== user.id) throw fail(409, 'This profile belongs to another clinician. Create a new profile to preserve clinical privacy.')
            if (await c('users').findOne({ doctorId, id: { $ne: user.id } }, { session })) throw fail(409, 'This doctor profile already has an account.')
            changes.doctorId = doctorId
            await c('doctors').updateOne({ id: doctorId }, { $set: { ownerUserId: user.id } }, { session })
          } else unset.doctorId = ''
          changes.role = role
        }
      }
      await c('users').updateOne({ id: user.id }, { $set: changes, ...(Object.keys(unset).length ? { $unset: unset } : {}) }, { session })
      await c('sessions').deleteMany({ userId: user.id }, { session })
      if (changes.disabled === true && !user.disabled && user.role === 'doctor') await notifyDoctorAccessChange(user.doctorId, session)
    })
    await audit(req.user, 'Changed user access', req.params.id)
    res.json({ ok: true })
  })
  app.patch('/api/v1/admin/doctors/:id', guard('admin'), async (req, res) => {
    if (typeof req.body.approved !== 'boolean') throw fail(400, 'Provide approval status.')
    await schedulingWrite(req.user, async session => {
      const doctor = await c('doctors').findOne({ id: req.params.id }, { session })
      if (!doctor) throw fail(404, 'Doctor not found.')
      const updated = await c('doctors').updateOne({ id: req.params.id }, { $set: { approved: req.body.approved } }, { session })
      if (!updated.matchedCount) throw fail(404, 'Doctor not found.')
      if (!req.body.approved && doctor.approved) await notifyDoctorAccessChange(doctor.id, session)
    })
    await audit(req.user, 'Changed doctor approval', req.params.id)
    res.json({ ok: true })
  })
  app.get('/api/v1/consults/:id', guard('patient', 'doctor'), async (req, res) => {
    const a = await ownAppointment(req, req.params.id)
    if (!consultationOpen(a)) throw fail(403, 'Video rooms open 15 minutes before the appointment and close 30 minutes after its end. In-person appointments have no video room.')
    await availableDoctor(a.doctorId)
    await audit(req.user, 'Joined consultation', a.id)
    const connection = await consultationTransport()
    res.set('Cache-Control', 'private, no-store').json({ appointment: visibleAppointment(a), ...connection, messages: (await c('messages').find({ appointmentId: a.id }).sort({ createdAt: 1 }).limit(200).toArray()).map(m => ({ id: m.id, name: m.name, text: encryption.decrypt(m.encrypted), createdAt: m.createdAt })) })
  })
  app.post('/api/v1/consults/:id/token', guard('patient', 'doctor'), async (req, res) => {
    const a = await ownAppointment(req, req.params.id)
    if (!consultationOpen(a)) throw fail(403, 'This video room is outside its consultation window.')
    await availableDoctor(a.doctorId)
    res.json(createConsultationToken(req.user, a, req.cookies.nexora_session))
  })
  app.get('/api/v1/consults/:id/summary', guard('patient', 'doctor'), async (req, res) => {
    const a = await ownAppointment(req, req.params.id)
    if (!['confirmed', 'completed'].includes(a.status)) throw fail(409, 'No consultation summary is available for this appointment.')
    const messages = (await c('messages').find({ appointmentId: a.id }).sort({ createdAt: 1 }).limit(500).toArray()).map(m => ({ id: m.id, name: m.name, text: encryption.decrypt(m.encrypted), createdAt: m.createdAt }))
    const files = (await c('consultFiles').find({ appointmentId: a.id }).sort({ createdAt: 1 }).toArray()).map(f => { const { name, type, size } = encryption.decrypt(f.encrypted); return { id: f.id, name, type, size, authorId: f.authorId, createdAt: f.createdAt } })
    const prescriptions = (await c('prescriptions').find({ appointmentId: a.id }).toArray()).map(p => ({ id: p.id, ...encryption.decrypt(p.encrypted), integrity: verifyPrescription(p) }))
    await audit(req.user, 'Viewed consultation summary', a.id)
    res.set('Cache-Control', 'private, no-store').json({ appointment: visibleAppointment(a), messages, files, prescriptions })
  })
  app.get('/api/v1/doctor/patients/:id', guard('doctor'), async (req, res) => {
    await availableDoctor(req.user.doctorId)
    if (!await c('appointments').findOne({ doctorId: req.user.doctorId, patientId: req.params.id, status: { $in: ['confirmed', 'completed'] } })) throw fail(404, 'Patient not found in your consultations.')
    const patient = await c('users').findOne({ id: req.params.id })
    if (!patient) throw fail(404, 'Patient not found.')
    const profile = encryption.decrypt(patient.profileEncrypted)
    const clinical = Object.fromEntries(['dateOfBirth', 'bloodGroup', 'allergies', 'medicalHistory', 'emergencyContact'].map(key => [key, profile[key] || '']))
    await audit(req.user, 'Viewed assigned patient clinical profile', patient.id)
    res.set('Cache-Control', 'private, no-store').json({ patient: { id: patient.id, name: patient.name, ...clinical } })
  })
  app.use('/api', (_req, res) => res.status(404).json({ error: 'API endpoint not found.' }))
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist')
  if (existsSync(dist)) { app.use(express.static(dist)); app.get('/{*path}', (_req, res) => res.sendFile(path.join(dist, 'index.html'))) }
  else app.get('/', (_req, res) => res.json({ service: 'NEXORA API', website: origin, health: '/api/health' }))
  app.use((error, _req, res, _next) => {
    if (res.headersSent) return res.end()
    if (error.code === 11000) return res.status(409).json({ error: 'This account or slot already exists. Refresh and try again.' })
    if (error.name === 'MongoOperationTimeoutError' || error.hasErrorLabel?.('TransientTransactionError')) return res.status(503).json({ error: 'Scheduling is busy. Refresh to check the latest appointment state before retrying.' })
    const status = error.status || 500
    if (status >= 500) console.error(error.message)
    res.status(status).json({ error: status >= 500 && status !== 503 ? 'The server could not complete this request.' : error.message })
  })
  return { app, authenticateSession, expirePaymentHolds: paymentService.expire }
}
