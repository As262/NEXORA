import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Alert, Button, Card } from '../components/ui'
import { PageHeader } from '../components/common/PortalPrimitives'
import { useNexora } from '../context/NexoraContext'
import { getJson, postJson } from '../services/api'

let sdkPromise
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve()
  if (sdkPromise) return sdkPromise
  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => { clearTimeout(timer); script.remove(); sdkPromise = undefined; reject(new Error('Payment checkout could not load. Check your connection and try again.')) }
    const timer = setTimeout(fail, 15000)
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => { if (!window.Razorpay) { fail(); return }; clearTimeout(timer); resolve() }
    script.onerror = fail
    document.head.appendChild(script)
  })
  return sdkPromise
}
const amountLabel = payment => new Intl.NumberFormat('en-IN', { style: 'currency', currency: payment.currency || 'INR' }).format(payment.amount / 100)
const pendingStatuses = new Set(['awaiting_payment', 'reconciliation_required'])
export function PaymentCheckout() {
  const { booking, selectedDoctor, currentUser, createBooking, refresh } = useNexora()
  const navigate = useNavigate()
  const [config, setConfig] = useState(null)
  const [payment, setPayment] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const requestId = useRef(crypto.randomUUID())
  const storageKey = `nexora-payment-${currentUser.id}`
  const active = useRef(true)
  const checkout = useRef(null)
  const apply = async result => {
    if (!active.current) return
    if (result.payment) setPayment(result.payment)
    if (result.appointment?.id && result.payment?.status === 'confirmed') {
      sessionStorage.removeItem(storageKey); sessionStorage.removeItem(`${storageKey}-request`)
      await refresh()
      if (active.current) navigate(`/patient/booking-confirmation/${result.appointment.id}`)
    }
  }
  useEffect(() => {
    active.current = true
    getJson('/config').then(setConfig).catch(e => setError(e.message))
    requestId.current = sessionStorage.getItem(`${storageKey}-request`) || crypto.randomUUID()
    const previous = sessionStorage.getItem(storageKey)
    if (previous) getJson(`/payments/${encodeURIComponent(previous)}`).then(result => { if (active.current) setPayment(result.payment) }).catch(e => { if (e.status === 404) sessionStorage.removeItem(storageKey); else if (active.current) setError(e.message) })
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => { active.current = false; clearInterval(timer); checkout.current?.close() }
  }, [storageKey])
  const recover = async () => {
    setBusy(true); setError(''); setNotice('')
    try { const result = await postJson(`/payments/${payment.id}/reconcile`, {}); await apply(result); if (!result.appointment) setNotice(`Payment status: ${result.payment.status.replaceAll('_', ' ')}. Booking is confirmed only after the server verifies captured payment.`) } catch (e) { setError(e.message) } finally { if (active.current) setBusy(false) }
  }
  const pay = async e => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      if (config.paymentMode === 'demo') { const a = await createBooking(); navigate(`/patient/booking-confirmation/${a.id}`); return }
      await loadRazorpay()
      sessionStorage.setItem(`${storageKey}-request`, requestId.current)
      const result = await postJson('/payments/orders', { ...booking, requestId: requestId.current })
      setPayment(result.payment); sessionStorage.setItem(storageKey, result.payment.id)
      if (result.payment.status === 'confirmed') { await apply(result); return }
      if (!pendingStatuses.has(result.payment.status) || Date.parse(result.payment.holdExpiresAt) <= Date.now()) throw new Error('This payment hold has ended. Check payment status before starting another booking.')
      await new Promise(resolve => {
        let verifying = false
        const instance = new window.Razorpay({ key: result.keyId, order_id: result.payment.orderId, amount: result.payment.amount, currency: result.payment.currency, name: 'NEXORA', description: 'Test consultation payment', prefill: { name: currentUser.name, email: currentUser.email },
          handler: async response => {
            verifying = true
            try { await apply(await postJson(`/payments/${result.payment.id}/verify`, response)) } catch (err) { if (active.current) { setError(err.message); setNotice('Do not pay again. Use Check payment status to recover a completed payment.') } } finally { resolve() }
          },
          modal: { ondismiss: () => { if (!verifying) { if (active.current) setNotice('Checkout closed. Check payment status if you completed payment; otherwise the slot hold will expire.'); resolve() } } },
        })
        checkout.current = instance
        instance.on('payment.failed', event => { if (active.current) setError(event.error?.description || 'Payment failed. Retry checkout or check payment status.'); resolve() })
        instance.open()
      })
    } catch (e) { setError(e.message) } finally { if (active.current) setBusy(false) }
  }
  const remaining = Math.max(0, Math.ceil((Date.parse(payment?.holdExpiresAt || 0) - now) / 1000))
  const reset = () => { sessionStorage.removeItem(storageKey); sessionStorage.removeItem(`${storageKey}-request`); setPayment(null); requestId.current = crypto.randomUUID(); navigate('/patient/discover') }
  return <div className="space-y-6"><PageHeader title="Review your appointment" description={config?.paymentMode === 'demo' ? 'Demonstration checkout. No money is charged.' : 'Razorpay test checkout. Use test payment details only.'} />{error && <Alert tone="error">{error}</Alert>}{notice && <Alert>{notice}</Alert>}{!config ? <Card>Loading payment configuration…</Card> : <Card>{booking.date && booking.time ? <><h2 className="text-xl text-nexora-text">{selectedDoctor.name}</h2>{config.paymentMode !== 'demo' && <p className="mt-3 text-nexora-text">Test consultation fee: {amountLabel({ amount: (selectedDoctor.feeInr ?? selectedDoctor.price) * 100, currency: 'INR' })}. The final server-validated amount appears in checkout.</p>}<p className="mt-3 text-nexora-cyan">{booking.date} · {booking.time} IST</p><p className="my-4 text-nexora-muted">{booking.reason}</p></> : !payment && <p>Select a slot first. <Link to="/patient/discover" className="text-nexora-cyan">Find a doctor</Link></p>}{config.paymentMode === 'demo' ? <Alert>Demo payment only. No card details or payment are required.</Alert> : <Alert>Test payments only. The server determines the INR fee and confirms your appointment after verifying captured payment. A slot is temporarily held during checkout.</Alert>}{config.paymentMode !== 'demo' && !config.paymentReady && <p className="mt-4 text-nexora-warning">Test payments are not configured. Ask the administrator to set the Razorpay test keys.</p>}{payment && <div className="my-5 space-y-3" aria-live="polite"><p>Payment reference: {payment.id}</p>{payment.date && <p>Held appointment: {payment.date} · {payment.time} IST</p>}<p>Amount: {amountLabel(payment)}</p><p>Status: {payment.status.replaceAll('_', ' ')}</p>{pendingStatuses.has(payment.status) && <p>Slot hold: {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} remaining</p>}<Button variant="secondary" loading={busy} onClick={recover}>Check payment status</Button>{['order_failed', 'expired', 'refunded', 'refund_required', 'refund_failed', 'refund_processing'].includes(payment.status) && <Button variant="secondary" className="ml-3" onClick={reset}>Choose another appointment</Button>}{payment.status.startsWith('refund_') && <p>Payment was received without a confirmable booking or the visit was cancelled. The administrator must review the refund status.</p>}</div>}{booking.date && booking.time && (!payment || pendingStatuses.has(payment.status) && remaining > 0) && <form className="mt-5 space-y-4" onSubmit={pay}><label className="flex gap-3 text-sm text-nexora-muted"><input type="checkbox" required />I consent to this consultation and storing the intake information.</label><Button type="submit" loading={busy} disabled={config.paymentMode !== 'demo' && !config.paymentReady}>{config.paymentMode === 'demo' ? 'Confirm booking' : payment ? 'Retry test checkout' : 'Pay with Razorpay test'}</Button></form>}{payment && pendingStatuses.has(payment.status) && remaining === 0 && <p className="mt-3 text-nexora-warning">Hold expired. Check payment status to reconcile any payment before choosing another appointment.</p>}</Card>}</div>
}
