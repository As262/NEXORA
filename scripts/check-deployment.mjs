import assert from 'node:assert/strict'

const frontend = 'https://nexora-health-iota.vercel.app'
const backend = 'https://nexora-api-6qbg.onrender.com'
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60000) })
  assert.equal(response.status, 200, `${url}: HTTP ${response.status}`)
  return { response, body: await response.text() }
}
for (const origin of [backend, frontend]) {
  const { body } = await get(`${origin}/api/health`)
  assert.equal(JSON.parse(body).database, 'mongodb')
  console.log(`${origin}: MongoDB health passed`)
}
assert.equal(JSON.parse((await get(backend)).body).service, 'NEXORA API')
const { body: html } = await get(frontend)
assert.match(html, /id="root"/)
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(match => match[1])
assert.ok(assets.some(path => path.endsWith('.js')))
assert.ok(assets.some(path => path.endsWith('.css')))
for (const path of assets) {
  const { response } = await get(frontend + path)
  assert.match(response.headers.get('content-type'), path.endsWith('.js') ? /javascript/ : /text\/css/)
}
for (const path of ['/auth/sign-in', '/auth/register', '/patient/dashboard']) {
  assert.match((await get(frontend + path)).body, /id="root"/)
}
const { body: config, response } = await get(`${frontend}/api/v1/config`)
assert.equal(JSON.parse(config).paymentMode, 'razorpay_test')
assert.match(response.headers.get('cache-control'), /no-store/)
const { body: handshake } = await get(`${frontend}/socket.io/?EIO=4&transport=polling`)
assert.ok(handshake.startsWith('0{'), 'Signalling must return an Engine.IO handshake, never SPA HTML')
assert.ok(JSON.parse(handshake.slice(1)).sid)
console.log('Homepage, JS/CSS, deep links, uncached API configuration and polling handshake passed')
