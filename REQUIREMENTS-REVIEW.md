# Requirements review — 20 November 2026

Source: `C:\Users\HP\Downloads\Project 17 - Telemedicine & Doctor Appointment Platform with Video Consults.docx.pdf` (all three pages reviewed). This is a comparison with the supplied assignment, not a claim of healthcare compliance.

| Assignment requirement | Implementation and verification boundary |
| --- | --- |
| Patient/doctor/admin access | Server-enforced roles, patient-first self-registration and Google registration. Admin role changes assign a doctor profile and revoke prior sessions. Real Google consent still needs an authorized-origin/account check; mocked verification is not real consent. |
| Doctor discovery | Approved, assigned doctor directory; specialty, city/facility, language, fee, rating, and next-available filters. Removed simulated voice/rapid-triage controls and invented specialist counts. Catalog qualifications and ratings remain seeded demonstration data. |
| Time-zone-safe availability and double-booking prevention | IST schedules and UTC timestamps. Transactional overlap protection, versioned rescheduling, 30/60-minute duration, 0/30-minute buffers and leave dates are implemented and tested. Existing visits and buffers cannot be invalidated by schedule edits. |
| Booking, rescheduling, cancellation | Real persisted appointments; current-version reschedule and explicit join/completion windows. Razorpay TEST hold/order/capture verification, idempotent callbacks/webhooks, expiry, cancellation, refund review and reconciliation are implemented. Provider responses were mocked; actual test-account checkout remains to be verified. |
| Video, waiting room and chat | Authenticated WebRTC signalling, two-party rooms, chat persistence, time-window checks and session termination. Local synthetic-media tests are available. Encrypted consultation file sharing and authenticated downloads are implemented, uploads limited to participants within the consultation window; completed consultation attachments remain available to their authorized participants. |
| Prescriptions and records | Encrypted records, private downloads and generated prescription PDFs. Clinic-managed medicine catalog and authenticated HMAC record-integrity verification are implemented. Optional PKCS#12 document signing is implemented and cryptographically tested; no trusted clinician certificate is configured. Patient allergies/history and explicit record sharing/revocation are implemented. Pharmacy transmission remains external. |
| Notifications and doctor dashboard | In-app notifications and appointment/prescription history. SMTP password recovery is configurable. Durable in-app/optional email reminder jobs, user preferences and test payment ledger are implemented. Worker retries and stale-appointment suppression are tested. Optional Twilio SMS includes phone verification and explicit opt-in; provider delivery is mocked in tests. Provider credentials and an awake worker are required for timed delivery. |
| Encryption, access auditing and isolation rubric | Encrypted clinical fields, role/ownership checks and access audit events are implemented and covered by backend integration tests. These tests do not establish legal compliance or assess an external hosting account's configuration. |
| Deployment rubric | Free Render deployment files prepared. Assignment specifically requires an actual live consultation between two devices on different networks to prove TURN relay. This has not been verified; local fake-media tests do not satisfy that rubric. |
| Retention, backups and private file storage | Files encrypted in MongoDB with authenticated access. Encrypted snapshot export and restore into a separate empty database pass an isolated recovery test. Retention is report-only; no automatic clinical deletion. An opt-in private-repository encrypted backup workflow is prepared; enabling it, external recovery drills and TURN/email configuration remain deployment tasks. |

## Verification and remaining checks

- Passed: backend suite including concurrent scheduling, role changes and signalling revocation (see current totals in VERIFICATION.md).
- Passed: browser suite including `tests/browser/frontend-review.spec.js` (see current totals in VERIFICATION.md): actual directory counts, filters, repeated search, unknown/empty doctor directory, admin promotion/demotion and session revocation.
- Mocked Razorpay provider integration and browser checkout flows passed; actual Test-mode account checkout/webhooks/refund still require configuration.
- Real Google consent from each configured deployment origin.
- Live HTTPS two-device call on different networks with TURN configured.

Do not report the entire assignment complete while the unimplemented or externally unverified items above remain. AI triage, pharmacy integration and laboratory booking are listed as stretch goals in the assignment and are not represented as working controls.
