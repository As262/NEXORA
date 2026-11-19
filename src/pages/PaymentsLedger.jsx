import { useEffect, useState } from 'react'
import { Alert, Button, Card } from '../components/ui'
import { PageHeader } from '../components/common/PortalPrimitives'
import { getJson, postJson } from '../services/api'
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format((value || 0) / 100)
export function PaymentsLedger({ admin = false }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = async () => { const result = await getJson(admin ? '/admin/payments' : '/doctor/earnings'); setData(result) }
  useEffect(() => { let active = true; getJson(admin ? '/admin/payments' : '/doctor/earnings').then(result => { if (active) setData(result) }).catch(e => { if (active) setError(e.message) }); return () => { active = false } }, [admin])
  const run = async (id, action) => { setBusy(true); setError(''); try { await postJson(`/admin/payments/${id}/${action}`, {}); await load() } catch (e) { setError(e.message) } finally { setBusy(false) } }
  return <div className="space-y-6"><PageHeader title={admin ? 'Test payments & refunds' : 'Test payment ledger'} description="Razorpay test transactions only. These amounts are not real earnings or bank settlements." actions={<Button variant="secondary" loading={busy} onClick={async () => { setBusy(true); try { await load(); setError('') } catch (e) { setError(e.message) } finally { setBusy(false) } }}>Refresh payments</Button>} />{error && <Alert tone="error">{error}</Alert>}{data && !admin && <div className="grid gap-4 sm:grid-cols-3">{[['Captured and confirmed', data.captured], ['Refunded', data.refunded], ['Refund review or processing', data.pendingRefund]].map(([label, value]) => <Card key={label}><h2 className="text-sm text-nexora-muted">{label}</h2><p className="mt-3 text-2xl text-nexora-cyan">{money(value)}</p></Card>)}</div>}{!data && !error && <Card>Loading payment records…</Card>}{data?.payments.length === 0 && <Card>No test payment transactions yet.</Card>}{data?.payments.map(p => <Card key={p.id}><h2 className="text-base text-nexora-text">{p.id}</h2><p className="mt-2 text-nexora-cyan">{money(p.amount)} · {p.status.replaceAll('_', ' ')}</p><p className="mt-2 text-sm text-nexora-muted">{p.date} · {p.time} IST · Appointment {p.appointmentId}</p>{p.refundId && <p className="mt-2 text-sm text-nexora-muted">Refund reference: {p.refundId}</p>}{admin && <div className="mt-4 flex flex-wrap gap-3"><Button variant="secondary" loading={busy} onClick={() => run(p.id, 'reconcile')}>Reconcile payment</Button>{p.status === 'refund_required' && <Button loading={busy} onClick={() => run(p.id, 'refund')}>Issue full test refund</Button>}</div>}</Card>)}</div>
}
