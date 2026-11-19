import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'

const e164 = value => typeof value === 'string' && /^\+[1-9]\d{7,14}$/.test(value)
export function createSmsSender(env = process.env, request = fetch) {
  if (env.SMS_ENABLED !== 'true' || !/^AC[0-9a-f]{32}$/i.test(env.TWILIO_ACCOUNT_SID || '') || !env.TWILIO_AUTH_TOKEN || !e164(env.TWILIO_FROM)) return undefined
  return {
    async send({ to, body }) {
      if (!e164(to) || typeof body !== 'string' || body.length > 500) throw new Error('Invalid SMS request.')
      let response
      try {
        response = await request(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
          method: 'POST', signal: AbortSignal.timeout(15000),
          headers: { Authorization: `Basic ${Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ To: to, From: env.TWILIO_FROM, Body: body }).toString(),
        })
      } catch { throw new Error('SMS provider unavailable.') }
      const result = await response.json().catch(() => null)
      if (!response.ok || !result?.sid || ['failed', 'undelivered'].includes(result.status)) throw new Error('SMS was not accepted by the provider.')
      return { id: result.sid }
    },
  }
}
const hash = value => createHmac('sha256', process.env.JWT_SECRET).update(value).digest('hex')

export function registerSmsRoutes({ app, db, encryption, guard, audit, fail, schedulingWrite, smsSender = createSmsSender() }) {
  const c = name => db.collection(name)
  app.get('/api/v1/sms/preferences', guard('patient'), async (req, res) => {
    const phone = req.user.smsPhoneEncrypted ? encryption.decrypt(req.user.smsPhoneEncrypted) : ''
    res.json({ configured: Boolean(smsSender), enabled: req.user.notificationPreferences?.appointmentSms === true, verified: Boolean(req.user.smsPhoneVerifiedAt), maskedPhone: phone ? `${phone.slice(0, 3)}••••${phone.slice(-4)}` : '' })
  })
  app.post('/api/v1/sms/challenge', guard('patient'), async (req, res) => {
    if (!smsSender) throw fail(503, 'SMS is not configured. In-app reminders remain available.')
    if (!e164(req.body.phone) || req.body.consent !== true) throw fail(400, 'Enter a country-code phone number and consent to the verification message.')
    const phone = req.body.phone, id = randomUUID(), code = String(randomInt(100000, 1000000)), now = new Date()
    const hour = Math.floor(now.getTime() / 3600000)
    await schedulingWrite(req.user, async session => {
      for (const [scope, window, limit] of [[`user:${req.user.id}`, hour, 3], [`phone:${phone}`, hour, 3], ['verification-global', Math.floor(hour / 24), 20]]) {
        const key = `${hash(scope)}:${window}`
        const rate = await c('smsRateWindows').findOne({ _id: key }, { session })
        if ((rate?.count || 0) >= limit) throw fail(429, 'Verification limit reached. Try again later.')
        await c('smsRateWindows').updateOne({ _id: key }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + 48 * 3600000) } }, { upsert: true, session })
      }
      await c('smsChallenges').replaceOne({ _id: req.user.id }, { _id: req.user.id, id, phoneEncrypted: encryption.encrypt(phone), codeHash: hash(`${req.user.id}:${id}:${code}`), attempts: 0, expiresAt: new Date(now.getTime() + 10 * 60000) }, { upsert: true, session })
    })
    try { await smsSender.send({ to: phone, body: `Your NEXORA verification code is ${code}. It expires in 10 minutes. Do not share it.` }) }
    catch { await c('smsChallenges').deleteOne({ _id: req.user.id, id }); throw fail(503, 'The verification message could not be sent. Please retry later.') }
    await audit(req.user, 'Requested SMS verification', req.user.id)
    res.json({ challengeId: id, expiresInSeconds: 600 })
  })
  app.post('/api/v1/sms/verify', guard('patient'), async (req, res) => {
    if (typeof req.body.challengeId !== 'string' || typeof req.body.code !== 'string' || !/^\d{6}$/.test(req.body.code)) throw fail(400, 'Enter the six-digit verification code.')
    const result = await schedulingWrite(req.user, async session => {
      const challenge = await c('smsChallenges').findOne({ _id: req.user.id, id: req.body.challengeId, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } }, { session })
      if (!challenge) return false
      const valid = timingSafeEqual(Buffer.from(challenge.codeHash, 'hex'), Buffer.from(hash(`${req.user.id}:${challenge.id}:${req.body.code}`), 'hex'))
      if (!valid) { await c('smsChallenges').updateOne({ _id: req.user.id, id: challenge.id }, { $inc: { attempts: 1 } }, { session }); return false }
      await c('users').updateOne({ id: req.user.id }, { $set: { smsPhoneEncrypted: challenge.phoneEncrypted, smsPhoneVerifiedAt: new Date(), 'notificationPreferences.appointmentSms': false } }, { session })
      await c('smsChallenges').deleteOne({ _id: req.user.id, id: challenge.id }, { session })
      return true
    })
    if (!result) throw fail(400, 'Code is incorrect, expired or exhausted. Request a new code if needed.')
    await audit(req.user, 'Verified SMS number', req.user.id)
    res.json({ verified: true })
  })
  app.put('/api/v1/sms/preferences', guard('patient'), async (req, res) => {
    if (typeof req.body.enabled !== 'boolean') throw fail(400, 'Choose an SMS preference.')
    await schedulingWrite(req.user, async (session, user) => {
      if (req.body.enabled && (!smsSender || !user.smsPhoneVerifiedAt || !user.smsPhoneEncrypted)) throw fail(409, 'Verify your phone number and configure SMS before enabling reminders.')
      await c('users').updateOne({ id: user.id }, { $set: { 'notificationPreferences.appointmentSms': req.body.enabled } }, { session })
    })
    await audit(req.user, 'Updated SMS reminder consent', req.user.id)
    res.json({ enabled: req.body.enabled })
  })
}
