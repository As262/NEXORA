# NEXORA Requirements Review

Reviewed against the three-page Project 17 assignment, Telemedicine and Doctor Appointment Platform with Video Consults. Current through 25 November 2026.

| Assignment area | Implementation and evidence |
| --- | --- |
| Patient, doctor and admin access | Server-enforced roles, patient-first registration, Google sign-in and admin-managed role changes with session revocation. The three demo roles opened their deployed workspaces. Real Google sign-in opened the patient dashboard. |
| Doctor discovery | Approved assigned profiles with specialty, city/facility, language, fee, rating and next-available filters. Catalog qualifications and ratings use synthetic demo data. |
| Scheduling and double-booking prevention | Recurring IST availability and UTC timestamps, transaction-protected overlaps, versioned rescheduling, slot duration, buffer and leave rules. Live booking, rescheduling and cancellation were verified. Backend tests cover cross-operation conflicts. |
| Payments | Razorpay Test Mode Netbanking confirmed deployed bookings. The deployed webhook and full Netbanking refunds passed. Test failures and expired holds leave the slot available to another patient. The deployed checkout recovery fix preserves the order across reload. See the [payment evidence and exceptions](RAZORPAY-LIVE-TEST.md). |
| Video, waiting room, chat and file sharing | Authenticated WebRTC and Socket.IO, time-limited participant access, chat and encrypted file sharing. A live call worked across Wi-Fi and mobile data. Automated browser tests cover chat, attachment exchange and reconnect with synthetic media. |
| Prescriptions and health records | Medicine catalog, clinical history, allergies, encrypted uploads, explicit consent and revocation, and private downloads. A deployed prescription PDF was verified with the educational service certificate. |
| Dashboard and notifications | Doctor appointment history and test payment ledger, patient in-app notifications and reminders. The hosted in-app reminder passed. EmailJS appointment reminders require backend configuration and a live delivery check. |
| Encryption, record access and auditing | Encrypted clinical fields, role and ownership checks, and audited document access. Automated tests cover patient isolation, unauthorized downloads and sharing revocation. |
| Deployment | The [live Vercel frontend](https://nexora-health-iota.vercel.app) proxies to Render with MongoDB Atlas. Metered TURN passed a relay-only exchange and the project owner confirmed a live call across different networks. |
| Retention, backups and storage | Documented manual retention review and an isolated encrypted snapshot restore. The team omitted scheduled backups for the prototype. Encrypted Atlas storage and audited authenticated downloads implement the file vault. The deployment blueprint describes a private bucket with expiring signed URLs. |

The submission regression run passed **69 backend tests, 24 Chromium tests, lint, and the production build**. [Verification and reproduction steps](VERIFICATION.md)

Pharmacy integration, AI symptom triage, laboratory booking, and expanded audit reporting are assignment stretch goals. This deployment is an educational prototype using synthetic data.
