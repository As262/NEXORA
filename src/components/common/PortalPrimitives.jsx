import { ArrowRight, CalendarDays, Check, ChevronRight, Clock3, FileText, Star } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Avatar, Badge, Button, Card } from '../ui'
import { formatCurrency, formatDate } from '../../utils/formatters'
import { cn } from '../../utils/cn'

export function PageHeader({ eyebrow, title, description, actions, children }) {
  return (
    <div className="mb-7 flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
      <div className="max-w-3xl">
        {eyebrow ? <p className="mb-2 font-body text-[11px] font-bold uppercase tracking-[0.16em] text-nexora-cyan">{eyebrow}</p> : null}
        <h1 className="font-display text-3xl font-semibold tracking-[-0.03em] text-nexora-text sm:text-4xl">{title}</h1>
        {description ? <p className="mt-2 font-body text-sm leading-6 text-nexora-muted sm:text-base">{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function Breadcrumbs({ items }) {
  return <div className="mb-4 flex flex-wrap items-center gap-2 font-body text-[10px] font-semibold uppercase tracking-[0.14em] text-nexora-muted">{items.map((item, index) => <span key={`${item.label}-${index}`} className="flex items-center gap-2">{item.to ? <Link to={item.to} className="transition hover:text-nexora-cyan">{item.label}</Link> : <span className={index === items.length - 1 ? 'text-nexora-cyan' : ''}>{item.label}</span>}{index < items.length - 1 ? <ChevronRight className="h-3 w-3 text-nexora-border" /> : null}</span>)}</div>
}

export function DoctorCard({ doctor, onSelect, onBook, compact = false }) {
  return (
    <Card interactive className={cn('overflow-hidden p-0', compact && 'sm:flex sm:items-center')}>
      <div className="p-5 sm:p-6"><div className="flex items-start gap-4"><Avatar name={doctor.name} src={doctor.image} size={compact ? 'md' : 'lg'} status /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><Badge tone="cyan" dot>Approved clinician</Badge><span className="font-body text-[10px] text-nexora-muted">{doctor.npi}</span></div><h3 className="mt-3 font-display text-xl font-semibold tracking-tight text-nexora-text">{doctor.name}, {doctor.credentials}</h3><p className="mt-1 font-body text-sm font-semibold text-nexora-cyan">{doctor.role}</p><p className="mt-1 font-body text-xs text-nexora-muted">{doctor.facility} · {doctor.experience} yrs clinical experience</p><div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 font-body text-xs text-nexora-muted"><span className="inline-flex items-center gap-1 text-nexora-warning"><Star className="h-3.5 w-3.5 fill-current" /> {doctor.rating == null ? 'Not rated' : doctor.rating}</span><span>({doctor.consults || 0} consultations)</span><span className="text-nexora-border">•</span><span>{doctor.languages.join(', ')}</span></div><div className="mt-3 flex items-center gap-2 font-body text-xs text-nexora-success"><Clock3 className="h-3.5 w-3.5" /> Next available: {doctor.nextSlotShort}</div></div></div></div>
      <div className="flex flex-col gap-3 border-t border-nexora-border bg-nexora-surface/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"><div><p className="font-display text-2xl font-semibold text-nexora-text">{formatCurrency(doctor.feeInr ?? doctor.price)}</p><p className="font-body text-[11px] text-nexora-muted">{doctor.slotMinutes || 30}-minute video appointment</p></div><div className="flex flex-col gap-2 sm:flex-row"><Button variant="secondary" size="sm" onClick={() => onSelect(doctor.id)}>View profile</Button><Button size="sm" icon={CalendarDays} onClick={() => onBook(doctor.id)}>Book appointment</Button></div></div>
    </Card>
  )
}

export function AppointmentCard({ appointment, doctor, onOpen, onCancel, onReschedule }) {
  const canManage = appointment.status === 'confirmed'
  return <Card interactive className="p-4 sm:p-5"><div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"><div className="flex min-w-0 items-start gap-3"><Avatar name={doctor.name} src={doctor.image} size="md" status={canManage} /><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-display text-lg font-semibold text-nexora-text">{doctor.name}</h3><Badge tone={appointment.status === 'completed' ? 'success' : appointment.status === 'cancelled' ? 'error' : 'cyan'} dot>{appointment.status}</Badge></div><p className="mt-1 font-body text-sm text-nexora-cyan">{doctor.specialty} · {appointment.reason}</p><div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-xs text-nexora-muted"><span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {formatDate(appointment.date)} · {appointment.time}</span><span>{appointment.duration}</span><span>{appointment.mode}</span></div></div></div><div className="flex flex-wrap gap-2 lg:justify-end"><Button variant="secondary" size="sm" onClick={() => onOpen(appointment.id)}>View details</Button>{canManage ? <><Button variant="ghost" size="sm" onClick={() => onReschedule(appointment.id)}>Reschedule</Button><Button variant="danger" size="sm" onClick={() => onCancel(appointment.id)}>Cancel</Button></> : null}</div></div></Card>
}

export function Stepper({ steps, active }) {
  return <div className="flex items-center gap-2 overflow-x-auto rounded-2xl border border-nexora-border bg-nexora-card p-4">{steps.map((step, index) => <div key={step} className="flex min-w-max flex-1 items-center gap-2"><div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-body text-xs font-bold', index < active ? 'bg-nexora-blue text-nexora-text' : index === active ? 'bg-nexora-cyan text-nexora-canvas shadow-photon' : 'bg-nexora-surface text-nexora-muted')}>{index < active ? <Check className="h-4 w-4" /> : index + 1}</div><span className={cn('hidden font-body text-xs font-semibold sm:block', index === active ? 'text-nexora-cyan' : index < active ? 'text-nexora-text' : 'text-nexora-muted')}>{step}</span>{index < steps.length - 1 ? <span className={cn('mx-1 h-px flex-1', index < active ? 'bg-nexora-blue' : 'bg-nexora-border')} /> : null}</div>)}</div>
}

export function ClinicalStatus({ label = 'Verified clinical node', tone = 'success' }) {
  return <Badge tone={tone} dot>{label}</Badge>
}

export function QuickLinks({ links }) {
  return <div className="grid gap-3 sm:grid-cols-2">{links.map(({ label, description, to, icon: Icon }) => <Link key={to} to={to} className="group flex items-center gap-3 rounded-xl border border-nexora-border bg-nexora-card p-4 transition hover:-translate-y-0.5 hover:border-nexora-blue/50 hover:bg-nexora-hover"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-nexora-surface text-nexora-cyan"><Icon className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block font-display text-sm font-semibold text-nexora-text">{label}</span><span className="mt-1 block font-body text-xs text-nexora-muted">{description}</span></span><ArrowRight className="h-4 w-4 text-nexora-muted transition group-hover:translate-x-1 group-hover:text-nexora-cyan" /></Link>)}</div>
}

export function TelemetryWave({ className }) {
  return <svg viewBox="0 0 220 48" className={cn('h-12 w-full text-nexora-cyan', className)} preserveAspectRatio="none" fill="none" aria-label="Telemetry waveform"><path d="M0 25h22l8-2 7 4 8-2 8-20 8 36 8-19 7 5 10-2h17l7-2 7 3 8-2 9-20 7 34 9-19 8 5 10-2h18l8-2 7 3 8-2 8-18 8 32 8-17 8 5 14-3h21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

export function MetricRow({ items, columns = '4', className }) {
  const columnClasses = columns === '2' ? 'grid-cols-2' : columns === '3' ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-4'
  return <div className={cn('grid gap-2', columnClasses, className)}>{items.map(({ label, value, detail, tone = 'cyan' }) => <div key={label} className="min-w-0 rounded-xl border border-nexora-border bg-nexora-surface p-3"><p className="break-words font-body text-[10px] uppercase tracking-[0.12em] text-nexora-muted">{label}</p><p className={cn('mt-2 font-display text-xl font-semibold', tone === 'violet' ? 'text-nexora-violet' : tone === 'blue' ? 'text-[#a6b9ff]' : tone === 'success' ? 'text-nexora-success' : tone === 'warning' ? 'text-nexora-warning' : 'text-nexora-cyan')}>{value}</p>{detail ? <p className="mt-1 break-words font-body text-[10px] text-nexora-muted">{detail}</p> : null}</div>)}</div>
}

export function Timeline({ items }) {
  return <div className="space-y-0">{items.map((item, index) => <div key={`${item.title}-${index}`} className="relative flex gap-4 pb-6 last:pb-0"><div className="relative flex w-4 justify-center"><span className={cn('z-10 mt-1.5 h-3 w-3 rounded-full border-2 border-nexora-canvas', item.tone === 'violet' ? 'bg-nexora-violet' : item.tone === 'warning' ? 'bg-nexora-warning' : 'bg-nexora-cyan')} />{index < items.length - 1 ? <span className="absolute top-4 h-full w-px bg-nexora-border" /> : null}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-sm font-semibold text-nexora-text">{item.title}</h3><span className="font-body text-[11px] text-nexora-muted">{item.time}</span></div><p className="mt-1 font-body text-xs leading-5 text-nexora-muted">{item.description}</p></div></div>)}
  </div>
}

export function RecordListItem({ record, onOpen }) {
  return <button type="button" onClick={() => onOpen(record.id)} className="group flex w-full items-start gap-3 rounded-xl border border-nexora-border bg-nexora-card p-4 text-left transition hover:border-nexora-blue/50 hover:bg-nexora-hover"><span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', record.accent === 'violet' ? 'bg-nexora-violet/15 text-nexora-violet' : record.accent === 'blue' ? 'bg-nexora-blue/15 text-[#a6b9ff]' : record.accent === 'warning' ? 'bg-nexora-warning/15 text-nexora-warning' : 'bg-nexora-cyan/15 text-nexora-cyan')}><FileText className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><span className="font-display text-sm font-semibold text-nexora-text">{record.title}</span><Badge tone={record.status === 'Optimal' ? 'violet' : record.status === 'Verified' ? 'cyan' : 'success'}>{record.status}</Badge></span><span className="mt-1 block font-body text-xs text-nexora-muted">{record.type} · {record.date} · {record.source}</span><span className="mt-2 block font-body text-xs text-nexora-cyan">{record.summary}</span></span><ChevronRight className="mt-1 h-4 w-4 shrink-0 text-nexora-muted transition group-hover:translate-x-1 group-hover:text-nexora-cyan" /></button>
}
