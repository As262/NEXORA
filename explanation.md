# NEXORA HEALTH implementation explanation

## What was used

### React and routing

- React functional components and hooks are used throughout.
- `react-router-dom` provides public, auth, patient, doctor, and admin navigation.
- `PortalLayout` gives each role a separate sidebar and mobile navigation model while reusing the same global design language.
- Route parameters (`:doctorId`, `:appointmentId`, `:recordId`, `:prescriptionId`, and `:queueId`) make the detail pages reusable instead of hard-coding one screen.

### Forms and validation

- React Hook Form manages sign-in, registration, recovery, reset-password, booking intake, payment, and prescription authoring forms.
- Zod schemas validate email formats, password length, matching reset passwords, required consent, booking reasons, billing ZIP codes, and prescription fields.
- Password inputs use a visibility toggle. Password values remain in component memory only and are never persisted.

### State and data

- `NexoraContext` is the shared client state layer. It avoids prop drilling for the selected doctor, booking wizard draft, in-memory appointments, notification read state, prescriptions, doctor availability, and role selection.
- `mockData.js` centralizes demonstration data so components do not scatter large object literals through JSX.
- `services/api.js` provides `requestJson`, `getJson`, and `postJson` wrappers around the browser `fetch` API for the future backend integration. The demo deliberately does not call them because there is no backend yet.
- `authData.js` contains three separate synthetic stores: patient accounts, doctor accounts, and admin accounts. `identifyRoleFromId()` reads the `NX-PAT`, `NX-DOC`, or `NX-ADM` prefix before `authenticate()` checks only the matching store.
- `useMediaPermissions.js` requests camera and microphone access through `navigator.mediaDevices.getUserMedia`, surfaces denied/not-found/in-use errors, attaches local previews, and stops tracks during cleanup.
- All simulated operations update context state and show a status message. They do not pretend to call a real backend.

### Visual system

- `index.css` defines the dark canvas, font loading, selection, scrollbar, focus-friendly base behavior, and reduced-motion support.
- Tailwind tokens in `tailwind.config.js` map the Stitch colors to `nexora-*` utility classes.
- The UI follows the inspected Stitch references: deep-space canvas, layered surfaces, hairline borders, restrained neon cyan/blue/violet accents, rounded clinical cards, telemetry labels, and operational status pills.
- Images are centralized in doctor mock data and used as professional portrait/clinical imagery in the discovery, profile, dashboard, and call experiences.

## Function inventory

A source scan of the 24 application files counts **108 named functions/components/helpers**. This count includes named React components, context actions, hooks, utility functions, authentication helpers, and API wrapper functions. It does not count anonymous inline JSX callbacks such as `onClick={() => ...}`.

### Entry, routing, and context

| Function | File | Purpose |
| --- | --- | --- |
| `App` | `src/App.jsx` | Composes the provider and browser router. |
| `AppRoutes` | `src/routes/AppRoutes.jsx` | Declares all public, auth, patient, doctor, admin, and fallback routes. |
| `NexoraProvider` | `src/context/NexoraContext.jsx` | Stores and updates shared in-memory client state. |
| `useNexora` | `src/context/NexoraContext.jsx` | Reads the shared NEXORA state and guards provider usage. |
| `useAppointment` | `src/pages/patient/PatientCarePages.jsx` | Resolves an appointment and its doctor for care screens. |
| `requestJson` / `getJson` / `postJson` | `src/services/api.js` | Fetch-based JSON service boundary reserved for the future backend. |

### Layout and navigation functions

| Function | Purpose |
| --- | --- |
| `Logo` | Shared NEXORA brand mark. |
| `RoleGuard` | Redirects unauthenticated users to sign-in and wrong-role users to their own dashboard. |
| `Sidebar` | Renders role-specific desktop/mobile navigation and profile status. |
| `TopBar` | Provides workspace search, notifications, SOS, settings, and identity actions. |
| `MobileBottomNav` | Provides four high-value role-specific mobile destinations. |
| `PortalLayout` | Wraps authenticated demo screens with responsive navigation and status feedback. |
| `MarketingLayout` | Wraps the landing and auth experiences with public navigation/footer. |

### UI component functions

| Function | Purpose |
| --- | --- |
| `Button` | Primary, secondary, ghost, danger, violet, loading, icon, and focus states. |
| `Card` | Glass-like clinical surface with optional hover elevation. |
| `Badge` | Status, verification, semantic tone, and dot indicators. |
| `Avatar` | Image/initials portrait with optional online status. |
| `Field` / `Textarea` | Accessible form inputs with labels, hints, and errors. |
| `SectionHeading` | Reusable title, eyebrow, description, and action layout. |
| `StatCard` | Operational KPI card with icon, tone, detail, and action label. |
| `EmptyState` | Consistent empty/error-adjacent display state. |
| `Modal` | Accessible confirmation and dialog shell. |
| `Alert` | Info, success, and error feedback surface. |
| `ProgressBar` | Capacity and system-health progress indicator. |

