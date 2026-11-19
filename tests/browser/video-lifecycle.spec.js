import { test, expect } from '@playwright/test'

const origin = 'http://127.0.0.1:5180'
const room = 'browser-video-lifecycle'
async function account(browser, role) {
  const context = await browser.newContext({ baseURL: origin, permissions: ['camera', 'microphone'] })
  const credentials = role === 'patient' ? ['NX-PAT-892401', 'NexoraPatient2026!'] : ['NX-DOC-890214', 'NexoraDoctor2026!']
  const response = await context.request.post(`${origin}/api/v1/auth/login`, { data: { identifier: credentials[0], password: credentials[1] } })
  expect(response.ok()).toBe(true)
  await context.addInitScript(() => {
    const NativeSocket = window.WebSocket
    window.testSockets = []
    window.WebSocket = class extends NativeSocket { constructor(...args) { super(...args); window.testSockets.push(this) } }
    const media = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    window.testTracks = []
    navigator.mediaDevices.getUserMedia = async options => {
      const stream = await media(options)
      window.testTracks.push(...stream.getTracks())
      return stream
    }
  })
  return context
}
const connected = page => expect(page.getByText('Connected to your consultation partner', { exact: true })).toBeVisible({ timeout: 20000 })

test('video survives participant reload and transport reconnection, then revokes media after logout', async ({ browser }) => {
  test.setTimeout(90000)
  const patient = await account(browser, 'patient'), doctor = await account(browser, 'doctor')
  try {
    const p = await patient.newPage(), d = await doctor.newPage()
    await p.goto(`/patient/consultation/${room}`)
    await expect(p.getByText('Waiting for the other participant…')).toBeVisible()
    await d.goto(`/doctor/consultation/${room}`)
    await connected(p); await connected(d)
    await p.getByRole('button', { name: 'Camera off', exact: true }).click()
    expect(await p.getByLabel('Your camera').evaluate(video => video.srcObject.getVideoTracks()[0].enabled)).toBe(false)
    await p.getByRole('button', { name: 'Camera on', exact: true }).click()
    await p.getByRole('button', { name: 'Mute', exact: true }).click()
    expect(await p.getByLabel('Your camera').evaluate(video => video.srcObject.getAudioTracks()[0].enabled)).toBe(false)
    await d.reload()
    await connected(p); await connected(d)
    const previousTrack = await d.getByLabel('Other participant video').evaluate(video => video.srcObject.getVideoTracks()[0].id)
    await expect.poll(() => p.evaluate(() => window.testSockets.some(socket => socket.readyState === 1))).toBe(true)
    await p.evaluate(() => window.testSockets.forEach(socket => socket.close()))
    await expect.poll(() => d.getByLabel('Other participant video').evaluate(video => video.srcObject?.getVideoTracks()[0]?.id), { timeout: 20000 }).not.toBe(previousTrack)
    await connected(p); await connected(d)
    await doctor.request.post(`${origin}/api/v1/auth/logout`, { data: {} })
    await d.getByLabel('Chat message').fill('Session revocation check')
    await d.getByRole('button', { name: 'Send', exact: true }).click()
    await expect(d.getByRole('button', { name: 'Retry connection' })).toBeVisible()
    await expect.poll(() => d.evaluate(() => window.testTracks.every(track => track.readyState === 'ended'))).toBe(true)
  } finally { await patient.close(); await doctor.close() }
})

test('denied media can be retried and duplicate-tab rejection stops captured tracks', async ({ browser }) => {
  const context = await account(browser, 'patient')
  try {
    const p = await context.newPage()
    await p.addInitScript(() => {
      const media = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
      let first = true
      navigator.mediaDevices.getUserMedia = options => {
        if (first) { first = false; return Promise.reject(new DOMException('Denied for test', 'NotAllowedError')) }
        return media(options)
      }
    })
    await p.goto(`/patient/consultation/${room}`)
    await expect(p.getByText(/Camera or microphone permission was denied/)).toBeVisible()
    await p.getByRole('button', { name: 'Retry connection' }).click()
    await expect(p.getByText('Waiting for the other participant…')).toBeVisible()
    const duplicate = await context.newPage()
    await duplicate.goto(`/patient/consultation/${room}`)
    await expect(duplicate.getByText(/Room full or already joined/)).toBeVisible()
    await expect.poll(() => duplicate.evaluate(() => window.testTracks.length > 0 && window.testTracks.every(track => track.readyState === 'ended'))).toBe(true)
  } finally { await context.close() }
})
