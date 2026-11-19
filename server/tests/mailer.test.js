import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMailer } from '../mailer.js'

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
