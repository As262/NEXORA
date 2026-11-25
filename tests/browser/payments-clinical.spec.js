import { test, expect } from '@playwright/test'
async function login(page, role = 'patient') {
  await page.goto('/auth/sign-in')
  await page.getByLabel('Email or NEXORA ID').fill(role === 'patient' ? 'NX-PAT-892401' : role === 'admin' ? 'NX-ADM-0001' : 'NX-DOC-890214')
  await page.getByLabel('Password', { exact: true }).fill(role === 'patient' ? 'NexoraPatient2026!' : role === 'admin' ? 'NexoraAdmin2026!' : 'NexoraDoctor2026!')
  await page.getByRole('button', { name: 'Sign in securely' }).click()
  await expect(page).toHaveURL(new RegExp(`/${role}/dashboard$`))
}
async function booking(page) {
  await login(page)
  await page.goto('/patient/booking/dr-elena-rostova')
  await page.getByLabel('Reason for visit').fill('Mock payment UI regression')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await page.getByRole('checkbox').check()
}
test('mock Razorpay success with verification failure recovers through reconciliation', async ({ page }) => {
  let payload, verifyCalls = 0
  const payment = { id: 'mock-payment-recovery', status: 'awaiting_payment', amount: 12000, currency: 'INR', orderId: 'order_mock', holdExpiresAt: new Date(Date.now() + 600000).toISOString() }
  await page.route('**/api/v1/config', route => route.fulfill({ json: { googleClientId: '', paymentMode: 'razorpay_test', paymentReady: true } }))
  await page.route('https://checkout.razorpay.com/v1/checkout.js', route => route.fulfill({ contentType: 'application/javascript', body: `window.Razorpay=class { constructor(options){this.options=options} on(){} close(){} open(){this.options.handler({razorpay_order_id:'order_mock',razorpay_payment_id:'pay_mock',razorpay_signature:'mock-signature'})} }` }))
  await page.route('**/api/v1/payments/orders', async route => { payload = route.request().postDataJSON(); await route.fulfill({ json: { payment, keyId: 'rzp_test_mock' } }) })
  await page.route('**/api/v1/payments/mock-payment-recovery/verify', route => { verifyCalls++; return route.fulfill({ status: 503, json: { error: 'Temporary verification interruption' } }) })
  await page.route('**/api/v1/payments/mock-payment-recovery/reconcile', async route => {
    const response = await page.request.post('/api/v1/appointments', { headers: { 'X-Nexora-Request': '1' }, data: payload })
    expect(response.ok()).toBe(true)
    const { appointment } = await response.json()
    await route.fulfill({ json: { payment: { ...payment, status: 'confirmed' }, appointment } })
  })
  await booking(page)
  await page.getByRole('button', { name: 'Pay with Razorpay' }).click()
  await expect(page.getByText('Do not pay again.', { exact: false })).toBeVisible()
  await expect(page.getByText('Booking confirmed', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Check payment status' }).click()
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible()
  expect(verifyCalls).toBe(1)
  expect(payload.requestId).toMatch(/^[0-9a-f-]{36}$/)
  await page.getByRole('link', { name: 'View appointment', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel appointment' }).click()
})
test('mock Razorpay SDK load failure allows retry and closed checkout does not confirm', async ({ page }) => {
  let sdkLoads = 0, orders = 0
  await page.route('**/api/v1/config', route => route.fulfill({ json: { googleClientId: '', paymentMode: 'razorpay_test', paymentReady: true } }))
  await page.route('https://checkout.razorpay.com/v1/checkout.js', route => { sdkLoads++; return sdkLoads === 1 ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: `window.Razorpay=class { constructor(options){this.options=options} on(){} close(){} open(){this.options.modal.ondismiss()} }` }) })
  await page.route('**/api/v1/payments/orders', route => { orders++; return route.fulfill({ json: { payment: { id: 'mock-dismiss', status: 'awaiting_payment', amount: 12000, currency: 'INR', orderId: 'order_mock', holdExpiresAt: new Date(Date.now() + 600000).toISOString() }, keyId: 'rzp_test_mock' } }) })
  await booking(page)
  await page.getByRole('button', { name: 'Pay with Razorpay' }).click()
  await expect(page.getByText('Payment checkout could not load.', { exact: false })).toBeVisible()
  expect(orders).toBe(0)
  await page.getByRole('button', { name: 'Pay with Razorpay' }).click()
  await expect(page.getByText('Checkout closed.', { exact: false })).toBeVisible()
  await expect(page.getByText('Slot hold:', { exact: false })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toHaveCount(0)
  expect(orders).toBe(1)
})
test('stalled Razorpay checkout can be closed and the same held order resumed after reload', async ({ page }) => {
  let orders = 0, reconciles = 0
  const payment = { id: 'mock-stall', status: 'awaiting_payment', amount: 12000, currency: 'INR', orderId: 'order_stall', holdExpiresAt: new Date(Date.now() + 600000).toISOString() }
  await page.clock.install()
  await page.route('**/api/v1/config', route => route.fulfill({ json: { paymentMode: 'razorpay_test', paymentReady: true } }))
  await page.route('https://checkout.razorpay.com/v1/checkout.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.Razorpay = class {
      constructor(options) { this.options = options }
      on() {}
      open() {
        this.panel = document.createElement('div'); this.panel.textContent = 'Mock loading ' + this.options.order_id;
        Object.assign(this.panel.style, {position:'fixed', inset:'0', zIndex:'2147483647', background:'white'});
        document.body.append(this.panel);
      }
      close() { this.panel.remove(); this.options.modal.ondismiss() }
    }`,
  }))
  await page.route('**/api/v1/payments/orders', route => { orders++; return route.fulfill({ json: { payment, keyId: 'rzp_test_mock' } }) })
  await page.route('**/api/v1/payments/mock-stall', route => route.fulfill({ json: { payment } }))
  await page.route('**/api/v1/payments/mock-stall/reconcile', route => { reconciles++; return route.fulfill({ json: { payment } }) })
  await booking(page)
  await page.getByRole('button', { name: 'Pay with Razorpay' }).click()
  await expect(page.getByText('Mock loading order_stall')).toBeVisible()
  await page.clock.fastForward(21_000)
  await page.getByRole('button', { name: 'Close checkout and check payment' }).click()
  await expect(page.getByText('Mock loading order_stall')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Resume checkout' })).toBeEnabled()

  await page.reload()
  await expect(page.getByText('Payment reference: mock-stall')).toBeVisible()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Resume checkout' }).click()
  await expect(page.getByText('Mock loading order_stall')).toBeVisible()
  expect(orders).toBe(1)
  expect(reconciles).toBe(2)
})
test('reminder preference persists and unsigned legacy prescription is identified', async ({ page }) => {
  await login(page)
  await page.goto('/patient/settings')
  await page.getByLabel('Email me appointment reminders').check()
  await page.getByRole('button', { name: 'Save reminder preferences' }).click()
  await expect(page.getByText('Reminder preferences saved.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Email me appointment reminders')).toBeChecked()
  await page.getByLabel('Email me appointment reminders').uncheck()
  await page.getByRole('button', { name: 'Save reminder preferences' }).click()
  await page.goto('/patient/prescriptions')
  await page.getByRole('button', { name: 'Verify prescription integrity' }).first().click()
  await expect(page.getByText('This older prescription has no integrity signature.', { exact: false })).toBeVisible()
})


test('admin maintains catalogue and clinician selects medicine to issue verifiable prescription', async ({ page }) => {
  await login(page, 'admin')
  await page.goto('/admin/medicines')
  await page.getByLabel('Medicine name', { exact: true }).fill('Regression catalogue entry')
  await page.getByLabel('Strength', { exact: true }).fill('Test strength')
  await page.getByLabel('Form', { exact: true }).fill('Test form')
  await page.getByRole('button', { name: 'Add medicine', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Regression catalogue entry Test strength' })).toBeVisible()
  await page.getByRole('button', { name: 'Deactivate medicine' }).click()
  await expect(page.getByRole('button', { name: 'Activate medicine' })).toBeVisible()
  await page.getByRole('button', { name: 'Activate medicine' }).click()
  await page.getByRole('button', { name: 'Open profile menu' }).click()
  await page.getByRole('menuitem', { name: 'Log out' }).click()
  await login(page, 'doctor')
  await page.goto('/doctor/prescriptions/new?appointment=browser-live-consult')
  await page.getByLabel('Medicine catalogue', { exact: true }).selectOption({ label: 'Regression catalogue entry Test strength Test form' })
  await expect(page.getByLabel('Medication', { exact: true })).toHaveValue('Regression catalogue entry Test strength Test form')
  await page.getByLabel('Dose and frequency').fill('Synthetic test instruction, not medical advice')
  await page.getByRole('button', { name: 'Save prescription', exact: true }).click()
  await expect(page).toHaveURL(/doctor\/appointments$/)
  await page.getByRole('button', { name: 'Open profile menu' }).click()
  await page.getByRole('menuitem', { name: 'Log out' }).click()
  await login(page)
  await page.goto('/patient/prescriptions')
  const card = page.getByRole('heading', { name: 'Regression catalogue entry Test strength Test form', exact: true }).locator('..')
  await card.getByRole('button', { name: 'Verify prescription integrity' }).click()
  await expect(card.getByText('Record integrity verified.', { exact: false })).toBeVisible()
})

test('mock admin payment ledger reconciles and issues one test refund', async ({ page }) => {
  let status = 'refund_required', refundCalls = 0, reconciliationCalls = 0
  const payment = () => ({ id: 'ledger-mock', appointmentId: 'mock-appointment', amount: 12000, currency: 'INR', date: '2026-12-01', time: '10:00 AM', status })
  await page.route('**/api/v1/admin/payments', route => route.fulfill({ json: { payments: [payment()] } }))
  await page.route('**/api/v1/admin/payments/ledger-mock/reconcile', route => { reconciliationCalls++; return route.fulfill({ json: { payment: payment() } }) })
  await page.route('**/api/v1/admin/payments/ledger-mock/refund', route => { refundCalls++; status = 'refunded'; return route.fulfill({ json: { payment: payment() } }) })
  await login(page, 'admin')
  await page.goto('/admin/payments')
  await page.getByRole('button', { name: 'Reconcile payment', exact: true }).click()
  await expect.poll(() => reconciliationCalls).toBe(1)
  await page.getByRole('button', { name: 'Issue full test refund' }).click()
  await expect(page.getByText('₹120.00 · refunded', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Issue full test refund' })).toHaveCount(0)
  expect(refundCalls).toBe(1)
})
