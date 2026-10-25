import { Activity, AlertTriangle, CalendarDays, ClipboardList, FileText, HeartPulse, MessageSquare, SlidersHorizontal, Video, Wifi } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Avatar, Badge, Button, Card, SectionHeading, StatCard } from '../../components/ui'
import { MetricRow, PageHeader, TelemetryWave } from '../../components/common/PortalPrimitives'
import { useNexora } from '../../context/NexoraContext'
import { useMediaPermissions } from '../../hooks/useMediaPermissions'

export function DoctorDashboardFixedPage() {
  const navigate = useNavigate()
  const { patient, doctorQueue, setDemoMessage } = useNexora()
  const livePatient = doctorQueue.find((item) => item.id === 'queue-3') ?? doctorQueue[0]

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Doctor workspace / clinical operations"
        title="Welcome back, Dr. Rostova"
        description="Chief of Preventive Cardiology & Arrhythmia Triage"
        actions={(
          <>
            <Button variant="secondary" icon={SlidersHorizontal} onClick={() => navigate('/doctor/availability')}>Manage slots</Button>
            <Button variant="danger" icon={AlertTriangle} onClick={() => navigate('/doctor/appointments')}>Emergency triage ingest</Button>
            <Button icon={Video} onClick={() => navigate('/doctor/consultation/queue-3')}>Enter next consult room</Button>
          </>
        )}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Today's consults" value="8" detail="3 waiting · 4 upcoming · 3 done" icon={CalendarDays} tone="cyan" />
        <StatCard label="Live queue priority" value={livePatient.patient} detail="Arrived 4m ago · telemetry synced" icon={Wifi} tone="success" />
        <StatCard label="Clinical directives" value="5" detail="2 EPCS · 1 lab sign-off · 2 Holter alerts" icon={ClipboardList} tone="blue" />
        <StatCard label="Clinical output (MTD)" value="42.5h" detail="98.4% on-time start · trust 4.98" icon={Activity} tone="violet" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_320px]">
        <div className="space-y-6">
          <Card className="relative overflow-hidden">
            <div className="absolute -right-20 -top-20 h-48 w-48 rounded-full bg-nexora-cyan/10 blur-3xl" />
            <div className="relative flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2 font-body text-xs font-bold uppercase tracking-[0.14em] text-nexora-cyan"><span className="h-2 w-2 animate-pulse rounded-full bg-nexora-cyan" /> Immediate actionable session · starts in 15 min</span>
                <Badge tone="success" dot>Virtual waiting room · pre-flight nominal</Badge>
              </div>
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="flex items-start gap-4">
                  <Avatar name={patient.name} size="lg" status />
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-2xl font-semibold text-nexora-text">{patient.name}</h2><Badge tone="default">33y · {patient.id}</Badge></div>
                    <p className="mt-2 font-body text-sm text-nexora-muted">Tele-cardiology follow-up · paroxysmal palpitations & post-COVID sinus tachycardia</p>
                    <p className="mt-3 font-body text-xs text-nexora-cyan">10:30 AM – 11:00 AM EDT · Ref: Dr. K. Lawson (Primary Care)</p>
                  </div>
                </div>
                <div className="rounded-xl bg-nexora-surface p-4"><p className="font-body text-[10px] uppercase tracking-[0.12em] text-nexora-muted">Intake artifacts</p><p className="mt-2 font-body text-xs font-semibold text-nexora-text">continuous_ecg_48h_oct24.pdf</p><p className="mt-1 font-body text-[11px] text-nexora-error">PST / PAC episodes flagged at 02:15 AM</p></div>
              </div>
              <MetricRow items={[{ label: 'Resting HR', value: '72', detail: 'Sinus rhythm verified' }, { label: 'Blood pressure', value: '118/76', detail: 'Normotensive', tone: 'success' }, { label: 'SpO₂ saturation', value: '98%', detail: 'Room air', tone: 'blue' }, { label: 'Live rhythm', value: 'Lead-II', detail: 'QTC 412ms' }]} />
              <div className="flex flex-wrap gap-2"><Button variant="secondary" icon={FileText} onClick={() => navigate('/doctor/patients')}>Open EHR records</Button><Button variant="secondary" icon={MessageSquare} onClick={() => navigate('/doctor/messages')}>Pre-call chat</Button><Button icon={Video} onClick={() => navigate('/doctor/consultation/queue-3')}>Launch video consultation</Button></div>
            </div>
          </Card>

          <Card>
            <div className="flex flex-wrap items-end justify-between gap-3"><SectionHeading title="Daily clinical roster & consult queue" description="Operational view of today's synthetic encounters." /><Button variant="ghost" size="sm" onClick={() => navigate('/doctor/appointments')}>Open queue</Button></div>
            <div className="mt-5 space-y-2">
              {doctorQueue.slice(0, 4).map((item) => <button type="button" key={item.id} onClick={() => item.id === 'queue-3' ? navigate(`/doctor/consultation/${item.id}`) : setDemoMessage(`${item.patient} chart opened`)} className="flex w-full flex-col gap-2 rounded-xl border border-nexora-border bg-nexora-surface p-3 text-left transition hover:border-nexora-blue/50 sm:flex-row sm:items-center"><span className="w-20 font-body text-xs font-semibold text-nexora-cyan">{item.time}</span><span className="min-w-0 flex-1"><span className="block font-display text-sm font-semibold text-nexora-text">{item.patient}</span><span className="mt-1 block truncate font-body text-xs text-nexora-muted">{item.complaint}</span></span><Badge tone={item.id === 'queue-3' ? 'cyan' : item.status.startsWith('Completed') ? 'success' : 'default'} dot>{item.status}</Badge></button>)}
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <div className="flex items-center justify-between"><SectionHeading title="Remote biometric stream" /><Badge tone="cyan" dot>IoT hub v4</Badge></div>
            <div className="mt-5 rounded-xl bg-nexora-surface p-3"><div className="flex flex-wrap items-center justify-between gap-2 font-body text-[10px] text-nexora-muted"><span>PATCH #NX-8902 · ALEX MERCER</span><span className="text-nexora-success">99.8% signal purity</span></div><TelemetryWave className="mt-4" /><MetricRow columns="2" className="mt-3" items={[{ label: 'Mean HR', value: '71', detail: 'BPM' }, { label: 'HRV', value: '48', detail: 'ms', tone: 'violet' }, { label: 'ST deviation', value: '0.02', detail: 'mV', tone: 'success' }, { label: 'Lead', value: 'II', detail: 'Active' }]} /></div>
          </Card>
          <Card><div className="flex items-center justify-between"><SectionHeading title="Roster & availability" /><Badge tone="success" dot>On-call shift</Badge></div><div className="mt-5 rounded-xl bg-nexora-surface p-4"><p className="font-body text-xs text-nexora-muted">Active block</p><p className="mt-2 font-display text-base font-semibold text-nexora-text">08:30 AM – 04:30 PM EDT</p><div className="mt-3 h-2 rounded-full bg-nexora-card"><div className="h-2 w-[68%] rounded-full bg-nexora-cyan" /></div><div className="mt-2 flex justify-between font-body text-[10px] text-nexora-muted"><span>Shift 68% elapsed</span><span>2.5h remaining</span></div></div><Button variant="secondary" className="mt-4 w-full" onClick={() => navigate('/doctor/availability')}>Open availability calendar</Button></Card>
          <Card><SectionHeading title="Credentialed clinician node" /><div className="mt-5 grid grid-cols-2 gap-2">{[['DEA registration', 'XR-9041285'], ['National provider ID', '1948201948'], ['State license', 'MA #681924'], ['EPCS status', 'Token paired']].map(([label, value]) => <div key={label} className="rounded-xl bg-nexora-surface p-3"><p className="font-body text-[10px] text-nexora-muted">{label}</p><p className="mt-2 font-body text-xs font-semibold text-nexora-text">{value}</p></div>)}</div><p className="mt-4 flex items-center gap-2 font-body text-[10px] text-nexora-success"><HeartPulse className="h-3.5 w-3.5" /> HIPAA · DEA EPCS · SOC 2 Type II audited</p></Card>
        </div>
      </div>
    </div>
  )
}

