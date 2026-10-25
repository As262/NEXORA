# NEXORA HEALTH implementation tasks

Updated: October 25, 2026

## Completed

- [x] Inspect the repository baseline and supplied Stitch designs.
- [x] Confirm there were no existing TypeScript files in the new app source.
- [x] Create the Vite + React + JavaScript foundation.
- [x] Add Tailwind CSS, Lucide React, React Router DOM, React Hook Form, Zod, and ESLint.
- [x] Build the NEXORA design tokens, dark clinical grid canvas, typography, surfaces, status colors, focus states, and reduced-motion behavior.
- [x] Create shared UI primitives, layout components, page primitives, centralized mock data, and Context API state.
- [x] Implement landing page and sign-in, registration, forgot-password, and reset-password flows.
- [x] Implement the complete patient discovery → profile → booking → payment → confirmation → appointment → waiting room → consultation → summary journey.
- [x] Implement patient appointments, prescriptions, prescription details, medical records, record details, settings, and notifications.
- [x] Implement doctor dashboard, availability manager, appointment queue, consultation workspace, and prescription creation.
- [x] Implement administrator dashboard, doctor verification, user management, audit logs, and connected secondary admin modules.
- [x] Create `readme.md`, `structure.md`, `explanation.md`, and this `tasks.md`.
- [x] Preserve the supplied `stitch/` reference folder without converting or deleting its static design exports.
- [x] Replace the deprecated ESLint 9 dependency line with pinned ESLint 10.13.0-compatible packages and regenerate `package-lock.json`.
- [x] Add the Node.js `>=20.19.0` engine requirement needed by the current Vite/ESLint toolchain.
- [x] Fix the top-bar telemetry copy by removing `NEXORA HEALTH / TELEMEDICINE` and `NODE: US-EAST · LATENCY 14MS`.
- [x] Add a functional profile dropdown with profile/settings, activity, and logout actions.
- [x] Add role-based one-portal login using `NX-PAT-*`, `NX-DOC-*`, and `NX-ADM-*` IDs with separate in-memory account stores.
- [x] Add synthetic demo credentials to `test-pass.md` without using localStorage or real secrets.
- [x] Add browser camera/microphone permission requests, denial/error states, local preview, track toggles, and cleanup for patient and doctor consultation rooms.
- [x] Replace the doctor dashboard route with a version whose screenshot actions navigate to real pages and whose biometric metric card remains readable in the narrow right rail.
- [x] Route the landing-page `Find a specialist` CTA to sign-in for guests or the authenticated user's role dashboard.
- [x] Add client-side role guards so direct patient, doctor, and administrator URLs cannot cross workspaces.
- [x] Remove the dashboard role switcher and the login-page role tiles so the signed-in ID determines the workspace.

## Verification completed

- [x] `npm run lint` — passed with zero ESLint errors/warnings after adding JSX variable tracking.
- [x] `npm run build` — passed. Vite produced a production bundle.
- [x] `curl http://localhost:5173/` against the running Vite dev server — returned the Vite HTML shell successfully.
- [x] Source check for `src/**/*.ts` and `src/**/*.tsx` — no TypeScript source files found.
- [ ] Browser visual automation — not run because the container does not have Xvfb installed; route-level smoke checks were used instead.
- [x] Re-run install after the ESLint migration — a clean temporary install using `npm ci --include=optional` completed without the deprecated ESLint warning or `ECONNRESET`.
- [x] Run lint and build from the clean install — both passed; Vite emitted only the existing Zod comment and bundle-size advisories.
- [ ] Reinstall directly inside the user's Windows/OneDrive `node_modules` — not run from this Linux container; the user's Windows cleanup command is documented in `readme.md`.
- [x] Diagnose the Windows install log: `EBUSY` is a locked OneDrive/`node_modules` cleanup, while `ECONNRESET` is a registry/network read failure; neither is an application source error.
- [x] Test the three role identifiers and passwords through the auth helper; valid credentials resolve to patient, doctor, and admin, while a wrong password is rejected.
- [x] Route smoke check from the clean Vite dev server — `/`, `/auth/sign-in`, patient discovery/waiting room, doctor dashboard/consultation, and admin dashboard returned HTTP 200.

## Remaining production work

- [ ] Replace in-memory actions with authenticated API services using `fetch`.
- [ ] Connect real authentication/session expiration and server-side authorization/role guards.
- [ ] Integrate real payment tokenization; do not send raw card data through the app.
- [ ] Integrate a compliant video provider/WebRTC service and permission/error states.
- [ ] Connect clinical records, prescriptions, pharmacy, EPCS, audit, and credentialing APIs.
- [ ] Add automated browser tests for the booking journey and role navigation.
- [ ] Split the large production bundle with route-level dynamic imports if the application grows beyond the demonstration scope.
- [ ] Address the remaining npm audit report: the current install reports 3 moderate vulnerabilities; this was not auto-fixed because `npm audit fix --force` can introduce breaking dependency changes.

## Notes

- All dates and clinical values shown in the demo are synthetic. The current implementation uses October 2026 sample dates so the preview reads as a coherent upcoming-care experience relative to the implementation date.
- The design source of truth was the supplied Stitch `DESIGN.md`, code exports, and screenshots; no inaccessible design was claimed as inspected.
