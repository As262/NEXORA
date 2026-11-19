import { useEffect } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useNexora } from '../context/NexoraContext'
import { Button, Card, Field, Textarea } from '../components/ui'
import { PageHeader } from '../components/common/PortalPrimitives'

export function BookingFlow() {
  const { doctorId } = useParams()
  const { doctors, selectDoctor, booking, updateBooking } = useNexora()
  const doctor = doctors.find(d => d.id === doctorId)
  const navigate = useNavigate()
  useEffect(() => { if (doctorId) selectDoctor(doctorId) }, [doctorId, selectDoctor])
  if (!doctor || !Object.keys(doctor.slots || {}).length) return <Card>No appointments available. <Link className="text-nexora-cyan" to="/patient/discover">Find another doctor</Link></Card>
  return <div className="space-y-6"><PageHeader title={`Book ${doctor.name}`} description={`Choose an available ${doctor.slotMinutes || 30}-minute appointment. Times are Asia/Kolkata (IST).`} /><Card><form className="space-y-5" onSubmit={e => { e.preventDefault(); navigate('/patient/payment') }}><label className="block text-sm text-nexora-muted">Date<select aria-label="Appointment date" required value={booking.date} onChange={e => updateBooking({ date: e.target.value, time: doctor.slots[e.target.value]?.[0] || '' })} className="mt-2 w-full rounded-lg bg-nexora-surface p-3"><option value="">Select date</option>{Object.keys(doctor.slots).map(date => <option key={date}>{date}</option>)}</select></label><label className="block text-sm text-nexora-muted">Time (IST)<select aria-label="Appointment time" required value={booking.time} onChange={e => updateBooking({ time: e.target.value })} className="mt-2 w-full rounded-lg bg-nexora-surface p-3"><option value="">Select time</option>{(doctor.slots[booking.date] || []).map(time => <option key={time}>{time}</option>)}</select></label><label className="block text-sm text-nexora-muted">Consultation type<select aria-label="Consultation type" value={booking.mode} onChange={e => updateBooking({ mode: e.target.value })} className="ml-3 rounded-lg bg-nexora-surface p-3"><option value="video">Video</option><option value="in-person">In person</option></select></label><Field label="Reason for visit" value={booking.reason} onChange={e => updateBooking({ reason: e.target.value })} required minLength={3} maxLength={500} /><Textarea label="Intake notes (optional)" value={booking.intakeNotes} onChange={e => updateBooking({ intakeNotes: e.target.value })} maxLength={2000} /><Button type="submit">Review booking</Button></form></Card></div>
}
export { PaymentCheckout as CheckoutPage } from './PaymentCheckout'
export function ConfirmationPage() {
  const { appointmentId } = useParams()
  const { appointments, doctors } = useNexora()
  const a = appointments.find(a => a.id === appointmentId)
  if (!a) return <Card>Appointment not found.</Card>
  const calendar = () => {
    const utc = value => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nexora//Appointments//EN', 'BEGIN:VEVENT', `UID:${a.id}@nexora`, `DTSTAMP:${utc(new Date())}`, `DTSTART:${utc(a.startAt)}`, `DTEND:${utc(a.endAt)}`, 'SUMMARY:NEXORA consultation', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n')
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }))
    const link = document.createElement('a'); link.href = url; link.download = `${a.id}.ics`; link.click(); URL.revokeObjectURL(url)
  }
  return <div className="space-y-6"><PageHeader title="Booking confirmed" description="Your appointment is saved and visible to your doctor." /><Card><h2 className="text-xl text-nexora-text">{doctors.find(d => d.id === a.doctorId)?.name}</h2><p className="my-4 text-nexora-cyan">{a.date} · {a.time} IST</p><p className="mb-5 text-nexora-muted">{a.reason}</p><div className="flex flex-wrap gap-3"><Link className="rounded-lg bg-nexora-cyan px-4 py-2 text-nexora-canvas" to={`/patient/appointments/${a.id}`}>View appointment</Link><Link className="rounded-lg border border-nexora-border px-4 py-2 text-nexora-cyan" to={`/patient/waiting-room/${a.id}`}>Open waiting room</Link><Button variant="secondary" onClick={calendar}>Add to calendar</Button></div></Card></div>
}
