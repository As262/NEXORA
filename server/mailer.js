import nodemailer from 'nodemailer'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

export function createEmailJsMailer(env = process.env, request = fetch) {
  const { EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY } = env
  if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID || !EMAILJS_PUBLIC_KEY || !EMAILJS_PRIVATE_KEY) return undefined

  let nextRequestAt = 0
  return {
    async sendMail({ to, subject, text }) {
      // EmailJS allows one request per second. Recheck after any delay or competing send.
      while (performance.now() < nextRequestAt) {
        await delay(Math.ceil(nextRequestAt - performance.now()))
      }
      nextRequestAt = performance.now() + 1000

      let response
      try {
        response = await request('https://api.emailjs.com/api/v1.0/email/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(15000),
          redirect: 'error',
          body: JSON.stringify({
            service_id: EMAILJS_SERVICE_ID,
            template_id: EMAILJS_TEMPLATE_ID,
            user_id: EMAILJS_PUBLIC_KEY,
            accessToken: EMAILJS_PRIVATE_KEY,
            template_params: { to_email: to, subject, message: text },
          }),
        })
        await response.text()
      } catch { throw new Error('Email provider unavailable.') }
      if (!response.ok) throw new Error('Email delivery was not acknowledged. Check provider configuration and limits.')
    },
    close() {},
  }
}

// HTTPS transport works on hosts whose free plans block SMTP ports.
export function createMailer(env = process.env, request = fetch) {
  if (env.RESEND_API_KEY) {
    if (!env.EMAIL_FROM) return undefined
    return {
      async sendMail(message) {
        const headers = { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }
        if (message.messageId) headers['Idempotency-Key'] = createHash('sha256').update(message.messageId).digest('hex')
        let response
        try {
          response = await request('https://api.resend.com/emails', {
            method: 'POST', headers, signal: AbortSignal.timeout(15000),
            body: JSON.stringify({ from: env.EMAIL_FROM, to: [message.to], subject: message.subject, text: message.text }),
          })
        } catch { throw new Error('Email provider unavailable.') }
        const result = await response.json().catch(() => null)
        if (!response.ok || !result?.id) throw new Error('Email delivery was not acknowledged. Check provider configuration and limits.')
        return { messageId: result.id }
      },
      close() {},
    }
  }
  if (!env.SMTP_HOST) return undefined
  return nodemailer.createTransport({ host: env.SMTP_HOST, port: Number(env.SMTP_PORT || 587), secure: Number(env.SMTP_PORT) === 465,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000,
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
  })
}
