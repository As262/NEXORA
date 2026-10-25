# NEXORA HEALTH frontend

NEXORA HEALTH is a responsive React + Vite frontend simulation for a futuristic telemedicine and doctor appointment platform. It follows the supplied Stitch design references in `stitch/`, including the dark clinical canvas, calibrated cyan/blue/violet accents, Manrope + Hanken Grotesk typography, glass-like surfaces, clinical telemetry states, and role-specific workspaces.

> **Important:** this is a frontend-only demonstration. Authentication, payments, booking, prescriptions, video calls, telemetry, and record access are simulated in memory. No passwords or sensitive health data are written to localStorage or sent to a backend.

## Current baseline

The repository started with the Stitch reference folder and no existing React application, `package.json`, or TypeScript source. The reference assets were inspected before implementation:

- `stitch/stitch_nexora_health_telemedicine_platform (1)/.../nexora_health/DESIGN.md`
- `stitch/stitch_nexora_health_telemedicine_platform/.../doctor_discovery/code.html`
- `stitch/stitch_nexora_health_telemedicine_platform/.../patient_dashboard/code.html`
- `stitch/stitch_nexora_health_telemedicine_platform/.../appointment_booking_wizard/code.html`
- the supplied Stitch screenshots for patient, doctor, booking, and administrator experiences

The Stitch folder is preserved as design source material; it is not imported as runtime application code.

## Technology

- React 19 with JSX
- Vite 7
- Tailwind CSS 3
- React Router DOM 7
- Lucide React
- React Hook Form
- Zod + `@hookform/resolvers`
- Context API and React hooks for in-memory demo state
- Fetch-ready service boundary can be added later without changing the page contracts

There are **no TypeScript files or TypeScript configuration files** in the new application. Components use `.jsx` and utilities/data/config use `.js`.

## Run locally

```bash
npm install
npm run dev
```

Open the Vite URL shown in the terminal, normally `http://localhost:5173/`.

Production checks:

```bash
npm run lint
npm run build
npm run preview
```

### Windows / OneDrive install troubleshooting

If npm reports `EBUSY` while removing a nested `node_modules` folder, a running Node/Vite process or OneDrive sync has the directory open. Close the dev server and any editor terminal using the project, pause OneDrive for the project folder if needed, then retry:

```powershell
npm install
```

If npm reports `ECONNRESET`, verify connectivity to the configured registry and retry without changing the project dependencies:

```powershell
npm config get registry
npm ping
npm install
```

The project now pins ESLint 10.13.0 and compatible lint plugins instead of the deprecated ESLint 9 line. ESLint 10 requires Node.js 20.19+, 22.13+, or 24+; check with `node --version` before installing.

## Main journeys

### Patient booking journey

`/` → `/patient/discover` → `/patient/doctors/:doctorId` → `/patient/booking/:doctorId` → `/patient/payment` → `/patient/booking-confirmation/:appointmentId` → `/patient/appointments/:appointmentId` → `/patient/waiting-room/:appointmentId` → `/patient/consultation/:appointmentId` → `/patient/consultation-summary/:appointmentId`

### Patient care workspace

The patient portal also connects dashboards, appointments, notifications, prescriptions, prescription details, medical records, record details, settings, and consultation history through the responsive sidebar and mobile bottom navigation.

### Doctor workspace

`/doctor/dashboard` → `/doctor/availability` → `/doctor/appointments` → `/doctor/consultation/:queueId` → `/doctor/prescriptions/new`

### Administrator workspace

`/admin/dashboard` → `/admin/verification` → `/admin/users` → `/admin/audit-logs`

## Demo behavior

- Search, specialty, availability, rating, sorting, and grid/list controls work in doctor discovery.
- Booking preserves specialist, modality, date, time, clinical reason, intake notes, telemetry preference, and coverage selection through the multi-step flow.
- Payment validates a simulated method, billing ZIP, and consent before creating an in-memory appointment.
- Appointment list tabs, reschedule, cancellation confirmation dialogs, waiting-room pre-flight checks, call controls, and consultation summary navigation are connected.
- Notification read states, medical-record filters/details, prescription views/refill simulations, patient settings, doctor availability toggles, clinician queue actions, prescription creation, verification review, user search, and audit-log filtering are interactive.
- Responsive behavior adapts navigation, grids, tables, calendars, forms, video controls, and cards for mobile, tablet, and desktop widths.

## Documentation

- [`structure.md`](./structure.md) — folder and module map
- [`explanation.md`](./explanation.md) — function inventory, state flow, dependencies, design system, and screen behavior
- [`tasks.md`](./tasks.md) — implementation phases, completion status, checks, and remaining integration work