export function DoctorConsultationFixedPage() {
  const navigate = useNavigate()
  const { queueId } = useParams()
  const { doctorQueue } = useNexora()
  const patient = doctorQueue.find((item) => item.id === queueId) ?? doctorQueue[2]
  const { status, error, stream, request } = useMediaPermissions({ autoRequest: true })
  const videoRef = useRef(null)
  const [muted, setMuted] = useState(false)
  const [cameraOff, setCameraOff] = useState(false)

  useEffect(() => { if (videoRef.current && stream) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => {}) } }, [stream])

  const toggleTrack = (kind) => {
    if (status !== 'granted') { request(); return }
    if (kind === 'audio') setMuted((current) => { const next = !current; stream?.getAudioTracks().forEach((track) => { track.enabled = !next }); return next })
    if (kind === 'video') setCameraOff((current) => { const next = !current; stream?.getVideoTracks().forEach((track) => { track.enabled = !next }); return next })
  }

  return <div className="space-y-7"><PageHeader eyebrow="Doctor workspace / live consultation" title={`Consultation · ${patient.patient}`} description="Secure clinician room with explicit browser camera and microphone permission handling." actions={<Button variant="danger" onClick={() => navigate('/doctor/prescriptions/new')}>End consultation</Button>} /><div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]"><Card className="overflow-hidden p-0"><div className="relative flex min-h-[420px] items-center justify-center bg-gradient-to-br from-[#0d1a2c] via-nexora-card to-[#18122d]"><div className="relative flex flex-col items-center text-center"><Avatar name={patient.patient} size="xl" status /><h2 className="mt-5 font-display text-2xl font-semibold text-nexora-text">{patient.patient}</h2><p className="mt-1 font-body text-sm text-nexora-cyan">{patient.complaint}</p><Badge tone={status === 'granted' ? 'success' : 'warning'} dot className="mt-4">{status === 'granted' ? 'Telemetry synced · devices ready' : 'Allow camera & microphone to join'}</Badge>{error ? <p className="mt-4 max-w-md font-body text-xs leading-5 text-nexora-warning">{error}</p> : null}{status !== 'granted' ? <Button className="mt-5" onClick={request}>Allow camera & microphone</Button> : null}</div><div className="absolute bottom-4 right-4 w-44 overflow-hidden rounded-xl border border-nexora-cyan/30 bg-nexora-card shadow-photon"><div className="aspect-video bg-nexora-surface">{stream && !cameraOff ? <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-cover" aria-label="Doctor camera preview" /> : <div className="flex h-full items-center justify-center"><Avatar name="Dr. Elena Rostova" size="sm" status={status === 'granted'} /></div>}</div><p className="px-2 py-1 font-body text-[10px] text-nexora-muted">Clinician preview · {muted ? 'muted' : 'audio on'}</p></div></div><div className="flex flex-wrap justify-center gap-2 border-t border-nexora-border bg-nexora-surface/70 p-4"><Button variant={muted ? 'danger' : 'secondary'} size="sm" onClick={() => toggleTrack('audio')}>{muted ? 'Unmute' : 'Mute'}</Button><Button variant={cameraOff ? 'danger' : 'secondary'} size="sm" onClick={() => toggleTrack('video')}>{cameraOff ? 'Turn camera on' : 'Turn camera off'}</Button><Button variant="secondary" size="sm" onClick={() => navigate('/doctor/patients')}>Open patient records</Button></div></Card><Card className="h-fit"><SectionHeading title="Patient telemetry" /><div className="mt-5"><MetricRow columns="2" items={[{ label: 'Resting HR', value: '72', detail: 'BPM' }, { label: 'Blood pressure', value: '118/76', detail: 'mmHg', tone: 'success' }, { label: 'SpO₂', value: '98%', detail: 'Room air', tone: 'blue' }, { label: 'QTC', value: '412ms', detail: 'Normal' }]} /></div></Card></div></div>
}
