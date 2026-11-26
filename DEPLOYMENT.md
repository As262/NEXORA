# Free deployment

Deploy the **backend on Render Free and frontend on Vercel Hobby**, with your existing MongoDB Atlas database. Vercel proxies `/api` and `/socket.io` to Render, keeping session cookies same-origin. Video signalling uses HTTP polling through that proxy; WebRTC carries the media. No secrets belong in Vercel frontend variables. Clinical uploads are encrypted in MongoDB and limited to 2 MB each.

## Split deployment (current setup)

Deployment created on 24 November 2026 under `vermadevansh0001@gmail.com`:

- Frontend: https://nexora-health-iota.vercel.app (Vercel Hobby, Production).
- Backend: https://nexora-api-6qbg.onrender.com (Render Free).
- Render service: `srv-dc2qcdl9fdbs738ehi8g`.
- Vercel project: `nexora-health`, scope `devanshverma21s-projects`.
- Render automatic deployment is off; Vercel was deployed via CLI and is not Git-linked. Pushes alone do not publish updates.
- The hosted reminder worker can deliver in-app notices while Render is awake. Configure and verify the external email and SMS providers before claiming external delivery.
- Add `https://nexora-health-iota.vercel.app` to Google OAuth authorized JavaScript origins.
- Razorpay TEST webhook URL: `https://nexora-api-6qbg.onrender.com/api/v1/payments/webhook/razorpay`. Configure the secret already stored in the backend environment and subscribe to payment/order/refund events handled by `server/payments.js`.
- Hosted Google sign-in and session persistence, Razorpay Test Mode webhook delivery, and a two-device video call across Wi-Fi and mobile data were verified. See VERIFICATION.md for the acceptance checks.

1. Use the inner repository at `D:\Nexora\NEXORA`, remote `As262/NEXORA`. Render: Node 22, Free web service, empty root directory, build `npm ci --omit=dev`, start `npm start`, health `/api/health`.
2. Configure the server environment from `render.yaml`. Preserve the existing encryption key and database name; use a separate deployment JWT secret. Keep `SEED_DEMO=false` and `PAYMENT_MODE=razorpay_test`.
3. Once Render assigns its actual HTTPS URL, run `node scripts/configure-vercel.mjs https://YOUR-SERVICE.onrender.com`. This creates `vercel.json` with API/signalling rewrites, SPA fallback, private-response no-cache headers and polling transport. Commit that file before importing the frontend repository on Vercel.
4. Vercel: Vite, Node 22, build `npm run build`, output `dist`. Leave `VITE_API_BASE_URL` and `VITE_SOCKET_URL` unset. Do not import the backend `.env` into Vercel. The generated configuration sets `VITE_SOCKET_TRANSPORT=polling`.
5. Set Render `FRONTEND_ORIGIN` to the exact stable Vercel HTTPS origin (no trailing slash). Add the same origin to Google OAuth authorized JavaScript origins. Arbitrary preview domains are intentionally not allowed.
6. Add Render outbound IP ranges to Atlas Network Access if required. Set Razorpay TEST webhook to the Render URL plus `/api/v1/payments/webhook/razorpay`, using the matching backend secret.
7. Verify login/reload/logout, all role workflows, Netbanking payment/refund and webhook delivery on the deployed site. Test a two-device video call; local polling tests do not verify the hosted proxy or TURN connectivity.

Production rejects the three publicly documented demo passwords. Local demo login remains unchanged. Establish a private administrator using `scripts/create-admin.mjs` before managing roles on the public site.

The older combined-host instructions below remain an alternative; their frontend build command is only needed if Express also serves the website.

## Check MongoDB first

In `NEXORA/.env`:

```dotenv
MONGODB_URI=mongodb+srv://DATABASE_USER:URL_ENCODED_PASSWORD@YOUR_ATLAS_HOST/nexora?retryWrites=true&w=majority
MONGODB_DB_NAME=nexora
```

Copy the exact hostname from Atlas → Connect → Drivers. Use an Atlas **Database Access** user, not your Atlas website login. Replace all placeholders. URL-encode password characters such as `@` (`%40`), `#` (`%23`), `/` (`%2F`) and `:` (`%3A`). Allow your current IP in Atlas Network Access, and grant the database user read/write access to `nexora`.

```powershell
cd D:\Nexora\NEXORA
npm ci
npm run db:check
npm run dev:full
```

