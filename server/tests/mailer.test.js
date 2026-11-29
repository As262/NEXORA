import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createEmailJsMailer, createMailer } from '../mailer.js'

const emailJsConfig = {
  EMAILJS_SERVICE_ID: 'service_mock',
  EMAILJS_TEMPLATE_ID: 'template_mock',
  EMAILJS_PUBLIC_KEY: 'public-key-mock',
  EMAILJS_PRIVATE_KEY: 'private-key-mock',
}

test('EmailJS sends the recipient and message through a server-side template', async () => {
  let call
  const mailer = createEmailJsMailer(emailJsConfig, async (url, options) => {
    call = { url, ...options }
    return new Response('OK')
  })

  await mailer.sendMail({ to: 'patient@example.com', subject: 'Reminder', text: 'Sign in for details.' })
  assert.equal(call.url, 'https://api.emailjs.com/api/v1.0/email/send')
  assert.equal(call.method, 'POST')
  assert.equal(call.redirect, 'error')
  assert.equal(call.headers['Content-Type'], 'application/json')
  assert.ok(call.signal)
  assert.deepEqual(JSON.parse(call.body), {
    service_id: 'service_mock',
    template_id: 'template_mock',
    user_id: 'public-key-mock',
    accessToken: 'private-key-mock',
    template_params: { to_email: 'patient@example.com', subject: 'Reminder', message: 'Sign in for details.' },
  })
})

test('EmailJS requires all four settings and hides provider error details', async () => {
  for (const setting of Object.keys(emailJsConfig)) {
    assert.equal(createEmailJsMailer({ ...emailJsConfig, [setting]: '' }), undefined)
  }

  const mailer = createEmailJsMailer(emailJsConfig, async () => new Response('Sensitive provider error', { status: 429 }))
  const message = { to: 'patient@example.com', subject: 'Reminder', text: 'Test' }
  await assert.rejects(mailer.sendMail(message), { message: 'Email delivery was not acknowledged. Check provider configuration and limits.' })
})

test('HTTPS email adapter uses fixed endpoint, server credentials, configured sender and stable reminder idempotency', async () => {
  const calls = []
  const mailer = createMailer({ RESEND_API_KEY: 'mock-only-key', EMAIL_FROM: 'Clinic <clinic@example.com>' }, async (url, options) => { calls.push({ url, ...options }); return { ok: true, json: async () => ({ id: 'email-test' }) } })
  const message = { from: 'untrusted@example.org', to: 'patient@example.com', subject: 'Reminder', text: 'Sign in for details.', messageId: 'stable-job-id' }
  await mailer.sendMail(message); await mailer.sendMail(message)
  assert.equal(calls[0].url, 'https://api.resend.com/emails')
  assert.equal(calls[0].headers.Authorization, 'Bearer mock-only-key')
  assert.equal(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key'])
  assert.equal(JSON.parse(calls[0].body).from, 'Clinic <clinic@example.com>')
  assert.deepEqual(JSON.parse(calls[0].body).to, ['patient@example.com'])
  assert.ok(calls[0].signal)
})

test('email adapter fails closed on incomplete configuration and sanitizes provider errors', async () => {
  assert.equal(createMailer({}), undefined)
  assert.equal(createMailer({ RESEND_API_KEY: 'mock-only' }), undefined)
  const mailer = createMailer({ RESEND_API_KEY: 'mock-secret', EMAIL_FROM: 'clinic@example.com' }, async () => ({ ok: false, json: async () => ({ error: 'sensitive provider content' }) }))
  await assert.rejects(mailer.sendMail({ to: 'patient@example.com', subject: 'Reminder', text: 'Test' }), e => !e.message.includes('sensitive') && !e.message.includes('mock-secret'))
})
