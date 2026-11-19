# Route inventory

Generated from route declarations on 20 November 2026. Authentication and ownership checks apply server-side; this list is an inventory, not a claim that every permutation was browser-tested.

## Frontend

- `/`
- `/auth/sign-in`
- `/auth/register`
- `/auth/forgot-password`
- `/auth/reset-password`
- `/patient`
- `/patient/dashboard`
- `/patient/discover`
- `/patient/doctors/:doctorId`
- `/patient/booking/:doctorId`
- `/patient/payment`
- `/patient/booking-confirmation/:appointmentId`
- `/patient/appointments`
- `/patient/appointments/:appointmentId`
- `/patient/consultations`
- `/patient/waiting-room`
- `/patient/waiting-room/:appointmentId`
- `/patient/consultation/:appointmentId`
- `/patient/consultation-summary/:appointmentId`
- `/patient/prescriptions`
- `/patient/prescriptions/:prescriptionId`
- `/patient/records`
- `/patient/records/:recordId`
- `/patient/settings`
- `/patient/notifications`
- `/doctor`
- `/doctor/dashboard`
- `/doctor/availability`
- `/doctor/appointments`
- `/doctor/consultation/:queueId`
- `/doctor/prescriptions/new`
- `/doctor/patients`
- `/doctor/earnings`
- `/doctor/analytics`
- `/doctor/messages`
- `/doctor/consultation-summary/:appointmentId`
- `/doctor/notifications`
- `/doctor/settings`
- `/admin`
- `/admin/dashboard`
- `/admin/verification`
- `/admin/users`
- `/admin/audit-logs`
- `/admin/medicines`
- `/admin/payments`
- `/admin/telemetry`
- `/admin/access-control`
- `/admin/notifications`
- `/admin/settings`
- `*`

## API

Canonical API routes are versioned. The assignment aliases `/api/doctors`, `/api/appointments`, `/api/consults`, `/api/prescriptions` and `/api/records` map to their `/api/v1` equivalents. Hold/confirm aliases use the payment verification flow; they do not bypass capture verification.

- `POST /api/v1/appointments/hold` — app.js
- `POST /api/v1/appointments/:id/confirm` — app.js
- `GET /api/health` — app.js
- `GET /api/v1/config` — app.js
- `POST /api/v1/auth/register` — app.js
- `POST /api/v1/auth/login` — app.js
- `POST /api/v1/auth/google` — app.js
- `POST /api/v1/auth/link-google` — app.js
- `GET /api/v1/auth/me` — app.js
- `POST /api/v1/auth/logout` — app.js
- `POST /api/v1/auth/forgot-password` — app.js
- `POST /api/v1/auth/reset-password` — app.js
- `GET /api/v1/doctors` — app.js
- `GET /api/v1/doctors/:id/slots` — app.js
- `GET /api/v1/workspace` — app.js
- `POST /api/v1/appointments` — app.js
- `PATCH /api/v1/appointments/:id/:action` — app.js
- `PUT /api/v1/availability` — app.js
- `POST /api/v1/prescriptions` — app.js
- `PUT /api/v1/appointments/:id/notes` — app.js
- `POST /api/v1/records` — app.js
- `GET /api/v1/records/me` — app.js
- `PATCH /api/v1/records/:id/sharing` — app.js
- `GET /api/v1/records/:id/file` — app.js
- `GET /api/v1/:kind/:id/pdf` — app.js
- `PATCH /api/v1/notifications/:id` — app.js
- `PUT /api/v1/profile` — app.js
- `POST /api/v1/admin/users` — app.js
- `PATCH /api/v1/admin/users/:id` — app.js
- `PATCH /api/v1/admin/doctors/:id` — app.js
- `GET /api/v1/consults/:id` — app.js
- `POST /api/v1/consults/:id/token` — app.js
- `GET /api/v1/consults/:id/summary` — app.js
- `GET /api/v1/doctor/patients/:id` — app.js
- `GET /api/v1/consults/:id/files` — clinical-features.js
- `POST /api/v1/consults/:id/files` — clinical-features.js
- `GET /api/v1/consults/:id/files/:fileId` — clinical-features.js
- `GET /api/v1/prescriptions/:id/verify` — clinical-features.js
- `GET /api/v1/notification-preferences` — clinical-features.js
- `PUT /api/v1/notification-preferences` — clinical-features.js
- `POST /api/v1/admin/doctors` — doctor-profiles.js
- `PUT /api/v1/admin/doctors/:id` — doctor-profiles.js
- `GET /api/v1/medicines` — medicines.js
- `POST /api/v1/medicines` — medicines.js
- `PATCH /api/v1/medicines/:id` — medicines.js
- `POST /api/v1/payments/orders` — payments.js
- `GET /api/v1/payments/:id` — payments.js
- `POST /api/v1/payments/:id/verify` — payments.js
- `POST /api/v1/payments/:id/reconcile` — payments.js
- `GET /api/v1/admin/payments` — payments.js
- `GET /api/v1/doctor/earnings` — payments.js
- `POST /api/v1/admin/payments/:id/reconcile` — payments.js
- `POST /api/v1/admin/payments/:id/refund` — payments.js
- `POST /api/v1/payments/webhook/razorpay` — payments.js
- `GET /api/v1/sms/preferences` — sms.js
- `POST /api/v1/sms/challenge` — sms.js
- `POST /api/v1/sms/verify` — sms.js
- `PUT /api/v1/sms/preferences` — sms.js

Dynamic `:action` appointment operations validate their action and status. Dynamic `:kind` PDF routes accept only supported clinical document kinds. Unknown resources return errors rather than fabricated content.

## Realtime

Socket.IO carries authenticated room join/renew/leave, bounded offer/answer/ICE signalling, participant presence and persisted consultation chat. REST issues short-lived room tokens. Logout, role changes, appointment state changes and room expiry revoke access.
