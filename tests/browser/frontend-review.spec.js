import { test, expect } from '@playwright/test'
async function login(page, role = 'patient') {
  await page.goto('/auth/sign-in')
  await page.getByLabel('Email or NEXORA ID').fill(role === 'admin' ? 'NX-ADM-0001' : 'NX-PAT-892401')
  await page.getByLabel('Password', { exact: true }).fill(role === 'admin' ? 'NexoraAdmin2026!' : 'NexoraPatient2026!')
  await page.getByRole('button', { name: 'Sign in securely' }).click()
  await expect(page).toHaveURL(new RegExp(`/${role}/dashboard$`))
}
test('directory filters, repeated workspace search and invalid doctor routes', async ({ page }) => {
  await login(page)
  await page.goto('/patient/discover')
  const doctors = (await (await page.request.get('/api/v1/doctors')).json()).doctors
  await expect(page.getByRole('heading', { name: `Showing ${doctors.length} specialists` })).toBeVisible()
  await page.getByLabel('Search workspace').fill('no-matching-physician')
  await page.getByLabel('Search workspace').press('Enter')
  await expect(page.getByText('No specialists match these filters.')).toBeVisible()
  await page.getByLabel('Search workspace').fill('Elena')
  await page.getByLabel('Search workspace').press('Enter')
  await expect(page.getByRole('heading', { name: 'Showing 1 specialists' })).toBeVisible()
  const availableToday = page.getByRole('button', { name: 'Available today' })
  const within24Hours = page.getByRole('button', { name: 'Within 24 hours' })
  const highRating = page.getByRole('button', { name: 'Rating 4.8+' })
  const sort = page.getByLabel('Sort doctors')
  for (const toggle of [availableToday, within24Hours, highRating]) {
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  }
  await availableToday.click()
  await expect(availableToday).toHaveAttribute('aria-pressed', 'true')
  await within24Hours.click()
  await expect(within24Hours).toHaveAttribute('aria-pressed', 'true')
  await expect(availableToday).toHaveAttribute('aria-pressed', 'false')
  await highRating.click()
  await expect(highRating).toHaveAttribute('aria-pressed', 'true')
  await sort.selectOption('price')
  await page.getByRole('button', { name: 'Reset filters' }).click()
  await expect(sort).toHaveValue('next')
  await expect(page.getByLabel('Search doctors')).toHaveValue('')
  await expect(page.getByRole('heading', { name: `Showing ${doctors.length} specialists` })).toBeVisible()
  for (const toggle of [availableToday, within24Hours, highRating]) {
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
  }
  await page.getByLabel('Maximum fee (INR)').fill('0')
  await expect(page.getByText('No specialists match these filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Reset directory' }).click()
  await page.getByRole('button', { name: 'List view', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Grid view', exact: true })).toBeVisible()
  for (const route of ['doctors', 'booking']) {
    await page.goto(`/patient/${route}/missing-doctor`)
    await expect(page.getByRole('link', { name: 'Find another doctor' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Review booking' })).toHaveCount(0)
  }
})
test('refresh availability preserves the filtered directory and supports retry', async ({ page }) => {
  await login(page)
  await page.goto('/patient/discover')
  const search = page.getByLabel('Search doctors')
  const sort = page.getByLabel('Sort doctors')
  const results = page.getByRole('heading', { name: 'Showing 1 specialists' })
  const refresh = page.getByRole('button', { name: 'Refresh availability', exact: true })
  await search.fill('Elena')
  await sort.selectOption('price')
  await expect(results).toBeVisible()

  const { promise: releaseResponse, resolve: finishResponse } = Promise.withResolvers()
  await page.route('**/api/v1/workspace', async route => {
    await releaseResponse
    await route.fulfill({ status: 503, json: { error: 'Availability is temporarily unavailable.' } })
  }, { times: 1 })

  try {
    await refresh.click()
    await expect(page.getByRole('button', { name: 'Refreshing availability…' })).toBeDisabled()
    await expect(search).toHaveValue('Elena')
    await expect(sort).toHaveValue('price')
    await expect(results).toBeVisible()
  } finally {
    finishResponse()
  }

  await expect(page.getByRole('alert').filter({ hasText: 'Availability is temporarily unavailable.' })).toBeVisible()
  await expect(refresh).toBeEnabled()
  await expect(results).toBeVisible()
  await refresh.click()
  await expect(page.getByRole('status').filter({ hasText: 'Availability refreshed.' })).toBeVisible()
  await expect(page.getByText('Availability is temporarily unavailable.')).toHaveCount(0)
  await expect(search).toHaveValue('Elena')
  await expect(sort).toHaveValue('price')
  await expect(results).toBeVisible()
  await expect(refresh).toBeEnabled()
})
test('empty approved directory has safe profile and booking states', async ({ page }) => {
  await page.route('**/api/v1/workspace', async route => {
    const response = await route.fetch(); const data = await response.json()
    await route.fulfill({ json: { ...data, doctors: [] } })
  })
  await page.route('**/api/v1/doctors', route => route.fulfill({ json: { doctors: [] } }))
  await login(page)
  for (const route of ['doctors', 'booking']) {
    await page.goto(`/patient/${route}/dr-elena-rostova`)
    await expect(page.getByRole('link', { name: 'Find another doctor' })).toBeVisible()
  }
})
test('administrator promotes a newly registered patient then restores patient role', async ({ page, browser }) => {
  const other = await browser.newContext()
  try {
    const email = `role-review-${Date.now()}@example.com`, password = 'RoleReviewPassword123!'
    const registered = await other.request.post('http://127.0.0.1:5180/api/v1/auth/register', { headers: { 'X-Nexora-Request': '1' }, data: { firstName: 'Role', lastName: 'Review', email, password } })
    expect(registered.ok()).toBe(true)
    expect((await registered.json()).user.role).toBe('patient')
    await login(page, 'admin')
    await page.goto('/admin/users')
    await page.getByLabel('Search users').fill(email)
    await page.getByRole('button', { name: 'Change role', exact: true }).click()
    await page.getByLabel('Assigned role', { exact: true }).selectOption('doctor')
    const profile = await page.getByLabel('Role doctor profile').locator('option').nth(1).getAttribute('value')
    await page.getByLabel('Role doctor profile').selectOption(profile)
    await page.getByRole('button', { name: 'Save role', exact: true }).click()
    await expect(page.getByText('Doctor · Active', { exact: true })).toBeVisible()
    expect((await other.request.get('http://127.0.0.1:5180/api/v1/auth/me')).status()).toBe(401)
    const loginResponse = await other.request.post('http://127.0.0.1:5180/api/v1/auth/login', { headers: { 'X-Nexora-Request': '1' }, data: { identifier: email, password } })
    expect((await loginResponse.json()).user.role).toBe('doctor')
    await page.getByRole('button', { name: 'Change role', exact: true }).click()
    await page.getByLabel('Assigned role', { exact: true }).selectOption('patient')
    await page.getByRole('button', { name: 'Save role', exact: true }).click()
    await expect(page.getByText('Patient · Active', { exact: true })).toBeVisible()
    expect((await other.request.get('http://127.0.0.1:5180/api/v1/auth/me')).status()).toBe(401)
  } finally { await other.close() }
})
