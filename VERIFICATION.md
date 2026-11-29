# NEXORA Verification

## Submission results — 25 November 2026

- **Build and tests.** ESLint and the production Vite build passed. All **69 backend integration tests** passed against disposable MongoDB replica sets. All **24 Chromium browser tests** passed against the built frontend, including the new stalled-checkout recovery test.
- **Deployed service.** [NEXORA on Vercel](https://nexora-health-iota.vercel.app) and the Render API responded successfully. The API health check pinged Atlas successfully. Patient, doctor and admin demo accounts signed in and opened their workspaces. Real Google sign-in opened the patient dashboard and survived refresh.
- **Scheduling.** Deployed tests covered matching availability across patient and doctor views, rescheduling, cancellation releasing the slot and competing bookings where only one patient acquired the slot. The backend suite also tests schedule-edit conflicts, suspension, legacy overlap, buffers and stale revisions.
- **Razorpay Test Mode.** Hosted Netbanking checkout confirmed appointments, cancellation released slots, and Razorpay processed full test refunds. The deployed webhook handled authorization, capture, order payment and refund events. A failed payment confirmed nothing and the other patient booked after expiry. An earlier late capture was routed to refund review without disturbing the replacement booking.
- **Checkout recovery.** The fix is live. On the deployed site, closing checkout and checking status left the original order intact. Reloading showed **Resume checkout** for the same order. The regression test simulates a stalled provider overlay, closes it, reconciles the original order and resumes after reload without creating another order.
- **Video.** Metered TURN passed a relay-only exchange. The project owner confirmed two-way audio and video between a phone on mobile data and a computer on Wi-Fi. Automated browser tests cover chat, file sharing, reload, transport recovery and media teardown with synthetic devices.
- **Clinical workflows.** The deployed patient workspace returned a certificate-signed prescription PDF. An independent check verified its digest and signature using the demo certificate. Integration tests cover encrypted reports, patient consent and revocation, clinician download checks, and audit events.
- **Notifications.** The deployed service delivered an in-app reminder for a synthetic appointment. Live EmailJS delivery still needs configuration and an inbox test. [EmailJS setup](DEPLOYMENT.md#emailjs-appointment-reminders)

## Payment exceptions

- **Late payment on the updated site.** The earlier late Netbanking capture was refunded in full after the replacement booking was confirmed. That run reopened the original Razorpay order outside the website. The updated-site retest verified checkout recovery through **Resume checkout** and stopped before late capture and refund. The full website-only replay remains unverified.
- **Paylater test refund.** Razorpay returned “invalid request sent.” A read-only check still showed a captured test payment, no refunded amount and NEXORA status `reconciliation_required`. Use Test Mode Netbanking for the evaluator demonstration.

See [Razorpay live test evidence](RAZORPAY-LIVE-TEST.md) for the sequence and results.

## Prototype boundaries

- NEXORA stores encrypted uploads in Atlas. Authorized users download through authenticated, audited routes. The assignment describes private object storage with short-lived signed URLs.
- An encrypted Atlas snapshot was restored to an isolated local database. The team chose to omit scheduled backups for the prototype. Retention is documented and reviewed manually.
- Prescription PDFs use a self-signed educational service certificate. This demonstrates signed-document integrity. The deployment is an educational prototype for synthetic records.

## Reproduce the automated checks

```powershell
npm ci
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:browser
```

The browser suite runs against `dist`, so build before running it. Tests use disposable MongoDB instances and simulated external providers. See [Deployment](DEPLOYMENT.md), [Requirements review](REQUIREMENTS-REVIEW.md), and the [Route inventory](ROUTES.md).
