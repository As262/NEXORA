# Razorpay test payments and operations

The application defaults to `PAYMENT_MODE=razorpay_test`. Missing test keys disable checkout with an explanatory message. `PAYMENT_MODE=demo` is reserved for the explicitly requested disposable demo and existing test fixtures; it bypasses the gateway and is not a payment test.

## Configure a test gateway

The deployed Test Mode gateway passed Netbanking capture, webhook delivery and full refund. See [deployed payment evidence](RAZORPAY-LIVE-TEST.md) for results and exceptions. Use these steps when setting up a separate environment.

1. In Razorpay Test mode, generate API keys. Put `RAZORPAY_KEY_ID` (`rzp_test_…`) and `RAZORPAY_KEY_SECRET` in the private `.env`. Live keys are rejected. Restart the backend after editing environment variables.
2. `RAZORPAY_WEBHOOK_SECRET` is a separate private value, generated locally. Copy that value into the Test-mode webhook configuration. Do not reuse the API secret.
3. Set the public HTTPS webhook URL to `/api/v1/payments/webhook/razorpay` on your deployment. Subscribe to `payment.captured`, `payment.authorized`, `order.paid`, `refund.processed` and `refund.failed`. A localhost URL cannot receive provider webhooks.
4. Configure payment capture in Razorpay Test mode. An authorized but uncaptured payment does not confirm a booking.
5. Test checkout success, failure, dismissal, retry, expiry and refund using Razorpay's supported test instruments. Verify the captured/refunded state in both the dashboard and the app.

Official references: [Standard Checkout integration](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/), [webhook validation and testing](https://razorpay.com/docs/webhooks/validate-test/), [normal refunds](https://razorpay.com/docs/api/refunds/create-normal/).

## Booking and payment rules

- The server computes fees from the clinician's `feeInr` value and stores payment amounts as integer paise. Seed catalog price numbers become intentional INR test fees; this is not a USD-to-INR conversion. Review clinic fees before any future live-money project.
- Checkout holds both the clinician's time, including its buffer, and the patient's consultation time for up to ten minutes, ending sooner if the appointment starts. MongoDB transactions serialize conflicting schedule changes.
- A repeated request identifier cannot create another booking or change the booking details. Checkout stores the non-secret payment reference, request ID and public Razorpay test key ID in account-scoped tab storage. The browser reconciles the order before resuming checkout while its hold is active.
- A callback signature alone is insufficient. The backend also fetches the payment/order and verifies their identity, amount, currency and captured/paid state. Webhooks verify raw-body HMAC signatures and use idempotent state transitions.
- Expired/cancelled holds do not become confirmed when a late payment arrives. Captured money enters refund review instead. A confirmed appointment never expires as a hold.
- Cancellation of a captured test appointment releases its slot and requests refund review. Admins use **Test payments & refunds** to submit a full test refund or reconcile its outcome. Ambiguous submissions are not automatically repeated; inspect the provider dashboard if reconciliation cannot resolve them.
- All doctor payment totals are test-ledger figures, not payouts. The UI states the scope of the returned ledger.

## Reminders and privacy

Reminders use durable MongoDB jobs for upcoming confirmed appointments, deduplicated in-app notices and optional opted-in email. Cancelled, rescheduled or unavailable-clinician jobs are suppressed when rechecked before delivery. SMTP uses bounded connection/socket timeouts. External email is at-least-once: a crash after provider acceptance can still produce a duplicate; a stable Message-ID helps but is not a delivery guarantee.

Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM` privately to enable email. The optional Twilio adapter requires verified patient phone numbers and explicit SMS opt-in. See DEPLOYMENT.md for configuration; actual delivery remains unverified. Free sleeping hosts cannot guarantee exact-time reminders: run the worker from an awake service or an external scheduler with private configuration. Do not expose an unauthenticated HTTP job trigger.

For Render Free, prefer the HTTPS adapter: configure `RESEND_API_KEY` and an authorized `EMAIL_FROM` sender. It takes precedence over SMTP. Render Free blocks outbound ports 25, 465 and 587 ([Render limits](https://render.com/docs/free)). Resend has a free plan with usage limits; sender/domain authorization and account restrictions still apply ([pricing](https://resend.com/pricing), [send-email API](https://resend.com/docs/api-reference/emails/send-email)). The adapter uses a fixed HTTPS endpoint, bounded timeout and stable reminder idempotency keys. Provider tests are mocked; no real email was sent. Keep API keys in server environment variables only.

```powershell
npm run reminders:run
npm run retention:review
```

Retention review reports old delivery jobs only; it deletes nothing. Clinical record deletion requires an explicit reviewed policy and authorization.

The educational deployment is for synthetic care data. At the end of the evaluation, review temporary test accounts, appointments, chats, and uploaded files by their test identifiers. Revoke access first, preserve only the evidence needed for grading, and remove the identified fixtures after the project owner approves. Keep encrypted backup artifacts for at most 14 days for the demo. Review completed, suppressed, and failed reminder jobs after 90 days. Clinical records and audit logs have no automatic deletion rule. A production retention policy requires a separate decision before collecting real patient data.

## Consultation files and prescription integrity

Participants can share bounded PDF/PNG/JPEG attachments during the valid video consultation window. Files are encrypted, downloaded as attachments and limited to twenty files per consultation. A magic-byte check rejects obvious type spoofing but is not antivirus scanning. Uploaded files remain untrusted.

The demo stores encrypted attachments in Atlas and serves them through session-authenticated, audited download routes. This differs from the assignment's private bucket and short-lived signed-URL design.

New prescriptions include a server HMAC integrity signature; authenticated patients and their assigned clinician can verify it. Keep `PRESCRIPTION_SIGNING_KEY` stable and private. An older unsigned prescription is explicitly identified as unsigned. Optional PKCS#12 PDF signing is separately available using PDF_SIGNING_P12_BASE64 and PDF_SIGNING_P12_PASSWORD. Neither an HMAC nor a configured service certificate establishes certified clinician identity, EPCS approval or pharmacy transmission. The clinic-maintained medicine catalog supplies names/strength/forms only; clinicians provide and verify all treatment decisions.

## Encrypted backup and restore drill

Configure a strong independent `BACKUP_KEY` with at least 32 random characters. Never store that key beside the backup. Export is a bounded snapshot for this small educational installation (100 MB application limit); larger datasets need MongoDB Database Tools and a separately reviewed procedure.

```powershell
npm run backup:export -- backups/nexora-2026-11-09.nexora-backup
npm run backup:restore -- backups/nexora-2026-11-09.nexora-backup nexora_restore_drill
```

The export encrypts metadata and records. Authentication sessions/reset tokens are excluded. Restore refuses the original database, a target not named `<name>_restore_<suffix>`, or any non-empty target. It restores document types and application indexes. It never replaces or deletes the live database. If restore fails partway, inspect the separate target; the tool will not erase it to retry.

Back up `ENCRYPTION_KEY`, `PRESCRIPTION_SIGNING_KEY` and the gateway configuration separately. Restored clinical ciphertext still requires its original encryption key. A test against disposable MongoDB proves the tool's round trip; it does not establish that your production backups are scheduled, stored offsite, or recoverable without your keys.
