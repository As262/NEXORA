import { useEffect, useState } from 'react'
import { getJson, postJson, updateJson } from '../services/api'
import { Button, Card, Field } from '../components/ui'

export function SmsPreferences() {
  const [settings, setSettings] = useState(null)
  const [challenge, setChallenge] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => { getJson('/sms/preferences').then(setSettings).catch(e => setError(e.message)) }, [])
  const run = async operation => {
    setBusy(true); setError(''); setNotice('')
    try { await operation(); setSettings(await getJson('/sms/preferences')) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const remindersConfigured = settings?.remindersConfigured ?? settings?.configured
  return <Card><h2 className="text-lg text-nexora-text">SMS reminders</h2><p className="mt-2 text-sm text-nexora-muted">Verify your number with a code sent by SMS.</p>{error && <p role="alert" className="my-3 text-nexora-error">{error}</p>}{notice && <p role="status" className="my-3 text-nexora-cyan">{notice}</p>}{settings && !settings.configured && <p className="mt-4 text-sm text-nexora-muted">SMS verification is unavailable. In-app reminders remain available.</p>}{settings?.configured && !remindersConfigured && <p className="mt-4 text-sm text-nexora-muted">SMS appointment reminders require a separate messaging sender.</p>}{settings?.verified && <div className="my-4 flex flex-wrap items-center gap-4"><p className="text-sm">Verified number: {settings.maskedPhone}</p><Button variant="secondary" loading={busy} onClick={() => run(async () => { await updateJson('/sms/preferences', { enabled: !settings.enabled }, 'PUT'); setNotice(settings.enabled ? 'SMS reminders disabled.' : 'SMS reminders enabled.') })} disabled={!remindersConfigured && !settings.enabled}>{settings.enabled ? 'Disable SMS reminders' : 'Enable SMS reminders'}</Button></div>}{settings?.configured && <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); run(async () => { const result = await postJson('/sms/challenge', { phone: data.get('phone'), consent: true }); setChallenge(result.challengeId); setNotice('Verification code sent. Enter it below.') }) }}><Field name="phone" label={settings.verified ? 'New phone number' : 'Phone number with country code'} placeholder="+919876543210" type="tel" pattern="\+[1-9][0-9]{7,14}" required maxLength={16} /><label className="flex gap-2 text-sm text-nexora-muted"><input type="checkbox" required />Send a verification SMS to this number.</label><Button type="submit" loading={busy} variant="secondary">Send verification code</Button></form>}{challenge && <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); const code = new FormData(e.currentTarget).get('code'); run(async () => { await postJson('/sms/verify', { challengeId: challenge, code }); setChallenge(''); setNotice('Phone verified.') }) }}><Field name="code" label="Verification code" required pattern="[0-9]{6}" inputMode="numeric" autoComplete="one-time-code" maxLength={6} /><Button type="submit" loading={busy}>Verify phone</Button></form>}</Card>
}
