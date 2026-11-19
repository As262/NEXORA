import nodemailer from 'nodemailer'
import { createHash } from 'node:crypto'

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
