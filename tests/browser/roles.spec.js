import { test, expect } from '@playwright/test'
const accounts = {
  patient: ['NX-PAT-892401', 'NexoraPatient2026!'],
  doctor: ['NX-DOC-890214', 'NexoraDoctor2026!'],
  admin: ['NX-ADM-0001', 'NexoraAdmin2026!'],
}
async function login(page, role) {
  await page.goto('/auth/sign-in')
  await page.getByLabel('Email or NEXORA ID').fill(accounts[role][0])
  await page.getByLabel('Password', { exact: true }).fill(accounts[role][1])
  await page.getByRole('button', { name: 'Sign in securely' }).click()
  await expect(page).toHaveURL(new RegExp(`/${role}/dashboard$`))
}
for (const role of ['patient', 'doctor', 'admin']) test(`${role}: login, reload, navigation and forbidden-role redirect`, async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await login(page, role)
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await page.screenshot({ path: `test-results/${role}-dashboard.png`, fullPage: true })
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  const routes = role === 'patient' ? ['discover', 'appointments', 'consultations', 'prescriptions', 'records', 'notifications', 'settings'] : role === 'doctor' ? ['appointments', 'availability', 'patients', 'analytics', 'messages', 'settings', 'prescriptions/new'] : ['verification', 'users', 'audit-logs', 'telemetry', 'access-control', 'settings']
  for (const route of routes) {
    await page.goto(`/${role}/${route}`)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.locator('main')).not.toBeEmpty()
  }
  await page.goto(role === 'admin' ? '/doctor/dashboard' : '/admin/dashboard')
  await expect(page).toHaveURL(new RegExp(`/${role}/dashboard$`))
  await page.getByRole('button', { name: 'Open profile menu' }).click()
  await page.getByRole('menuitem', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/auth\/sign-in$/)
  await page.goto(`/${role}/dashboard`)
  await expect(page).toHaveURL(/auth\/sign-in$/)
  expect(errors).toEqual([])
})
test('doctor availability shows save confirmation and preserves validation errors', async ({ page }) => {
  await login(page, 'doctor')
  await page.goto('/doctor/availability')
  const save = page.getByRole('button', { name: 'Save availability' })
  const confirmation = page.getByRole('status').filter({ hasText: 'Availability saved.' })
  const leaves = page.getByLabel('Leave dates (YYYY-MM-DD, comma separated)')
  const originalLeaves = await leaves.inputValue()
  // The shared video fixtures can occupy a slot outside the doctor's weekly schedule.
  const acceptSave = () => page.route('**/api/v1/availability', route => route.fulfill({ json: { ok: true } }), { times: 1 })

  await acceptSave()
  await save.click()
  await expect(confirmation).toBeVisible()
  await leaves.fill('invalid-date')
  await expect(confirmation).toHaveCount(0)
  await save.click()
  const error = page.getByRole('status').filter({ hasText: 'unique valid leave dates' })
  await expect(error).toBeVisible()
  await expect(confirmation).toHaveCount(0)

  await leaves.fill(originalLeaves)
  await acceptSave()
  await save.click()
  await expect(confirmation).toBeVisible()
  await expect(error).toHaveCount(0)
})
test('patient books selected slot, reloads, reschedules and cancels through the UI', async ({ page, browser, baseURL }) => {
  await login(page, 'patient')
  await page.goto('/patient/appointments')
  const availability = page.getByRole('region', { name: 'Doctor availability' })
  await expect(availability.getByText(/\d{4}-\d{2}-\d{2} · \d{2}:\d{2} [AP]M IST/)).toBeVisible()
  await availability.getByRole('link', { name: /Choose a time with Dr\. Elena Rostova/ }).click()
  await expect(page.getByLabel('Appointment date')).not.toHaveValue('')
  const bookingUrl = page.url()
  const date = await page.getByLabel('Appointment date').inputValue()
  const options = await page.getByLabel('Appointment time').locator('option').allTextContents()
  const time = options[2] || options[1]
  await page.getByLabel('Appointment time').selectOption(time)
  await page.getByLabel('Reason for visit').fill('Browser test follow-up')
  await page.getByRole('button', { name: 'Review booking' }).click()
  await expect(page.getByText(`${date} · ${time} IST`, { exact: true })).toBeVisible()
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Confirm booking', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible()
  await page.getByRole('link', { name: 'View appointment', exact: true }).click()
  await page.getByRole('button', { name: 'Reschedule', exact: true }).click()
  const reschedule = page.getByRole('dialog', { name: 'Reschedule appointment' })
  await expect(reschedule.getByText('Current appointment', { exact: true })).toBeVisible()
  await expect(reschedule.getByText(`${date} · ${time} IST`, { exact: true })).toBeVisible()
  await reschedule.getByLabel('New appointment date').selectOption(date)
  const newTimeField = reschedule.getByLabel('New appointment time')
  const newTime = await newTimeField.locator('option').nth(1).textContent()
  await newTimeField.selectOption(newTime)
  expect(newTime).not.toBe(time)

  const otherPatient = await browser.newPage({ baseURL })
  try {
    const registration = await otherPatient.request.post('/api/v1/auth/register', {
      headers: { 'X-Nexora-Request': '1' },
      data: {
        firstName: 'Slot',
        lastName: 'Observer',
        email: `reschedule-observer-${Date.now()}@example.com`,
        password: 'SlotObserverPassword123!',
      },
    })
    expect(registration.ok()).toBe(true)
    expect((await registration.json()).user.role).toBe('patient')

    await otherPatient.goto(bookingUrl)
    await otherPatient.getByLabel('Appointment date').selectOption(date)
    const times = otherPatient.getByLabel('Appointment time')
    const oldSlot = times.getByRole('option', { name: time, exact: true })
    const newSlot = times.getByRole('option', { name: newTime, exact: true })
    await expect(newSlot).toHaveCount(1)
    await expect(oldSlot).toHaveCount(0)

    await reschedule.getByRole('button', { name: 'Save new time' }).click()
    await expect(page.getByText(`${date} · ${newTime} IST · 30 min`, { exact: true })).toBeVisible()
    await otherPatient.reload()
    await otherPatient.getByLabel('Appointment date').selectOption(date)
    await expect(oldSlot).toHaveCount(1)
    await expect(newSlot).toHaveCount(0)
  } finally {
    await otherPatient.close()
  }
  await page.getByRole('button', { name: 'Cancel appointment' }).click()
  await expect(page.getByText('cancelled', { exact: true })).toBeVisible()

  await page.goto('/patient/appointments?q=Browser%20test%20follow-up')
  const statusFilter = page.getByLabel('Appointment status')
  const appointment = page.getByText('Browser test follow-up', { exact: true })
  await expect(appointment).toBeVisible()
  await statusFilter.selectOption('confirmed')
  await expect(page.getByText('No appointments match the selected status.')).toBeVisible()
  await expect(appointment).toHaveCount(0)
  await page.getByRole('button', { name: 'Show all statuses' }).click()
  await expect(statusFilter).toHaveValue('all')
  await expect(appointment).toBeVisible()
  expect(new URL(page.url()).searchParams.get('q')).toBe('Browser test follow-up')

  await page.goto('/patient/appointments?q=unmatched-appointment-search')
  await expect(page.getByText('No appointments match your search.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show all statuses' })).toHaveCount(0)
})
test('patient registration opens an empty working dashboard and profile persists', async ({ page }) => {
  await page.goto('/auth/register')
  await page.getByLabel('First name').fill('Browser')
  await page.getByLabel('Last name').fill('Patient')
  await page.getByLabel('Email address').fill(`browser-${Date.now()}@example.com`)
  await page.getByLabel('Create password').fill('BrowserPassword123!')
  await page.getByRole('checkbox').check()
  await page.getByRole('button', { name: 'Create patient account' }).click()
  await expect(page.getByRole('heading', { name: 'Welcome, Browser Patient' })).toBeVisible()
  await expect(page.getByText('No upcoming appointments. Find a doctor to book your first visit.')).toBeVisible()
  await page.goto('/patient/appointments')
  await expect(page.getByText('No appointments found. Book a consultation to get started.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Show all statuses' })).toHaveCount(0)
  await page.goto('/patient/settings')
  await page.getByLabel('Phone', { exact: true }).fill('9999999999')
  await page.getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByText('Changes saved', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Phone', { exact: true })).toHaveValue('9999999999')
})
test('mobile dashboard fits viewport and navigation opens', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page, 'patient')
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await expect(page.getByRole('link', { name: 'Discover Doctors' })).toBeVisible()
  await page.screenshot({ path: 'test-results/mobile-dashboard.png', fullPage: true })
})
test('Google button renders when configuration arrives asynchronously', async ({ page }) => {
  await page.route('**/api/v1/config', route => route.fulfill({ json: { googleClientId: 'test-client.apps.googleusercontent.com' } }))
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'application/javascript', body: `window.google={accounts:{id:{initialize(){},renderButton(element){element.textContent='Google identity button ready'}}}}` }))
  await page.goto('/auth/sign-in')
  await expect(page.getByText('Google identity button ready')).toBeVisible()
})
test.describe('Video consultation', () => {
test('patient and doctor establish WebRTC with synthetic media and exchange chat', async ({ browser }) => {
  test.setTimeout(90000)
  const pc = await browser.newContext({ permissions: ['camera', 'microphone'] })
  const dc = await browser.newContext({ permissions: ['camera', 'microphone'] })
  try {
    const p = await pc.newPage(), d = await dc.newPage()
    await login(p, 'patient'); await login(d, 'doctor')
    const appointment = { id: 'browser-live-consult' }
    await p.goto(`/patient/consultation/${appointment.id}`)
    await expect(p.getByText('Waiting for the other participant…')).toBeVisible()
    await d.goto(`/doctor/consultation/${appointment.id}`)
    await expect(p.getByText('Connected to your consultation partner')).toBeVisible({ timeout: 20000 })
    await expect(d.getByText('Connected to your consultation partner')).toBeVisible({ timeout: 20000 })
    expect(await p.getByLabel('Other participant video').evaluate(v => v.srcObject?.getVideoTracks().length)).toBe(1)
    await p.getByLabel('Chat message').fill('Hello from the patient browser')
    await p.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(d.getByText('Hello from the patient browser')).toBeVisible()
    await d.getByRole('button', { name: 'Mute', exact: true }).click()
    await expect(d.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible()
    await p.getByLabel('Consultation file', { exact: true }).setInputFiles({ name: 'consultation-report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nTest consultation document\n%%EOF') })
    await p.getByRole('button', { name: 'Share file', exact: true }).click()
    await expect(p.getByRole('link', { name: 'consultation-report.pdf', exact: true })).toBeVisible()
    await d.getByRole('button', { name: 'Refresh shared files' }).click()
    const shared = d.getByRole('link', { name: 'consultation-report.pdf', exact: true })
    await expect(shared).toBeVisible()
    const download = await dc.request.get(new URL(await shared.getAttribute('href'), d.url()).href)
    expect(download.ok()).toBe(true)
    expect(download.headers()['content-type']).toContain('application/pdf')
    await d.getByRole('button', { name: 'Complete consultation' }).click()
    await expect(d).toHaveURL(/doctor\/appointments$/)
  } finally { await pc.close(); await dc.close() }
})
})
