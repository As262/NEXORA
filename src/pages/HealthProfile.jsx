import { getJson } from '../services/api'
import { useState } from 'react'
import { useNexora } from '../context/NexoraContext'
import { Alert, Button, Card, Field, Modal, Textarea } from '../components/ui'

export function HealthProfile() {
  const { patient, mutate } = useNexora()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <Card><h2 className="text-xl font-semibold">Health history</h2><p className="mt-2 text-sm text-nexora-muted">Keep your own summary up to date. Tell your clinician about important allergies during your visit.</p><form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(''); try { await mutate('/profile', Object.fromEntries(new FormData(e.currentTarget)), 'PUT') } catch (e) { setError(e.message) } finally { setBusy(false) } }}>{error && <div className="sm:col-span-2"><Alert tone="error">{error}</Alert></div>}<Field name="dateOfBirth" label="Date of birth" type="date" max={new Date().toISOString().slice(0, 10)} defaultValue={patient.dateOfBirth || ''} /><Field name="bloodGroup" label="Blood group (if known)" defaultValue={patient.bloodGroup || ''} maxLength={20} /><Textarea name="allergies" label="Allergies" defaultValue={patient.allergies || ''} maxLength={2000} /><Textarea name="medicalHistory" label="Medical history" defaultValue={patient.medicalHistory || ''} maxLength={4000} /><Field name="emergencyContact" label="Emergency contact" defaultValue={patient.emergencyContact || ''} maxLength={500} /><Button type="submit" loading={busy} className="self-end">Save health history</Button></form></Card>
}
export function RecordSharing({ record }) {
  const { appointments, doctors, mutate } = useNexora()
  const [open, setOpen] = useState(false)
  const [appointmentId, setAppointmentId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const eligible = appointments.filter(a => ['confirmed', 'completed'].includes(a.status))
  const chosen = eligible.find(a => a.id === appointmentId)
  const shared = chosen && record.sharedWithDoctorIds?.includes(chosen.doctorId)
  const save = async () => { setBusy(true); setError(''); try { await mutate(`/records/${record.id}/sharing`, { appointmentId: shared ? record.sharedWith?.find(g => g.doctorId === chosen.doctorId)?.appointmentId || appointmentId : appointmentId, shared: !shared }, 'PATCH') } catch (e) { setError(e.message) } finally { setBusy(false) } }
  return <><Button variant="secondary" className="ml-3" onClick={() => setOpen(true)}>Manage record sharing</Button>{open && <Modal title="Share this record" description="Choose an appointment's doctor. Access stays with that doctor's account until you revoke it." onClose={() => setOpen(false)}>{error && <Alert tone="error">{error}</Alert>}<p className="mb-4 text-sm text-nexora-muted">{record.sharedWithDoctorIds?.length || 0} clinician(s) currently have access to this record.</p>{record.sharedWith?.map(g => <div key={g.appointmentId} className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-nexora-border p-3"><span className="text-sm">{doctors.find(d => d.id === g.doctorId)?.name || g.doctorId}</span><Button variant="secondary" size="sm" loading={busy} onClick={async () => { setBusy(true); setError(''); try { await mutate(`/records/${record.id}/sharing`, { appointmentId: g.appointmentId, shared: false }, 'PATCH') } catch (e) { setError(e.message) } finally { setBusy(false) } }}>Remove existing access</Button></div>)}{eligible.length ? <><label className="block text-sm text-nexora-muted">Appointment<select aria-label="Record sharing appointment" value={appointmentId} onChange={e => setAppointmentId(e.target.value)} className="mt-2 w-full rounded-lg bg-nexora-surface p-3"><option value="">Choose an appointment</option>{eligible.map(a => <option key={a.id} value={a.id}>{a.doctorName || doctors.find(d => d.id === a.doctorId)?.name || a.doctorId} · {a.date}</option>)}</select></label>{chosen && <p className="my-4 text-sm">{shared ? 'This doctor currently has access.' : 'This doctor does not have access.'}</p>}<Button className="mt-4" loading={busy} disabled={!chosen} onClick={save}>{shared ? 'Revoke access' : 'Share with doctor'}</Button></> : <p className="text-sm text-nexora-muted">You need a confirmed or completed appointment before sharing a record with a doctor.</p>}</Modal>}</>
}

export function PatientClinicalHistory({ patientId }) {
  const [profile, setProfile] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <div className="mt-4"><Button variant="secondary" loading={busy} onClick={async () => { setBusy(true); setError(''); try { setProfile((await getJson(`/doctor/patients/${patientId}`)).patient) } catch (e) { setError(e.message) } finally { setBusy(false) } }}>Review health history</Button>{error && <p role="alert" className="mt-3 text-sm text-nexora-error">{error}</p>}{profile && <dl className="mt-4 grid gap-4 sm:grid-cols-2">{[['Date of birth', profile.dateOfBirth], ['Blood group', profile.bloodGroup], ['Allergies', profile.allergies], ['Medical history', profile.medicalHistory], ['Emergency contact', profile.emergencyContact]].map(([label, value]) => <div key={label}><dt className="text-xs text-nexora-muted">{label}</dt><dd className="mt-1 whitespace-pre-wrap text-sm">{value || 'Not provided'}</dd></div>)}</dl>}</div>
}
