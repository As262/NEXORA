# NEXORA Health

React/Vite frontend with an Express + MongoDB backend for patient, doctor and administrator workspaces. The original visual references remain in `stitch/`.

## Start

Use Node 22. Copy `.env.example` to `.env` only if you do not already have a configured file. Set your Atlas URI, database `nexora`, independent session/encryption secrets and Google web client ID.

```powershell
npm ci
npm run db:check
npm run dev:full
```

Open http://localhost:5173. `npm run dev` starts only Vite; `dev:full` starts both Vite and Express. `npm run dev:demo` explicitly starts a disposable local MongoDB for demonstrations and does not connect to Atlas.

## Working features

- Password signup/login and Google ID-token authentication; hashed passwords, HTTP-only session cookies, session revocation and server-enforced roles.
- Doctor discovery and weekly IST availability, real upcoming slots, unique-index double-booking prevention, booking, rescheduling and cancellation.
- Shared patient/doctor WebRTC rooms with authenticated Socket.IO signalling and encrypted consultation chat.
- Doctor-authored patient prescriptions and PDF downloads; encrypted record/file uploads and authenticated downloads.
- Saved profiles, in-app notifications, admin user creation/access controls, doctor booking approval and audit history.

Public signup creates patients. Doctor accounts are provisioned by admins. See `test-pass.md` for the existing educational demo accounts, enabled only with `SEED_DEMO=true`. See `scripts/create-admin.mjs` and the deployment guide for a private admin.

## Verify

```powershell
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:browser
```

Tests use disposable real MongoDB instances and never touch your Atlas data. Browser tests exercise the production build, so rebuild after changing UI code.

## Deployment and boundaries

See [DEPLOYMENT.md](DEPLOYMENT.md) and the root `render.yaml` for one free Render service using Atlas. Production starts with `npm start` after `npm run build`; Express serves frontend, API and signalling from one origin.

Checkout defaults to Razorpay TEST mode with expiring holds, server verification and refund reconciliation. See PAYMENTS-AND-OPERATIONS.md for keys, webhooks and operational setup. Tests use a mocked gateway; real provider transactions remain unverified. SMTP must be configured for actual password recovery email. Reliable video across restrictive networks requires TURN credentials. Optional verified-phone SMS reminders and certificate-based PDF signing are implemented but require provider/certificate configuration. Wearable telemetry, pharmacy transmission and certified EPCS are not implemented. This educational project is not a certified healthcare service. Live Google consent and two-device cross-network video need final verification with configured external services.

Keep `.env` out of Git. Preserve `ENCRYPTION_KEY` across environments sharing the same database, otherwise encrypted records cannot be decrypted.

The reusable implementation prompt is in [IMPLEMENTATION-PROMPT.md](IMPLEMENTATION-PROMPT.md). Updated features include consultation attachments, prescription integrity verification, clinic medicine catalog, duration/buffer/leaves, reminder jobs, test payment ledgers and encrypted backup/restore.

Route inventory: [ROUTES.md](ROUTES.md). Current test evidence: [VERIFICATION.md](VERIFICATION.md). Reusable implementation prompt: [IMPLEMENTATION-PROMPT.md](IMPLEMENTATION-PROMPT.md).
