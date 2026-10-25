# NEXORA HEALTH structure

## Top level

```text
bee/
├─ index.html
├─ package.json
├─ vite.config.js
├─ tailwind.config.js
├─ postcss.config.js
├─ eslint.config.js
├─ readme.md
├─ structure.md
├─ explanation.md
├─ tasks.md
├─ src/
└─ stitch/
```

`stitch/` is the supplied Stitch design/reference collection. It stays separate from runtime code so design exports can be compared without coupling the app to static HTML.

## Runtime source

```text
src/
├─ App.jsx
├─ main.jsx
├─ index.css
├─ routes/
│  └─ AppRoutes.jsx
├─ context/
│  └─ NexoraContext.jsx
├─ data/
│  ├─ mockData.js
│  └─ authData.js
├─ hooks/
│  └─ useMediaPermissions.js
├─ utils/
│  ├─ cn.js
│  └─ formatters.js
├─ services/
│  └─ api.js
├─ components/
│  ├─ ui/
│  │  └─ index.jsx
│  ├─ common/
│  │  └─ PortalPrimitives.jsx
│  └─ layout/
│     └─ PortalLayout.jsx
└─ pages/
   ├─ public/
   │  └─ LandingPage.jsx
   ├─ auth/
   │  └─ AuthPages.jsx
   ├─ patient/
   │  ├─ PatientDashboardPage.jsx
   │  ├─ DoctorDiscoveryPage.jsx
   │  ├─ BookingPages.jsx
   │  ├─ PatientCarePages.jsx
   │  └─ PatientRecordsPages.jsx
    ├─ doctor/
    │  ├─ DoctorPages.jsx
    │  └─ DoctorDashboardFixedPage.jsx
   └─ admin/
       └─ AdminPages.jsx
```

The root-level `test-pass.md` contains only synthetic demo credentials for the one-portal role-based sign-in.

## Responsibilities

### Application shell

- `App.jsx` composes the provider and router.
- `main.jsx` mounts the app and imports the global stylesheet.
- `AppRoutes.jsx` is the central route map. It keeps public/auth routes separate from the role-specific portal shell.
- `PortalLayout.jsx` owns the responsive role-specific sidebar, desktop top bar, mobile bottom navigation, demo status banner, and `Outlet` content area. `RoleGuard` in `AppRoutes.jsx` controls access based on the authenticated ID role.

### Shared state and data

- `data/mockData.js` is the only source of demonstration doctors, appointments, records, prescriptions, notifications, queue rows, users, audit logs, availability, and patient profile data.
- `context/NexoraContext.jsx` owns the in-memory role, selected doctor, booking draft, appointments, notifications, prescriptions, availability, and demo feedback state.
- The context exposes actions such as `selectDoctor`, `updateBooking`, `createBooking`, `cancelAppointment`, `rescheduleAppointment`, `markNotificationRead`, `addPrescription`, and `toggleAvailability`.

### Reusable UI

- `components/ui/index.jsx` contains buttons, cards, badges, avatars, fields, textareas, headings, stat cards, empty states, dialogs, alerts, and progress bars.
- `components/common/PortalPrimitives.jsx` contains page headers, breadcrumbs, doctor cards, appointment cards, stepper, clinical status, quick links, telemetry waveform, metric rows, timeline, and record list items.

### Feature pages

Page modules are grouped by the product role/feature rather than placing the entire experience in `App.jsx`. The page modules intentionally share the same primitives while preserving distinct patient, doctor, and admin workflows.
