import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'

const e164 = value => typeof value === 'string' && /^\+[1-9]\d{7,14}$/.test(value)
const verificationSid = value => typeof value === 'string' && /^VE[0-9a-f]{32}$/i.test(value)

export function createPhoneVerifier(env = process.env, request = fetch) {
  const { SMS_ENABLED, TWILIO_ACCOUNT_SID: account, TWILIO_AUTH_TOKEN: token, TWILIO_VERIFY_SERVICE_SID: service } = env
  if (SMS_ENABLED !== 'true' || !/^AC[0-9a-f]{32}$/i.test(account || '') || !token || !/^VA[0-9a-f]{32}$/i.test(service || '')) return undefined

  async function call(path, fields) {
    return request(`https://verify.twilio.com/v2/Services/${service}/${path}`, {
      method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Basic ${Buffer.from(`${account}:${token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    })
  }

  return {
    async start(to) {
      if (!e164(to)) throw new Error('Invalid verification number.')
      const response = await call('Verifications', { To: to, Channel: 'sms' })
      const result = await response.json().catch(() => null)
      if (!response.ok || !verificationSid(result?.sid) || result.service_sid !== service || result.to !== to || result.status !== 'pending') throw new Error('Verification was not accepted.')
      return result.sid
    },
    async check(to, code, sid) {
      if (!e164(to) || !/^\d{6}$/.test(code) || !verificationSid(sid)) return false
      const response = await call('VerificationCheck', { To: to, Code: code })
      if (response.status === 404) return false
      if (!response.ok) throw new Error('Verification check unavailable.')
      const result = await response.json()
      return result.sid === sid && result.service_sid === service && result.to === to && result.status === 'approved'
    },
  }
}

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

export function registerSmsRoutes({ app, db, encryption, guard, audit, fail, schedulingWrite, smsSender = createSmsSender(), phoneVerifier = createPhoneVerifier() }) {
  const c = name => db.collection(name)
  const invalidCode = () => fail(400, 'Code is incorrect, expired or exhausted. Request a new code if needed.')
  async function completeChallenge(user, challenge, session) {
    await c('users').updateOne({ id: user.id }, { $set: { smsPhoneEncrypted: challenge.phoneEncrypted, smsPhoneVerifiedAt: new Date(), 'notificationPreferences.appointmentSms': false } }, { session })
    await c('smsChallenges').deleteOne({ _id: user.id, id: challenge.id }, { session })
  }

  app.get('/api/v1/sms/preferences', guard('patient'), async (req, res) => {
    const phone = req.user.smsPhoneEncrypted ? encryption.decrypt(req.user.smsPhoneEncrypted) : ''
    res.json({ configured: Boolean(phoneVerifier || smsSender), remindersConfigured: Boolean(smsSender), enabled: req.user.notificationPreferences?.appointmentSms === true, verified: Boolean(req.user.smsPhoneVerifiedAt), maskedPhone: phone ? `${phone.slice(0, 3)}••••${phone.slice(-4)}` : '' })
  })
  app.post('/api/v1/sms/challenge', guard('patient'), async (req, res) => {
    if (!phoneVerifier && !smsSender) throw fail(503, 'SMS is not configured. In-app reminders remain available.')
    if (!e164(req.body.phone) || req.body.consent !== true) throw fail(400, 'Enter a country-code phone number and consent to the verification message.')
    const phone = req.body.phone, id = randomUUID(), now = new Date()
    const code = phoneVerifier ? null : String(randomInt(100000, 1000000))
    const challenge = { _id: req.user.id, id, phoneEncrypted: encryption.encrypt(phone), attempts: 0, expiresAt: new Date(+now + 10 * 60000) }
    if (phoneVerifier) challenge.provider = 'twilio-verify'
    else challenge.codeHash = hash(`${req.user.id}:${id}:${code}`)
    const hour = Math.floor(now.getTime() / 3600000)
    await schedulingWrite(req.user, async session => {
      for (const [scope, window, limit] of [[`user:${req.user.id}`, hour, 3], [`phone:${phone}`, hour, 3], ['verification-global', Math.floor(hour / 24), 20]]) {
        const key = `${hash(scope)}:${window}`
        const rate = await c('smsRateWindows').findOne({ _id: key }, { session })
        if ((rate?.count || 0) >= limit) throw fail(429, 'Verification limit reached. Try again later.')
        await c('smsRateWindows').updateOne({ _id: key }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + 48 * 3600000) } }, { upsert: true, session })
      }
      await c('smsChallenges').replaceOne({ _id: req.user.id }, challenge, { upsert: true, session })
    })
    let sid
    try {
      if (phoneVerifier) sid = await phoneVerifier.start(phone)
      else await smsSender.send({ to: phone, body: `Your NEXORA verification code is ${code}. It expires in 10 minutes. Do not share it.` })
    }
    catch { await c('smsChallenges').deleteOne({ _id: req.user.id, id }); throw fail(503, 'The verification message could not be sent. Please retry later.') }
    if (phoneVerifier) {
      const stored = await c('smsChallenges').updateOne({ _id: req.user.id, id }, { $set: { verificationSid: sid } })
      if (!stored.matchedCount) throw fail(409, 'A newer verification was requested. Use the latest code.')
    }
    await audit(req.user, 'Requested SMS verification', req.user.id)
    res.json({ challengeId: id, expiresInSeconds: 600 })
  })
  app.post('/api/v1/sms/verify', guard('patient'), async (req, res) => {
    if (typeof req.body.challengeId !== 'string' || typeof req.body.code !== 'string' || !/^\d{6}$/.test(req.body.code)) throw fail(400, 'Enter the six-digit verification code.')
    const currentChallenge = () => ({ _id: req.user.id, id: req.body.challengeId, expiresAt: { $gt: new Date() } })
    const result = await schedulingWrite(req.user, async session => {
      const challenge = await c('smsChallenges').findOne({ ...currentChallenge(), attempts: { $lt: 5 } }, { session })
      if (!challenge) throw invalidCode()
      if (challenge.provider === 'twilio-verify') {
        if (!phoneVerifier) throw fail(503, 'Phone verification is temporarily unavailable.')
        if (!verificationSid(challenge.verificationSid)) throw invalidCode()
        await c('smsChallenges').updateOne({ _id: req.user.id, id: challenge.id }, { $inc: { attempts: 1 } }, { session })
        return challenge
      }
      const valid = timingSafeEqual(Buffer.from(challenge.codeHash, 'hex'), Buffer.from(hash(`${req.user.id}:${challenge.id}:${req.body.code}`), 'hex'))
      if (!valid) { await c('smsChallenges').updateOne({ _id: req.user.id, id: challenge.id }, { $inc: { attempts: 1 } }, { session }); return false }
      await completeChallenge(req.user, challenge, session)
      return true
    })
    if (!result) throw invalidCode()
    if (result !== true) {
      let approved
      try { approved = await phoneVerifier.check(encryption.decrypt(result.phoneEncrypted), req.body.code, result.verificationSid) }
      catch { throw fail(503, 'The code could not be checked. Please retry later.') }
      if (!approved) throw invalidCode()
      await schedulingWrite(req.user, async session => {
        const challenge = await c('smsChallenges').findOne({ ...currentChallenge(), verificationSid: result.verificationSid }, { session })
        if (!challenge) throw invalidCode()
        await completeChallenge(req.user, challenge, session)
      })
    }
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
