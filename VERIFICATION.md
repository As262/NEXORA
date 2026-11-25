# Verification — 20 November 2026

## Deployed acceptance checks — 25 November 2026

- The Vercel site and Render API passed the live smoke check against Atlas. Real Google sign-in opened the patient dashboard and survived a refresh.
- Razorpay Test Mode Netbanking confirmed a ₹120 booking. Cancellation released the slot. Razorpay processed the full refund, and the application did not duplicate it. The deployed webhook receiver processed `payment.authorized`, `payment.captured`, `order.paid`, and `refund.processed`. An earlier Paylater refund remains unresolved.
- Metered TURN exchanged data with both peers forced to use the relay. The project owner separately confirmed two-way audio and video on a phone using mobile data and a computer using Wi-Fi.
- Private evaluator doctor and admin accounts signed in to the live backend and loaded their workspaces. The admin could access the payment ledger, the doctor was denied that admin route, and the approved demo doctor had bookable slots. Credentials are provided privately.
- A deployed prescription PDF passed independent digest and signature verification using a self-signed educational certificate. The live Atlas snapshot restored successfully into an isolated local database. The team chose to omit scheduled backups from the prototype deployment.
- The deployed Render worker delivered an in-app reminder for a synthetic appointment. External email and SMS delivery have yet to be configured and tested.
- Two additional synthetic doctors and three synthetic patients passed hosted sign-in. The doctors' saved hours appeared in each patient workspace and matched the live slot endpoint. The patient Appointments page links from each available doctor's next slot to the booking form. Test credentials are shared privately.
- The submission audit passed 69 backend tests, 23 browser tests, lint, and the production build. The historical sections below describe earlier runs.

## Passed

- **Atlas:** connected successfully to database `nexora`; startup created the application collections and indexes.
- **Live app:** the patient, doctor and administrator demo accounts each passed password login, authenticated workspace loading, logout and old-session rejection against the running Atlas-backed API. The Google web client ID is configured.
- **Backend:** all **67 integration tests** passed using disposable real MongoDB replica sets. Coverage includes role enforcement, Google verification failure and role preservation, patient data isolation, concurrent double-booking prevention, clinical encryption, prescription PDF downloads, file access, socket authorization/chat, rescheduling/cancellation, profile/notifications, reset-token replay protection, administrator account controls, doctor approval and weekly availability validation.
- **Browser:** all **23 Chromium tests** passed in one run (54.3 seconds). Coverage includes three-role login/navigation/reload/logout and forbidden-role redirects; patient signup and empty dashboard; chosen-slot booking, persistence, rescheduling and cancellation; saved profile; mobile viewport/navigation; asynchronous Google-button rendering; patient/doctor WebRTC connection with synthetic media, chat, mute and consultation completion.
- **Build/lint:** production Vite build and ESLint passed. `git diff --check` passed. Dashboard screenshots for all three roles and the mobile navigation were visually inspected.
- **Dependencies:** `npm audit --omit=dev` reported zero production vulnerabilities after updating Google's authentication library. Development-only advisories remain in the ESLint dependency tree.
- **Deployment preparation:** `render.yaml` targets Render Free with one frontend/API/signalling origin. `.env` and browser artifacts are ignored by Git. GitHub Actions runs lint, backend tests, build and browser tests.

## Additional hardening verified

Three agents reviewed authentication, scheduling and frontend requirements, implemented fixes, and independently reviewed the transaction changes.

- Patient-first Google/email registration; administrator promotion/demotion with unique doctor assignment, appointment protection and revoked sessions.
- Cross-operation MongoDB transaction races: availability versus booking, clinician disable versus booking, and the same patient booking different doctors simultaneously.
- Half-hour grid validation, legacy interval overlap protection, stale reschedule rejection, future completion denial, and shared video-room time windows.
- Duplicate video-room admission and session/appointment revocation; socket events reauthorize access.
- Ordinary session checks and logout do not consume the credential-attempt rate limit; failed credential attempts still hit the limit.
- Browser coverage now includes directory filters, repeated search, unknown/empty doctor pages, admin promotion/demotion, Google script failure/retry and verification-error display.
- Live Google script check initially reproduced origin rejection. After origin/header corrections, the real Google frame loaded without a GSI origin error. This is not a completed Google account sign-in.

See REQUIREMENTS-REVIEW.md for the assignment matrix and DEPLOYMENT.md for the scheduling policies.

## Payments, clinical features and operations