### Shared clinical primitives

| Function | Purpose |
| --- | --- |
| `PageHeader` | Page title, description, eyebrow, and action area. |
| `Breadcrumbs` | Route context and detail-page navigation. |
| `DoctorCard` | Reusable discovery/profile card with book and profile actions. |
| `AppointmentCard` | Appointment status, detail, reschedule, and cancellation actions. |
| `Stepper` | Booking/checkout progression with active and completed states. |
| `ClinicalStatus` | Small semantic status pill for care state. |
| `QuickLinks` | Action-oriented navigation card grid. |
| `TelemetryWave` | SVG waveform for telemetry/video/admin views. |
| `MetricRow` | Small clinical metric tile grid. |
| `Timeline` | Record access and event timeline. |
| `RecordListItem` | Record list row linking to record detail. |

### Page functions and behaviors

- **Public/auth:** `LandingPage`, `AuthFrame`, `PasswordField`, `SignInPage`, `RegisterPage`, `ForgotPasswordPage`, and `ResetPasswordPage` deliver the public CTA and validated auth/recovery flow.
- **Patient dashboard/discovery:** `PatientDashboardPage` shows the upcoming consult, countdown, care team, records, and alerts. `DoctorDiscoveryPage` handles search, filters, sort, grid/list mode, specialty browse, reset, and rapid triage.
- **Booking:** `DoctorProfilePage`, `BookingWizardPage`, `PaymentStatusPage`, and `BookingConfirmationPage` preserve booking choices, validate intake/payment, create an in-memory appointment, and navigate to details/waiting room.
- **Patient care:** `AppointmentsPage` handles status tabs and dialogs. `AppointmentDetailsPage` exposes secure-link state and management actions. `ConsultationsPage`, `WaitingRoomPage`, `VideoConsultationPage`, and `ConsultationSummaryPage` implement the complete simulated call journey and mobile-friendly controls.
- **Records and settings:** `MedicalRecordsPage`, `RecordDetailPage`, `PrescriptionsPage`, `PrescriptionDetailPage`, `PatientSettingsPage`, and `NotificationsPage` cover browsing, detail views, read states, toggles, devices, profile editing, and refill simulations.
- **Doctor:** `DoctorDashboardPage`, `AvailabilityPage`, `DoctorAppointmentsPage`, `DoctorConsultationPage`, and `DoctorPrescriptionPage` cover the clinician dashboard, roster editing, queue, consultation, and validated prescription signing flow. `DoctorSimplePage` fills connected secondary workspace routes without dead links.
- **Doctor dashboard/meeting fixes:** `DoctorDashboardFixedPage` makes the screenshot actions navigate to real workspace routes and uses a two-column biometric metric layout so labels do not collapse in the narrow right rail. `DoctorConsultationFixedPage` requests browser camera/microphone permission before the clinician room is considered ready.
- **Patient meeting fixes:** `PatientWaitingRoomPage` explicitly requests camera/microphone access before enabling Join consultation. `PatientVideoConsultationPage` attaches the local camera stream to a preview, toggles audio/video tracks, and provides retry/error states.
- **Administrator:** `AdminDashboardPage`, `DoctorVerificationPage`, `UserManagementPage`, `AuditLogsPage`, and `AdminSimplePage` cover system KPIs, verification dossiers, user search, audit filtering, and operational modules.

## Deliberate frontend simulations

- Booking creates an in-memory appointment object.
- Payment validates fields but never calls a payment gateway.
- Waiting room and video consultation request browser camera/microphone permissions and manage local tracks, but they do not establish a real WebRTC session.
- Prescription creation updates the in-memory list; it does not transmit to a pharmacy or EPCS service.
- Record and notification updates are local to the current runtime session.
- The UI uses `Fetch API`-ready boundaries by keeping mock data and UI actions separate; a service module can replace context actions when a backend is introduced.

## Responsive/accessibility choices

- Desktop layouts use a collapsible sidebar; mobile uses a bottom navigation bar.
- Cards and grids shift from multi-column dashboards to readable stacked layouts.
- Tables keep a controlled minimum width inside horizontal scroll containers so the page itself does not create unintended horizontal scrolling.
- Interactive controls use visible focus rings, semantic buttons/labels, and `aria-label` text where icons are the only visible affordance.
- `prefers-reduced-motion` disables long transitions and animations.

## Role-based demo authentication

The app uses one sign-in portal. The ID prefix identifies the workspace, so no separate role selector is needed. Synthetic credentials are documented in `test-pass.md`; passwords are not persisted in browser storage. `RoleGuard` protects each patient, doctor, and administrator route in the demo, while the server-side authorization layer remains future production work. Logout clears the current in-memory user and returns to `/auth/sign-in`.
