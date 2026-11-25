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
const restartStatuses = new Set(['order_failed', 'expired', 'refunded', 'refund_required', 'refund_failed', 'refund_processing'])
const testKey = value => /^rzp_test_[a-z0-9_]+$/i.test(value || '')
export function PaymentCheckout() {
  const { booking, selectedDoctor, currentUser, createBooking, refresh } = useNexora()
  const navigate = useNavigate()
  const [config, setConfig] = useState(null)
  const [payment, setPayment] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [restoring, setRestoring] = useState(true)
  const [keyId, setKeyId] = useState('')
  const [now, setNow] = useState(Date.now)
  const requestId = useRef(crypto.randomUUID())
  const storageKey = `nexora-payment-${currentUser.id}`
  const active = useRef(true)
  const checkout = useRef(null)
  const recoveryButton = useRef(null)
  const clearSaved = () => {
    sessionStorage.removeItem(storageKey)
    sessionStorage.removeItem(`${storageKey}-request`)
    sessionStorage.removeItem(`${storageKey}-key`)
  }
  const apply = async result => {
    if (!active.current) return
    if (result.payment) setPayment(result.payment)
    if (result.appointment?.id && result.payment?.status === 'confirmed') {
      clearSaved()
      await refresh()
      if (active.current) navigate(`/patient/booking-confirmation/${result.appointment.id}`)
    }
  }
  useEffect(() => {
    active.current = true
    let cancelled = false
    getJson('/config').then(result => { if (!cancelled) setConfig(result) }).catch(e => { if (!cancelled) setError(e.message) })
    requestId.current = sessionStorage.getItem(`${storageKey}-request`) || crypto.randomUUID()
    const previous = sessionStorage.getItem(storageKey)
    const savedKey = sessionStorage.getItem(`${storageKey}-key`)
    if (previous) {
      getJson(`/payments/${encodeURIComponent(previous)}`).then(result => {
        if (cancelled) return
        setPayment(result.payment)
        setKeyId(testKey(savedKey) ? savedKey : '')
      }).catch(e => {
        if (cancelled) return
        if (e.status === 404) {
          sessionStorage.removeItem(storageKey)
          sessionStorage.removeItem(`${storageKey}-request`)
          sessionStorage.removeItem(`${storageKey}-key`)
          requestId.current = crypto.randomUUID()
        } else setError(e.message)
      }).finally(() => { if (!cancelled) setRestoring(false) })
    } else setRestoring(false)
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      cancelled = true
      active.current = false
      clearInterval(timer)
      checkout.current?.stop()
    }
  }, [storageKey])
  const reconcile = async current => {
    const result = await postJson(`/payments/${current.id}/reconcile`, {})
    await apply(result)
    return result.payment
  }
  const recover = async () => {
    setChecking(true); setError(''); setNotice('')
    try { await reconcile(payment) } catch (e) { setError(e.message) } finally { if (active.current) setChecking(false) }
  }
  const openCheckout = async (current, key) => {
    if (!active.current || checkout.current) return
    if (current.status !== 'awaiting_payment' || Date.parse(current.holdExpiresAt) <= Date.now()) {
      setNotice('This payment hold has ended. Check payment status before starting another booking.')
      return
    }
    if (!current.orderId || !testKey(key)) throw new Error('Test checkout could not be restored. Check payment status before trying again.')
    await new Promise((resolve, reject) => {
      let verifying = false
      let settled = false
      let timer
      const control = recoveryButton.current
      const finish = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (control?.matches(':popover-open')) control.hidePopover()
        checkout.current = null
        resolve()
      }
      const instance = new window.Razorpay({
        key, order_id: current.orderId, amount: current.amount, currency: current.currency,
        name: 'NEXORA', description: 'Test consultation payment',
        handler: async response => {
          if (settled || verifying) return
          verifying = true
          if (control?.matches(':popover-open')) control.hidePopover()
          try { await apply(await postJson(`/payments/${current.id}/verify`, response)) } catch (err) {
            if (active.current) {
              setError(err.message)
              setNotice('Do not pay again. Use Check payment status to recover a completed payment.')
            }
          } finally { finish() }
        },
        modal: { escape: true, ondismiss: () => {
          if (settled || verifying) return
          if (active.current) setNotice('Checkout closed. Check payment status or resume the same order while the hold is active.')
          finish()
        } },
      })
      checkout.current = { stop: () => { finish(); instance.close() } }
      instance.on('payment.failed', () => {
        if (!settled && !verifying && active.current) setNotice('Payment did not complete. Retry in Razorpay or close checkout to check the order status.')
      })
      timer = setTimeout(() => { if (!settled && !verifying) control?.showPopover?.() }, 20000)
      try { instance.open() } catch (err) { reject(err); finish() }
    })
  }
  const pay = async e => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      if (config.paymentMode === 'demo') { const a = await createBooking(); navigate(`/patient/booking-confirmation/${a.id}`); return }
      await loadRazorpay()
      if (!active.current) return
      if (payment && keyId) {
        await openCheckout(await reconcile(payment), keyId)
        return
      }
      sessionStorage.setItem(`${storageKey}-request`, requestId.current)
      const result = await postJson('/payments/orders', { ...booking, requestId: requestId.current })
      sessionStorage.setItem(storageKey, result.payment.id)
      if (testKey(result.keyId)) {
        sessionStorage.setItem(`${storageKey}-key`, result.keyId)
      }
      if (!active.current) return
      setPayment(result.payment)
      setKeyId(testKey(result.keyId) ? result.keyId : '')
      if (result.payment.status === 'confirmed') { await apply(result); return }
      await openCheckout(result.payment, result.keyId)
    } catch (e) { setError(e.message) } finally { if (active.current) setBusy(false) }
  }
  const remaining = Math.max(0, Math.ceil((Date.parse(payment?.holdExpiresAt || 0) - now) / 1000))
  const reset = () => { clearSaved(); setPayment(null); setKeyId(''); requestId.current = crypto.randomUUID(); navigate('/patient/discover') }
  const hasDraft = Boolean(booking.date && booking.time)
  const holdActive = payment?.status === 'awaiting_payment' && remaining > 0
  const canPay = !restoring && config?.paymentReady && (!payment ? hasDraft : holdActive && (keyId || hasDraft))
  return <div className="space-y-6">
    <PageHeader title="Review your appointment" description={config?.paymentMode === 'demo' ? 'Demonstration checkout. No money is charged.' : 'Razorpay test checkout. Use test payment details only.'} />
    {error && <Alert tone="error">{error}</Alert>}
    {notice && <Alert>{notice}</Alert>}
    <div ref={recoveryButton} popover="manual" className="fixed inset-auto top-4 left-4 m-0 rounded-lg bg-nexora-card p-2 shadow-lg">
      <Button variant="secondary" onClick={() => { checkout.current?.stop(); void recover() }}>
        Close checkout and check payment
      </Button>
    </div>
    {!config || restoring ? <Card>Loading payment configuration…</Card> : <Card>
      {hasDraft ? <>
        <h2 className="text-xl text-nexora-text">{selectedDoctor.name}</h2>
        {config.paymentMode !== 'demo' && <p className="mt-3 text-nexora-text">Consultation fee: {amountLabel({ amount: (selectedDoctor.feeInr ?? selectedDoctor.price) * 100, currency: 'INR' })}. The final server-validated amount appears in checkout.</p>}
        <p className="mt-3 text-nexora-cyan">{booking.date} · {booking.time} IST</p>
        <p className="my-4 text-nexora-muted">{booking.reason}</p>
      </> : !payment && <p>Select a slot first. <Link to="/patient/discover" className="text-nexora-cyan">Find a doctor</Link></p>}
      <Alert>{config.paymentMode === 'demo'
        ? 'Demo payment only. No card details or payment are required.'
        : 'Test payments only. The server determines the INR fee and confirms your appointment after verifying captured payment. A slot is temporarily held during checkout.'}</Alert>
      {config.paymentMode !== 'demo' && !config.paymentReady && <p className="mt-4 text-nexora-warning">Test payments are not configured. Ask the administrator to set the Razorpay test keys.</p>}
      {payment && <div className="my-5 space-y-3" aria-live="polite">
        <p>Payment reference: {payment.id}</p>
        {payment.date && <p>Held appointment: {payment.date} · {payment.time} IST</p>}
        <p>Amount: {amountLabel(payment)}</p>
        <p>Status: {payment.status.replaceAll('_', ' ')}</p>
        {holdActive && <p>Slot hold: {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} remaining</p>}
        <Button variant="secondary" loading={busy || checking} onClick={recover}>Check payment status</Button>
        {restartStatuses.has(payment.status) && <Button variant="secondary" className="ml-3" onClick={reset}>Choose another appointment</Button>}
        {payment.status.startsWith('refund_') && <p>Payment was received without a confirmable booking or the visit was cancelled. The administrator must review the refund status.</p>}
        {payment.status === 'awaiting_payment' && !holdActive && <p className="text-nexora-warning">Hold expired. Check payment status before choosing another appointment.</p>}
      </div>}
      {canPay && <form className="mt-5 space-y-4" onSubmit={pay}>
        <label className="flex gap-3 text-sm text-nexora-muted"><input type="checkbox" required />I consent to this consultation and storing the intake information.</label>
        <Button type="submit" loading={busy || checking}>{config.paymentMode === 'demo' ? 'Confirm booking' : payment ? 'Resume checkout' : 'Pay with Razorpay'}</Button>
      </form>}
    </Card>}
  </div>
}
