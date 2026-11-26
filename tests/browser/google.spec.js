import { test, expect } from '@playwright/test'

test('Google script failure exposes retry and recovers without reloading', async ({ page }) => {
  await page.route('**/api/v1/config', route => route.fulfill({ json: { googleClientId: 'test-client.apps.googleusercontent.com' } }))
  let attempts = 0
  await page.route('https://accounts.google.com/gsi/client', route => {
    attempts++
    return attempts === 1 ? route.abort() : route.fulfill({ contentType: 'application/javascript', body: `window.google={accounts:{id:{initialize(){},renderButton(element){element.textContent='Recovered Google button'}}}}` })
  })
  await page.goto('/auth/sign-in')
  await expect(page.getByRole('button', { name: 'Retry Google sign-in' })).toBeVisible()
  await page.getByRole('button', { name: 'Retry Google sign-in' }).click()
  await expect(page.getByText('Recovered Google button')).toBeVisible()
  expect(attempts).toBe(2)
})

test('Google button requests FedCM and forwards its credential for verification', async ({ page }) => {
  await page.route('**/api/v1/config', route => route.fulfill({ json: { googleClientId: 'test-client.apps.googleusercontent.com' } }))
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
    contentType: 'application/javascript',
    body: `let googleConfig;
      window.google = { accounts: { id: {
        initialize(config) { googleConfig = config; },
        renderButton(element) {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = 'Test Google identity';
          button.dataset.fedcm = String(googleConfig.use_fedcm_for_button);
          button.onclick = () => googleConfig.callback({ credential: 'invalid-test-token' });
          element.append(button);
        }
      } } };`,
  }))
  await page.route('**/api/v1/auth/google', route => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().postDataJSON()).toEqual({ credential: 'invalid-test-token' })
    return route.fulfill({ status: 401, json: { error: 'Google authentication could not be verified.' } })
  })
  await page.goto('/auth/sign-in')
  const googleButton = page.getByRole('button', { name: 'Test Google identity' })
  await expect(googleButton).toHaveAttribute('data-fedcm', 'true')
  await googleButton.click()
  await expect(page.getByText('Google authentication could not be verified.')).toBeVisible()
  await expect(page).toHaveURL(/auth\/sign-in$/)
})
