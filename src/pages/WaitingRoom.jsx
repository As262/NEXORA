import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useNexora } from '../context/NexoraContext'
import { Card } from '../components/ui'
export function ConnectedWaitingRoom() {
  const { appointmentId } = useParams()
  const { appointments } = useNexora()
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 15000); return () => clearInterval(timer) }, [])
  const a = appointments.find(a => a.id === appointmentId && a.active) || (!appointmentId && appointments.find(a => a.active))
  const canJoin = a && String(a.mode).toLowerCase().includes('video') && now >= Date.parse(a.startAt) - 900000 && now <= Date.parse(a.endAt) + 1800000
  return <Card><h1 className="text-2xl text-nexora-text">Consultation waiting room</h1>{a ? <><p className="my-5 text-nexora-muted">{a.date} · {a.time} IST. Join from a private space. Your browser will ask for camera and microphone permission.</p>{canJoin ? <Link className="text-nexora-cyan" to={`/patient/consultation/${a.id}`}>Join consultation</Link> : <p className="text-nexora-muted">Video is available only for video appointments, from 15 minutes before the start until 30 minutes after the end.</p>}</> : <p className="mt-4 text-nexora-muted">No active appointment found. <Link className="text-nexora-cyan" to="/patient/discover">Find a doctor</Link></p>}</Card>
}