Open http://localhost:5173. `db:check` only pings MongoDB and lists collection names; it never prints credentials. Startup creates collections and indexes automatically. The empty `nexora` collection shown in Atlas is harmless; the app uses `users`, `doctors`, `appointments`, `records`, `prescriptions`, `sessions`, `notifications`, `messages`, `auditLogs` and `resetTokens`.

## Render setup

1. Push the completed `D:\Nexora\NEXORA` repository to GitHub, keeping `.env` excluded. The Blueprint is `render.yaml` at that repository root. There is also an outer Git repository at `D:\Nexora`; use the inner repository linked to `As262/NEXORA`.
2. Open https://dashboard.render.com/select-repo?type=blueprint and select `As262/NEXORA`.
3. Use the **Free** plan. Leave Root Directory empty (the application is at the GitHub repository root). The Blueprint uses build command `npm ci --include=dev && npm run build`, start command `npm start`, and health path `/api/health`.
4. Enter `MONGODB_URI`, `GOOGLE_CLIENT_ID`, `ENCRYPTION_KEY`, and `FRONTEND_ORIGIN`. The origin is the full deployed HTTPS origin without a trailing slash, such as `https://nexora-health.onrender.com`.
5. Keep the **same ENCRYPTION_KEY as local** when using the same database. Changing it makes existing encrypted records unreadable. Back it up privately. Render generates a separate JWT secret.
6. Add the Render service's outbound addresses to Atlas Network Access. These are shown in the service dashboard. Keep the database user restricted to the application database.
7. Deploy and verify `/api/health` reports `database: mongodb`. Do not define `VITE_API_BASE_URL` or `VITE_SOCKET_URL` for this single-domain setup.

The app must retain its encryption key across restarts and deployments. Free Render disks are ephemeral; all persistent application data is in MongoDB. Free Render services sleep after 15 minutes without inbound traffic and can take about a minute to wake. Atlas Free has limited storage and no built-in automated backups. This setup is for an educational demonstration, not a certified clinical service.

## Roles and the existing credentials

For the initial educational demo only, set `SEED_DEMO=true` and restart once. It creates the existing accounts from `test-pass.md`, hashes their passwords, and loads synthetic clinical records. Seeding is idempotent. Set it back to `false` afterward; this stops further seeding but **does not remove the demo accounts**. Before sharing a public URL, sign in as admin and disable the publicly documented patient/doctor accounts. To retire the demo admin, use a private database administration workflow after establishing your own administrator account. Do not leave public demo credentials enabled for private data.

For a private administrator, add `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` (at least 12 characters) to your private `.env`, then run `node scripts/create-admin.mjs`. It creates a new administrator without changing existing accounts. Remove `ADMIN_PASSWORD` from the file afterward. Administrator accounts cannot be modified through User Management. Retire the seeded administrator through your private database administration workflow after verifying your private administrator can sign in.

Public signup and new Google signup always create patients. Administrators can use User Management → Change role to assign a patient to an unclaimed doctor profile or restore a doctor to patient access. Resolve upcoming appointments before changing roles. Access changes revoke existing sessions. Login forms cannot elevate roles.

## Scheduling consistency

Scheduling writes require a MongoDB replica set, provided by Atlas and the disposable local test/demo setup. A standalone MongoDB process is not supported. MongoDB transactions coordinate booking, rescheduling, availability and doctor access changes across server instances. Unique doctor/patient slot indexes and interval-overlap checks prevent conflicting bookings.

Schedules use Asia/Kolkata with 30/60-minute consultations and 0/30-minute doctor buffers on :00/:30 boundaries, stored as UTC instants. Doctor leave dates are supported. Availability edits cannot remove upcoming bookings. Reschedules require the appointment version to reject stale edits. The frontend refreshes after conflicts and periodically while visible.

Only approved profiles assigned to enabled doctor accounts accept bookings. Video rooms open 15 minutes before the start and close 30 minutes after the end. In-person appointments cannot join video; completion requires the scheduled start to have passed.

If the new patient-slot index finds existing conflicting active bookings, startup reports an error. Resolve those conflicts explicitly before retrying; startup does not delete appointments to make the index succeed.

## Google login/signup

In Google Auth Platform create/configure a **Web application** OAuth client. Add these **Authorized JavaScript origins**:

- `http://localhost`
- `http://localhost:5173`
- Your deployed HTTPS origin

Set its client ID in the server's `GOOGLE_CLIENT_ID`. The frontend fetches it from `/api/v1/config`; no Google client secret is needed for this ID-token flow. Configure the consent screen and test users while the OAuth app is in Testing. New users become patients. Existing password accounts must first sign in and link their matching Google email from Profile & account; their doctor/admin role stays unchanged. A Google email different from the account email cannot be linked.