- Razorpay tests use injected gateway responses, never a real provider transaction. They cover fail-closed configuration/live-key rejection, server amount/INR validation, holds, duplicate orders/callbacks, capture verification, webhook signatures/replay, expiry/new-holder conflicts, refund recovery and billing-admin clinical isolation.
- Consultation files are encrypted with participant/window checks and quotas; tests reject forged MIME and cross-user downloads. New prescription HMAC signatures detect modification; catalog entries are administrator-maintained with versioned activation.
- Reminder tests cover atomic claims, retry/backoff, stale/cancelled versions, clinician suspension and crashed-worker recovery. No real email was sent in testing. Two additional HTTPS email-adapter tests verify fixed provider origin, server credentials, idempotency and sanitized failures.
- Duration/buffer/leave tests verify UTC/IST conversion, interval constraints and protection of existing appointments.
- Backup tests encrypt a snapshot, restore dates and indexes into a separate empty database, reject tampering/wrong keys/non-empty targets, and exclude sessions.
- The 23 browser tests include checkout script failure/retry/dismissal, verification failure followed by reconciliation, admin refund controls, reminder preferences, catalog selection and prescription integrity, plus encrypted file sharing in a synthetic-media WebRTC call.

## Practical limits

- Actual Google consent/login with the owner's Google account was not performed. Automated tests inject verified identity payloads or mock the Google button; they do not claim a real Google authentication session.
- The video browser test runs two local browser contexts with synthetic camera/audio. A two-device test on different networks still requires deployed HTTPS and a configured TURN relay.
- The live local app defaults to Razorpay TEST mode and correctly reports paymentReady=false until test keys are supplied. The user chose mocked gateway tests first. Actual Razorpay Test checkout/webhooks/refunds and SMTP recovery/reminders remain unverified externally. Optional SMS is implemented with mocked provider tests; no actual SMS was sent. Pharmacy transmission, wearable integrations and certified EPCS are not implemented.
- Deployment is prepared but has not been published to Render. Preserve the encryption key when reusing the Atlas database, and retire public demo credentials before handling private data.

## Repeat

```powershell
npm run db:check
npm test
npm run lint
npm run build
npm run test:browser
```

The browser suite tests `dist`, so build first after frontend changes. `node scripts/smoke-live.mjs` checks the running educational demo accounts without creating clinical records.

## 20 November implementation and final checks

Three agents worked on backend/identity, frontend workflows and video/signalling, with integrated final verification. The final backend run passed **67/67** tests (114.8 seconds); the rebuilt production frontend passed **23/23** Chromium tests (54.3 seconds). ESLint and production build passed. The final `git diff --check` passed. The production dependency audit reported zero vulnerabilities; development-only advisories remain.

- Added administrator doctor-profile creation/editing and immutable historical clinician ownership. Profile assignment, approval and availability remain separate booking gates.
- Added encrypted allergies/history, consent-based record sharing and revocation, consultation history/summaries and independently versioned encounter notes. Browser tests save/reload health history, read a shared report as the treating doctor, save notes and revoke sharing.
- Implemented the original assignment API aliases, including hold/confirm and consult token routes. See ROUTES.md for the current route inventory.
- Video tests cover local two-party synthetic-media calls, files/chat, consultation completion, page reload, transport reconnect, denied-permission retry, duplicate-tab handling and camera teardown on logout. Short-lived room tokens, renewal and payload/flood limits protect signalling.
- Added verified-phone SMS preferences, expiring one-time codes, attempt/rate limits and opt-in reminders. Four isolated SMS backend tests and reminder tests use injected senders; external delivery remains unverified. Email/SMS acknowledgment is tracked per channel to avoid repeating an acknowledged channel when another fails.
- Optional PKCS#12 PDF signing passes independent digest/RSA verification and tamper rejection tests using an ephemeral test certificate. No production certificate is installed; this does not establish certificate-chain trust or certified clinician identity.
- Replaced invented landing-page live metrics with appointment-focused content and quieter cards. Desktop (1440 px) and mobile (390 px) screenshots were visually inspected with no visible clipping.
- Rechecked the live Atlas `nexora` connection and all three demo roles: password login, workspace access, logout and revoked-session rejection passed. Google client configuration is present, but real Google consent remains unverified.
- Prepared an opt-in private-repository encrypted backup workflow; it has not been enabled or run against Atlas. Deployment has not been published.

The user explicitly chose **local video tests** and **mocked Razorpay gateway tests**. Current local configuration has no TURN, Razorpay test keys, email or SMS provider credentials. These boundaries are not test failures, but their external acceptance checks remain outstanding.
