# NEXORA Health

React/Vite frontend with an Express + MongoDB backend for patient, doctor and administrator workspaces. The original visual references remain in `stitch/`.

## Evaluator handoff

- Open the [deployed site](https://nexora-health-iota.vercel.app). Use Google sign-in for a patient workspace or request the private patient, doctor and admin demo credentials from the team.
- Book an available slot with a demo doctor using **Netbanking** in Razorpay Test Mode. Verify it in both appointment lists. To demonstrate a refund, cancel the visit and open **Test payments & refunds** as an administrator.
- Use a scheduled demo visit to demonstrate video on two devices. The waiting room opens 15 minutes before the scheduled start. The doctor can then complete a visit and issue a prescription for the patient to download.
- Review the [verified results](VERIFICATION.md), [assignment coverage](REQUIREMENTS-REVIEW.md), [payment exceptions](RAZORPAY-LIVE-TEST.md), and [team viva guide](docs/viva/NEXORA_Team_Viva_Guide.pdf).

### SMS reminders (Twilio)

NEXORA can send appointment reminders by SMS through Twilio. SMS is disabled by default. To enable it, add these environment variables to the **backend service** in Render:

```env
SMS_ENABLED=true
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM=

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

The deployed frontend runs on Vercel, with the API and signalling server on Render, persistent data on MongoDB Atlas, and video relay through Metered TURN. See [Deployment](DEPLOYMENT.md) for the split deployment and the alternate single-origin setup.

Checkout uses Razorpay Test Mode with expiring holds, verified captures and admin refund reconciliation. See [Payments and operations](PAYMENTS-AND-OPERATIONS.md) for provider setup. Evaluator accounts and clinical records use synthetic data. External email and SMS reminder delivery is assigned separately within the team.

Keep `.env` out of Git. Preserve `ENCRYPTION_KEY` across environments sharing the same database, otherwise encrypted records cannot be decrypted.

The reusable implementation prompt is in [IMPLEMENTATION-PROMPT.md](IMPLEMENTATION-PROMPT.md). Updated features include consultation attachments, prescription integrity verification, clinic medicine catalog, duration/buffer/leaves, reminder jobs, test payment ledgers and encrypted backup/restore.

See the [route inventory](ROUTES.md) for API details.