## Optional email and TURN

- Password recovery sends a real message only when `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` are configured. A free SMTP allowance can be used; check provider limits. Without SMTP the UI reports recovery is unavailable.
- Video uses native WebRTC and Socket.IO. The hosted demo uses the Metered Standard relay through `TURN_URL`, `TURN_USERNAME`, and `TURN_CREDENTIAL`. Enter raw comma-separated URLs in Render. Cloudflare Realtime is also supported with `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN`, which stay on the server and generate expiring relay credentials per room access.
- Checkout defaults to **Razorpay test mode**, with verified captured payments and expiring slot holds. Configure its test keys and webhook secret; see PAYMENTS-AND-OPERATIONS.md. Optional verified-phone SMS reminders and certificate-based PDF signing are available as described below. Pharmacy transmission and certified EPCS remain outside this implementation.

## Validation

```powershell
npm test
npm run build
npm run test:browser
```

Backend tests and browser tests use isolated real MongoDB processes, never your Atlas data. Install the browser once with `npx playwright install chromium`. Browser checks cover the three roles, reload/session persistence, forbidden-role redirects, signup, booking with chosen slot, rescheduling, cancellation, profile changes and mobile layout. Google cryptographic verification is exercised through an injected verifier in backend tests; actual Google consent and a two-device cross-network video call must be checked using the deployed origin and configured accounts.

Official references: [Render Free](https://render.com/docs/free), [Atlas connection troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/), [Google web client setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

See [PAYMENTS-AND-OPERATIONS.md](PAYMENTS-AND-OPERATIONS.md) for Razorpay test setup, reminders, signature keys and backup/restore. The awake server runs the reminder worker every minute; set REMINDERS_ENABLED=false to disable its loop. A sleeping free instance cannot guarantee reminder timing.

Render Free blocks common SMTP ports. Configure RESEND_API_KEY and authorized EMAIL_FROM for the implemented HTTPS mail adapter, or use SMTP only on a host permitting it. See the provider links and setup in PAYMENTS-AND-OPERATIONS.md.

## Optional SMS, PDF signing and backups

Use Node.js 22 or later. SMS is disabled by default. To enable the Twilio adapter, set `SMS_ENABLED=true`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM`. Patients must verify their E.164 phone number with a short-lived code, then explicitly enable reminders in Settings. Verification has per-user, per-number and global limits. Provider charges or trial restrictions may apply; SMS is not an unlimited free service. Automated tests use an injected sender and send no real messages.

For prototype phone verification, open **Identity → Verify → Try out Verify** in the Twilio Console and copy the `VA…` Service SID from the trial API example. The destination phone must already be verified in Twilio and satisfy the trial's destination restrictions. In the Render API service, set `SMS_ENABLED=true`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID`. Save and deploy. Leave `TWILIO_FROM` unset for a verification-only deployment. A separately configured Messaging sender is required for appointment reminder delivery.

In the live patient workspace, open **Settings → SMS reminders**, enter the verified destination in international format, consent to the message and select **Send verification code**. Enter the code directly in Nexora and look for **Phone verified**. The Twilio Console's Verify Logs show the corresponding verification result. [Twilio Verify trial](https://www.twilio.com/docs/usage/trials/try-out-verify)

For cryptographically signed prescription PDFs, provide your own PKCS#12 certificate as `PDF_SIGNING_P12_BASE64` and its `PDF_SIGNING_P12_PASSWORD`. Missing configuration produces an explicitly unsigned PDF; invalid or expired configured credentials fail closed. The signature proves document integrity with the configured certificate, not clinician certification, certificate-chain trust or EPCS compliance. Record HMAC verification remains separate.

The optional `.github/workflows/backup.yml` exports encrypted snapshots daily and retains artifacts for 14 days only in a **private repository**, when repository variable `BACKUPS_ENABLED=true` is set. Supply Actions secrets `MONGODB_URI` and `BACKUP_KEY`. The workflow has not been enabled or run against the live database. Protect the encryption and backup keys separately and periodically restore into an empty test database. Public repositories intentionally skip this workflow.

Admin → Doctor verification now creates and edits clinician profiles. Assign an enabled account, approve the profile and configure availability before accepting bookings. Historical ownership is retained so a former clinician identity cannot be reassigned to an unrelated account. Patients manage allergies/history in Settings and consent to specific record sharing in Records.
