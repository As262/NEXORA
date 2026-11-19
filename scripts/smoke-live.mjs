// Explicit read-only workflow smoke test for the known educational demo accounts.
// Login/logout write only session and audit metadata; no clinical records are created.
import assert from 'node:assert/strict'
const base = process.env.SMOKE_ORIGIN || 'http://localhost:5000'
const health = await fetch(`${base}/api/health`)
assert.equal(health.status, 200)
console.log('Live API health: OK (MongoDB)')
for (const [role, identifier, password] of [['patient', 'NX-PAT-892401', 'NexoraPatient2026!'], ['doctor', 'NX-DOC-890214', 'NexoraDoctor2026!'], ['admin', 'NX-ADM-0001', 'NexoraAdmin2026!']]) {
  const login = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifier, password }) })
  assert.equal(login.status, 200, `${role} login failed. Check SEED_DEMO or whether the demo account is disabled.`)
  const result = await login.json()
  assert.equal(result.user.role, role)
  const Cookie = login.headers.get('set-cookie').split(';')[0]
  const workspace = await fetch(`${base}/api/v1/workspace`, { headers: { Cookie } })
  assert.equal(workspace.status, 200)
  assert.ok(Array.isArray((await workspace.json()).appointments))
  await fetch(`${base}/api/v1/auth/logout`, { method: 'POST', headers: { Cookie, 'Content-Type': 'application/json' }, body: '{}' })
  assert.equal((await fetch(`${base}/api/v1/auth/me`, { headers: { Cookie } })).status, 401)
  console.log(`Live ${role} account: login, workspace, logout and session revocation OK`)
}
const config = await (await fetch(`${base}/api/v1/config`)).json()
console.log(`Google web client configured: ${Boolean(config.googleClientId && config.googleClientId.endsWith('.apps.googleusercontent.com'))}`)
