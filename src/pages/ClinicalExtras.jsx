import { useEffect, useState } from 'react'
import { Alert, Button, Card } from '../components/ui'
import { downloadUrl, getJson, postJson, updateJson } from '../services/api'

export function PrescriptionVerification({ id }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <div className="mt-3"><Button variant="secondary" loading={busy} onClick={async () => { setBusy(true); setError(''); try { setResult(await getJson(`/prescriptions/${id}/verify`)) } catch (e) { setError(e.message) } finally { setBusy(false) } }}>Verify prescription integrity</Button>{error && <p role="alert" className="mt-2 text-nexora-error">{error}</p>}{result && <p role="status" className="mt-2 text-sm text-nexora-muted">{result.status === 'verified' ? 'Record integrity verified.' : result.status === 'unsigned' ? 'This older prescription has no integrity signature.' : 'Integrity verification failed.'} {result.signedAt && `Signed at ${new Date(result.signedAt).toLocaleString()}.`} {result.message} This verifies server record integrity; it is not a certified clinician digital signature.</p>}</div>
}
export function NotificationPreferences() {
  const [preferences, setPreferences] = useState(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { getJson('/notification-preferences').then(r => setPreferences(r.preferences)).catch(e => setError(e.message)) }, [])
  return <Card><h2 className="text-lg text-nexora-text">Appointment reminders</h2><p className="mt-2 text-sm text-nexora-muted">In-app reminders are enabled. Email reminders require the site's email service; configure SMS reminders separately after phone verification.</p>{error && <p role="alert" className="mt-3 text-nexora-error">{error}</p>}{preferences && <form className="mt-4 space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setSaved(false); setError(''); try { const result = await updateJson('/notification-preferences', { preferences }, 'PUT'); setPreferences(result.preferences); setSaved(true) } catch (e) { setError(e.message) } finally { setBusy(false) } }}><label className="flex gap-3 text-sm text-nexora-muted"><input type="checkbox" checked={preferences.appointmentEmail} onChange={e => { setPreferences({ ...preferences, appointmentEmail: e.target.checked }); setSaved(false) }} />Email me appointment reminders</label><Button type="submit" loading={busy}>Save reminder preferences</Button>{saved && <p role="status" className="text-nexora-success">Reminder preferences saved.</p>}</form>}</Card>
}
export function ConsultationFiles({ appointmentId }) {
  const [files, setFiles] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reload = async () => { try { setFiles((await getJson(`/consults/${appointmentId}/files`)).files); setError('') } catch (e) { setError(e.message) } }
  useEffect(() => { let active = true; getJson(`/consults/${appointmentId}/files`).then(r => { if (active) setFiles(r.files) }).catch(e => { if (active) setError(e.message) }); return () => { active = false } }, [appointmentId])
  const upload = async e => {
    e.preventDefault(); const form = e.currentTarget; const file = new FormData(form).get('file'); setBusy(true); setError('')
    try {
      if (!file?.size || file.size > 2 * 1024 * 1024) throw new Error('Choose a PDF, PNG or JPEG file up to 2 MB.')
      if (!['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)) throw new Error('Only PDF, PNG and JPEG files are supported.')
      const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = () => reject(new Error('The file could not be read.')); reader.readAsDataURL(file) })
      await postJson(`/consults/${appointmentId}/files`, { name: file.name, type: file.type, data })
      await reload(); form.reset()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <Card><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg text-nexora-text">Shared consultation files</h2><Button variant="secondary" onClick={reload}>Refresh shared files</Button></div><p className="mt-3 text-sm text-nexora-muted">Files are encrypted and accessible only to this consultation's participants during the join window.</p>{error && <Alert tone="error" className="mt-3">{error}</Alert>}<ul className="my-4 space-y-3">{files.map(file => <li key={file.id}><a className="text-nexora-cyan underline" href={downloadUrl(`/consults/${appointmentId}/files/${file.id}`)}>{file.name}</a><span className="ml-2 text-xs text-nexora-muted">{Math.ceil(file.size / 1024)} KB</span></li>)}</ul>{!files.length && <p className="my-3 text-sm text-nexora-muted">No shared files yet.</p>}<form className="flex flex-wrap gap-3" onSubmit={upload}><input name="file" aria-label="Consultation file" type="file" required accept="application/pdf,image/png,image/jpeg" className="max-w-full text-sm text-nexora-muted" /><Button type="submit" loading={busy}>Share file</Button></form></Card>
}
