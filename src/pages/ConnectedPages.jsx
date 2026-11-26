import { SmsPreferences } from './SmsPreferences'
import { HealthProfile, RecordSharing, PatientClinicalHistory } from './HealthProfile'
import { MedicationField } from './MedicineCatalog'
import { NotificationPreferences, PrescriptionVerification } from './ClinicalExtras'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams, useLocation } from 'react-router-dom'
import { useNexora } from '../context/NexoraContext'
import { Alert, Badge, Button, Card, Field, Modal, SectionHeading, Textarea } from '../components/ui'
import { PageHeader } from '../components/common/PortalPrimitives'
import { downloadUrl, postJson } from '../services/api'
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton'

function Empty({ children = 'No items yet.' }) { return <Card className="py-10 text-center text-nexora-muted">{children}</Card> }
function ErrorMessage({ error }) { return error ? <Alert tone="error">{error}</Alert> : null }
function Download({ kind, item }) { return <a className="inline-block rounded-lg border border-nexora-border px-4 py-2 text-sm text-nexora-cyan" href={downloadUrl(`/${kind}/${item.id}/${item.hasFile ? 'file' : 'pdf'}`)}>Download {item.hasFile ? 'file' : 'PDF'}</a> }

function DoctorAvailability({ doctors }) {
  const available = doctors.filter(doctor => Object.values(doctor.slots || {}).some(times => times.length))
  return (
    <Card>
      <section aria-labelledby="doctor-availability-heading">
        <h2 id="doctor-availability-heading" className="text-lg font-semibold text-nexora-text">Doctor availability</h2>
        {available.length ? (
          <ul className="mt-2 divide-y divide-nexora-border">
            {available.map(doctor => (
              <li key={doctor.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-nexora-text">{doctor.name}</p>
                  <p className="text-sm text-nexora-muted">{doctor.specialty} · {doctor.nextSlot}</p>
                </div>
                <Link className="rounded-lg border border-nexora-border px-3 py-2 text-sm text-nexora-cyan hover:bg-nexora-surface" to={`/patient/booking/${doctor.id}`} aria-label={`Choose a time with ${doctor.name}`}>Choose a time</Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-nexora-muted">No upcoming slots are available. Refresh appointments to check again.</p>}
      </section>
    </Card>
  )
}

export function ConnectedAppointments() {
  const { appointments, doctors, currentUser, mutate, refresh } = useNexora()
  const navigate = useNavigate()
  const { appointmentId } = useParams()
  const [editing, setEditing] = useState(null)
  const [statusFilter, setStatusFilter] = useState('all')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer) }, [])
  const patient = currentUser.role === 'patient'
  const search = new URLSearchParams(window.location.search).get('q')?.toLowerCase() || ''
  const searchMatches = (appointmentId ? appointments.filter(a => a.id === appointmentId) : appointments)
    .filter(a => !search || `${a.patientName} ${a.reason} ${a.date}`.toLowerCase().includes(search))
  const rows = statusFilter === 'all' ? searchMatches : searchMatches.filter(a => a.status === statusFilter)
  const statusHasNoMatches = !appointmentId && statusFilter !== 'all' && searchMatches.length > 0 && !rows.length
  const doctor = doctors.find(d => d.id === editing?.doctorId)
  const run = async (id, action, body = {}) => {
    setBusy(true); setError('')
    try { await mutate(`/appointments/${id}/${action}`, body, 'PATCH'); setEditing(null) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <div className="space-y-6"><PageHeader title={appointmentId ? 'Appointment details' : 'Appointments'} description="Times are Asia/Kolkata (IST). Video opens 15 minutes before a video appointment and closes 30 minutes after it ends." actions={<><Button variant="secondary" onClick={() => refresh().catch(e => setError(e.message))}>Refresh appointments</Button>{patient && <Button onClick={() => navigate('/patient/discover')}>Book appointment</Button>}</>} /><ErrorMessage error={error} />{!appointmentId && <label className="block text-sm text-nexora-muted">Show appointments<select aria-label="Appointment status" className="ml-3 rounded-lg bg-nexora-surface p-3" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>}
    {statusHasNoMatches && <Empty>
      <p>No appointments match the selected status.</p>
      <Button className="mt-3" variant="secondary" onClick={() => setStatusFilter('all')}>Show all statuses</Button>
    </Empty>}
    {!rows.length && !statusHasNoMatches && <Empty>
      {!appointmentId && appointments.length ? 'No appointments match your search.' : 'No appointments found. Book a consultation to get started.'}
    </Empty>}
    {rows.map(a => <Card key={a.id}><div className="flex flex-wrap items-start justify-between gap-4"><div><Badge tone={a.active ? 'success' : 'default'}>{a.status}</Badge><h2 className="mt-3 text-xl font-semibold text-nexora-text">{patient ? a.doctorName || doctors.find(d => d.id === a.doctorId)?.name || 'Your clinician' : a.patientName}</h2><p className="mt-2 text-nexora-cyan">{a.date} · {a.time} IST · {a.duration}</p><p className="mt-2 text-sm text-nexora-muted">{a.reason}</p><p className="mt-2 text-xs text-nexora-muted">{a.paymentStatus}</p></div><div className="flex flex-wrap gap-2">{['confirmed', 'completed'].includes(a.status) && <Link className="self-center px-2 text-sm text-nexora-cyan" to={`/${currentUser.role}/consultation-summary/${a.id}`}>Visit summary</Link>}{a.active && <><Button disabled={!String(a.mode).toLowerCase().includes('video') || now < Date.parse(a.startAt) - 900000 || now > Date.parse(a.endAt) + 1800000} title="Video opens 15 minutes before the appointment and closes 30 minutes after it ends." onClick={() => navigate(`/${currentUser.role}/consultation/${a.id}`)}>Join video call</Button>{patient && <Button variant="secondary" disabled={busy || now >= Date.parse(a.startAt)} onClick={() => { setEditing(a); setDate(''); setTime('') }}>Reschedule</Button>}<Button variant="danger" disabled={busy || now >= Date.parse(a.startAt)} onClick={() => run(a.id, 'cancel')}>Cancel appointment</Button>{!patient && <><Button variant="secondary" onClick={() => navigate(`/doctor/prescriptions/new?appointment=${a.id}`)}>Write prescription</Button><Button variant="secondary" disabled={busy || now < Date.parse(a.startAt)} onClick={() => run(a.id, 'complete')}>Mark completed</Button></>}</>}</div></div>{a.intakeNotes && <p className="mt-4 text-sm text-nexora-muted">Intake: {a.intakeNotes}</p>}</Card>)}{patient && !appointmentId && <DoctorAvailability doctors={doctors} />}
    {editing && <Modal
      title="Reschedule appointment"
      description="Choose a currently available slot. All times are IST."
      onClose={() => setEditing(null)}
      footer={<Button loading={busy} disabled={!date || !time} onClick={() => run(editing.id, 'reschedule', { date, time, version: editing.version || 0 })}>Save new time</Button>}
    >
      <ErrorMessage error={error} />
      <div className="mb-4">
        <p className="text-sm text-nexora-muted">Current appointment</p>
        <p className="mt-1 text-nexora-text">{editing.date} · {editing.time} IST</p>
      </div>
      <label className="block text-sm text-nexora-muted">
        New appointment date
        <select aria-label="New appointment date" value={date} onChange={e => { setDate(e.target.value); setTime('') }} className="mt-2 w-full rounded-lg bg-nexora-surface p-3">
          <option value="">Choose date</option>
          {Object.keys(doctor?.slots || {}).map(d => <option key={d}>{d}</option>)}
        </select>
      </label>
      <label className="mt-4 block text-sm text-nexora-muted">
        New appointment time
        <select aria-label="New appointment time" value={time} onChange={e => setTime(e.target.value)} className="mt-2 w-full rounded-lg bg-nexora-surface p-3">
          <option value="">Choose time</option>
          {(doctor?.slots[date] || []).map(t => <option key={t}>{t}</option>)}
        </select>
      </label>
    </Modal>}
  </div>
}

export function ConnectedRecords() {
  const { records, prescriptions, mutate, currentUser } = useNexora()
  const { recordId, prescriptionId } = useParams()
  const isRx = window.location.pathname.includes('prescriptions')
  const kind = isRx ? 'prescriptions' : 'records'
  const items = isRx ? prescriptions : records
  const id = prescriptionId || recordId
  const visible = id ? items.filter(r => r.id === id) : items
  const [upload, setUpload] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async e => {
    e.preventDefault(); setBusy(true); setError('')
    const form = new FormData(e.currentTarget)
    try {
      const file = form.get('file')
      let attachment
      if (file?.size) {
        if (file.size > 2 * 1024 * 1024) throw new Error('Choose a file smaller than 2 MB.')
        const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file) })
        attachment = { name: file.name, type: file.type, data }
      }
      await mutate('/records', { title: form.get('title'), summary: form.get('summary'), file: attachment })
      setUpload(false)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <div className="space-y-6"><PageHeader title={isRx ? 'Prescriptions' : 'Medical records'} description="Reports and prescriptions from your care. You control which appointment doctors can access your uploaded records." actions={!isRx && currentUser.role === 'patient' && <Button onClick={() => setUpload(true)}>Upload record</Button>} />{!visible.length && <Empty>{id ? 'Document not found.' : 'No documents yet.'}</Empty>}{visible.map(r => <Card key={r.id}><Badge>{r.status}</Badge><h2 className="mt-3 text-xl font-semibold text-nexora-text">{r.medication || r.title}</h2><p className="mt-2 text-sm text-nexora-cyan">{r.date} · {r.source || r.pharmacy}</p><p className="mt-3 text-sm text-nexora-muted">{r.dose || r.summary}</p><ul className="my-4 space-y-2 text-sm text-nexora-muted">{(r.instructions || r.details || []).map((v, i) => <li key={i}>{v}</li>)}</ul><Download kind={kind} item={r} />{!isRx && currentUser.role === 'patient' && <RecordSharing record={r} />}{isRx && <PrescriptionVerification id={r.id} />}</Card>)}{upload && <Modal title="Upload a medical record" description="PDF, JPEG or PNG up to 2 MB. Stored encrypted in MongoDB." onClose={() => setUpload(false)}><form className="space-y-4" onSubmit={submit}><ErrorMessage error={error} /><Field name="title" label="Title" required minLength={2} maxLength={200} /><Textarea name="summary" label="Summary" required maxLength={2000} /><input aria-label="Medical record file" name="file" type="file" accept="application/pdf,image/png,image/jpeg" /><Button type="submit" loading={busy}>Save record</Button></form></Modal>}</div>
}

export function ConnectedSettings() {
  const { patient, currentUser, mutate, setDemoMessage } = useNexora()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async e => {
    e.preventDefault(); setBusy(true); setError('')
    try { await mutate('/profile', Object.fromEntries(new FormData(e.currentTarget)), 'PUT') } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return <div className="space-y-6"><PageHeader title="Profile & account" description="Manage your saved profile and Google account connection." /><ErrorMessage error={error} /><Card><form onSubmit={save} className="grid gap-4 sm:grid-cols-2">{[['firstName', 'First name'], ['lastName', 'Last name'], ['phone', 'Phone'], ['pronouns', 'Pronouns'], ['address', 'Address'], ['insurance', 'Insurance'], ['planId', 'Member ID']].map(([key, label]) => <Field key={`${currentUser.id}-${key}`} name={key} label={label} defaultValue={patient[key] || ''} maxLength={500} />)}<p className="text-sm text-nexora-muted">Account email: {currentUser.email}<br />Scheduling timezone: Asia/Kolkata (IST)</p><Button type="submit" loading={busy}>Save profile</Button></form></Card>{currentUser.role === 'patient' && <HealthProfile />}<NotificationPreferences />{currentUser.role === 'patient' && <SmsPreferences />}<Card><SectionHeading title="Link your Google account" description="Use a Google account with the same email. Your assigned role is preserved." /><div className="mt-5"><GoogleSignInButton onCredential={async credential => { try { await postJson('/auth/link-google', { credential }); setDemoMessage('Google account linked') } catch (e) { setError(e.message) } }} /></div></Card></div>
}

export function ConnectedAvailability() {
  const { availability, scheduleSettings, mutate } = useNexora()
  const [rules, setRules] = useState(availability.map(r => ({ ...r, blocksText: r.blocks.join(', ') })))
  const [settings, setSettings] = useState({ slotMinutes: 30, bufferMinutes: 0, leavesText: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => { setRules(availability.map(r => ({ ...r, blocksText: r.blocks.join(', ') }))) }, [availability])
  useEffect(() => { if (scheduleSettings) setSettings({ slotMinutes: scheduleSettings.slotMinutes || 30, bufferMinutes: scheduleSettings.bufferMinutes || 0, leavesText: (scheduleSettings.leaves || []).join(', ') }) }, [scheduleSettings])
  const saveAvailability = async e => {
    e.preventDefault()
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await mutate('/availability', {
        availability: rules.map(({ blocksText, ...rule }) => ({
          ...rule,
          blocks: blocksText.split(',').map(value => value.trim()).filter(Boolean),
        })),
        slotMinutes: Number(settings.slotMinutes),
        bufferMinutes: Number(settings.bufferMinutes),
        leaves: settings.leavesText.split(',').map(value => value.trim()).filter(Boolean),
      }, 'PUT')
      setSaved(true)
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }
  return <div className="space-y-6"><PageHeader title="Weekly availability" description="Recurring appointments in Asia/Kolkata (IST). Use 09:00 AM – 12:00 PM intervals, separated by commas. Existing bookings and payment holds are protected from conflicting edits." /><ErrorMessage error={error} />
    <p role="status" className={saved ? 'text-sm text-nexora-success' : 'sr-only'}>
      {saved && 'Availability saved.'}
    </p>
    <Card><form className="space-y-4" onChange={() => setSaved(false)} onSubmit={saveAvailability}><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm text-nexora-muted">Appointment duration<select aria-label="Appointment duration" value={settings.slotMinutes} onChange={e => setSettings(v => ({ ...v, slotMinutes: e.target.value }))} className="ml-3 rounded-lg bg-nexora-surface p-3"><option value="30">30 minutes</option><option value="60">60 minutes</option></select></label><label className="text-sm text-nexora-muted">Buffer after appointment<select aria-label="Buffer after appointment" value={settings.bufferMinutes} onChange={e => setSettings(v => ({ ...v, bufferMinutes: e.target.value }))} className="ml-3 rounded-lg bg-nexora-surface p-3"><option value="0">None</option><option value="30">30 minutes</option></select></label></div><Field label="Leave dates (YYYY-MM-DD, comma separated)" value={settings.leavesText} onChange={e => setSettings(v => ({ ...v, leavesText: e.target.value }))} />{rules.map((r, i) => <div key={r.day} className="flex flex-wrap items-center gap-3"><label className="w-32 text-sm text-nexora-text"><input type="checkbox" checked={r.active} onChange={e => setRules(rows => rows.map((v, j) => j === i ? { ...v, active: e.target.checked } : v))} /> {r.day}</label><input aria-label={`${r.day} intervals`} className="min-w-60 flex-1 rounded-lg bg-nexora-surface p-3 text-sm text-nexora-text" value={r.blocksText} onChange={e => setRules(rows => rows.map((v, j) => j === i ? { ...v, blocksText: e.target.value } : v))} /></div>)}<Button type="submit" loading={busy}>Save availability</Button></form></Card></div>
}

export function ConnectedPrescriptionEditor() {
  const { appointments, mutate } = useNexora()
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <div className="space-y-6"><PageHeader title="Create prescription" description="Save a patient-specific prescription and downloadable PDF. Pharmacy transmission and certified EPCS are not connected." /><Card><form className="space-y-4" onSubmit={async e => { e.preventDefault(); const data = Object.fromEntries(new FormData(e.currentTarget)); setBusy(true); try { await mutate('/prescriptions', { ...data, instructions: data.instructions.split('\n').filter(Boolean) }); navigate('/doctor/appointments') } catch (e) { setError(e.message) } finally { setBusy(false) } }}><ErrorMessage error={error} /><label className="block text-sm text-nexora-muted">Appointment<select aria-label="Prescription appointment" name="appointmentId" required defaultValue={new URLSearchParams(window.location.search).get('appointment') || ''} className="mt-2 w-full rounded-lg bg-nexora-surface p-3"><option value="">Select patient appointment</option>{appointments.filter(a => a.status !== 'cancelled').map(a => <option key={a.id} value={a.id}>{a.patientName} · {a.date} · {a.reason}</option>)}</select></label><MedicationField /><Field label="Dose and frequency" name="dose" required minLength={2} maxLength={500} /><Field label="Pharmacy (optional)" name="pharmacy" maxLength={200} /><Textarea label="Instructions (one per line)" name="instructions" maxLength={2000} /><Button type="submit" loading={busy}>Save prescription</Button></form></Card></div>
}

export function ConnectedDoctorDashboard() {
  const { currentUser, appointments, prescriptions } = useNexora()
  return <div className="space-y-6"><PageHeader title={`Welcome, ${currentUser.name}`} description="Your appointment queue and clinical workspace." /><div className="grid gap-4 sm:grid-cols-3">{[['Upcoming appointments', appointments.filter(a => a.active && Date.parse(a.endAt) > Date.now()).length], ['Completed consultations', appointments.filter(a => a.status === 'completed').length], ['Prescriptions', prescriptions.length]].map(([label, value]) => <Card key={label}><p className="text-sm text-nexora-muted">{label}</p><p className="mt-3 text-3xl text-nexora-cyan">{value}</p></Card>)}</div><ConnectedAppointments /></div>
}

export function ConnectedAdmin() {
  const { users, doctors, auditLogs, mutate, refresh } = useNexora()
  const [error, setError] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get('q') || ''
  const setQuery = q => setSearchParams(q ? { q } : {})
  const [editingUser, setEditingUser] = useState(null)
  const [nextRole, setNextRole] = useState('patient')
  const [create, setCreate] = useState(false)
  const [busy, setBusy] = useState(false)
  const pathname = window.location.pathname
  const logs = pathname.includes('audit-logs')
  const verification = pathname.includes('verification')
  const telemetry = pathname.includes('telemetry')
  const run = async (path, body) => { setError(''); try { await mutate(path, body, 'PATCH'); return true } catch (e) { setError(e.message); return false } }
  return <div className="space-y-6"><PageHeader title={logs ? 'Audit trail' : verification ? 'Doctor verification' : telemetry ? 'System activity' : 'Administration'} description="Manage accounts, approve doctor access and review recorded activity." actions={<><Button variant="secondary" onClick={() => refresh().catch(e => setError(e.message))}>Refresh</Button><Button onClick={() => setCreate(true)}>Create user</Button></>} /><ErrorMessage error={error} />{telemetry ? <><div className="grid gap-4 sm:grid-cols-3">{[['Accounts in loaded directory', users.length], ['Approved doctor profiles', doctors.filter(d => d.approved).length], ['Recent audit events loaded', auditLogs.length]].map(([label, count]) => <Card key={label}><h2 className="text-sm text-nexora-muted">{label}</h2><p className="mt-3 text-3xl text-nexora-cyan">{count}</p></Card>)}</div><Card>Counts reflect the current workspace response. Use hosting and database dashboards for infrastructure latency, uptime and resource monitoring.</Card></> : logs ? auditLogs.map(log => <Card key={log.id}><p className="text-sm text-nexora-text">{log.action} · {log.actor}</p><p className="mt-2 text-xs text-nexora-muted">{log.timestamp} · {log.resource}</p></Card>) : verification ? doctors.map(d => <Card key={d.id}><div className="flex items-center justify-between gap-3"><p className="text-nexora-text">{d.name} · {d.specialty}</p><Button onClick={() => run(`/admin/doctors/${d.id}`, { approved: !d.approved })}>{d.approved ? 'Suspend bookings' : 'Approve bookings'}</Button></div></Card>) : <><Field label="Search users" value={query} onChange={e => setQuery(e.target.value)} />{users.filter(u => `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(query.toLowerCase())).map(u => <Card key={u.id}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold text-nexora-text">{u.name}</h2><p className="mt-2 text-sm text-nexora-muted">{u.email} · {u.id}</p><p className="mt-2 text-xs text-nexora-cyan">{u.role} · {u.status}</p></div><div className="flex flex-wrap gap-2">{u.role.toLowerCase() !== 'admin' && <Button variant="secondary" onClick={() => { setEditingUser(u); setNextRole(u.role.toLowerCase()); setError('') }}>Change role</Button>}<Button variant="secondary" disabled={u.role.toLowerCase() === 'admin'} title={u.role.toLowerCase() === 'admin' ? 'Administrator access is managed separately' : undefined} onClick={() => run(`/admin/users/${u.id}`, { disabled: u.status !== 'Disabled' })}>{u.status === 'Disabled' ? 'Enable access' : 'Disable access'}</Button></div></div></Card>)}</>}{editingUser && <Modal title="Change account role" description={`Update ${editingUser.name}. Role changes revoke existing sessions. Active appointments must be resolved first.`} onClose={() => setEditingUser(null)}><form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); const values = Object.fromEntries(new FormData(e.currentTarget)); if (await run(`/admin/users/${editingUser.id}`, values)) setEditingUser(null); setBusy(false) }}><ErrorMessage error={error} /><label className="block text-sm text-nexora-muted">Assigned role<select aria-label="Assigned role" name="role" value={nextRole} onChange={e => setNextRole(e.target.value)} className="ml-3 rounded-lg bg-nexora-surface p-2"><option value="patient">Patient</option><option value="doctor">Doctor</option></select></label>{nextRole === 'doctor' && <label className="block text-sm text-nexora-muted">Doctor profile<select name="doctorId" aria-label="Role doctor profile" required defaultValue={editingUser.doctorId || ''} className="mt-2 w-full rounded-lg bg-nexora-surface p-2"><option value="">Choose a doctor profile</option>{doctors.filter(d => (!d.ownerUserId || d.ownerUserId === editingUser.id) && !users.some(u => u.doctorId === d.id && u.id !== editingUser.id)).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}<Button type="submit" loading={busy}>Save role</Button></form></Modal>}{create && <Modal title="Create account" description="Patients can also self-register. Doctors must be assigned an unclaimed doctor profile." onClose={() => setCreate(false)}><form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await mutate('/admin/users', Object.fromEntries(new FormData(e.currentTarget))); setCreate(false) } catch (e) { setError(e.message) } finally { setBusy(false) } }}><ErrorMessage error={error} /><Field name="name" label="Full name" required minLength={2} /><Field name="email" type="email" label="Email" required /><Field name="password" type="password" label="Initial password" required minLength={12} /><label className="block text-sm text-nexora-muted">Role<select aria-label="New user role" name="role" className="ml-3 rounded-lg bg-nexora-surface p-2"><option value="patient">Patient</option><option value="doctor">Doctor</option></select></label><label className="block text-sm text-nexora-muted">Doctor profile<select aria-label="Assigned doctor profile" name="doctorId" className="mt-2 w-full rounded-lg bg-nexora-surface p-2"><option value="">For doctors only</option>{doctors.filter(d => !d.ownerUserId && !users.some(u => u.doctorId === d.id)).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label><Button type="submit" loading={busy}>Create account</Button></form></Modal>}</div>
}

export function ConnectedDoctorModule({ title }) {
  const { appointments, prescriptions, records } = useNexora()
  const location = useLocation()
  const analytics = location.pathname.endsWith('/analytics')
  const messages = location.pathname.endsWith('/messages')
  const patients = [...new Set(appointments.map(a => a.patientId))]
  return <div className="space-y-6"><PageHeader title={analytics ? 'Consultation activity' : messages ? 'Consultation history & chat' : title || 'Patient history'} description="Information from your assigned appointments. All times are IST." />{analytics ? <div className="grid gap-4 sm:grid-cols-3">{[['Scheduled appointments', appointments.filter(a => a.active).length], ['Completed consultations', appointments.filter(a => a.status === 'completed').length], ['Cancelled appointments', appointments.filter(a => a.status === 'cancelled').length], ['Patients seen or booked', patients.length], ['Prescriptions issued', prescriptions.length]].map(([label, count]) => <Card key={label}><h2 className="text-sm text-nexora-muted">{label}</h2><p className="mt-3 text-3xl text-nexora-cyan">{count}</p></Card>)}</div> : messages ? <><p className="text-sm text-nexora-muted">Chat is available inside each authorized video consultation during its join window. There is no separate triage inbox.</p><ConnectedAppointments /></> : <>{!patients.length && <Empty>No assigned patient appointments yet.</Empty>}{patients.map(id => { const visits = appointments.filter(a => a.patientId === id); return <Card key={id}><h2 className="text-lg text-nexora-text">{visits[0].patientName}</h2><PatientClinicalHistory patientId={id} />{visits.map(a => <div key={a.id} className="mt-4 text-sm text-nexora-muted"><p>{a.date} · {a.time} IST · {a.status}</p><p>{a.reason}</p></div>)}{records.filter(r => r.patientId === id).map(r => <div key={r.id} className="mt-4 border-t border-nexora-border pt-4"><p className="mb-2 text-sm">Shared record: {r.title}</p><p className="mb-2 text-sm text-nexora-muted">{r.summary}</p><Download kind="records" item={r} /></div>)}{prescriptions.filter(p => p.patientId === id).map(p => <div key={p.id} className="mt-4"><p className="mb-2 text-sm text-nexora-muted">{p.medication} · {p.date}</p><Download kind="prescriptions" item={p} /></div>)}</Card> })}</>}<Link className="text-nexora-cyan" to="/doctor/appointments">Open appointments</Link></div>
}
