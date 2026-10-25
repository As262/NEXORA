# NEXORA HEALTH demo credentials

These are synthetic frontend-demo credentials only. They are intentionally stored in this file because the application has no backend authentication service. Do not reuse them in production and do not add real credentials to this repository.

## One portal, role detected from ID prefix

The sign-in page accepts a single `NEXORA ID` field. The prefix identifies the role:

| Role | NEXORA ID | Demo password | Opens |
| --- | --- | --- | --- |
| Patient | `NX-PAT-892401` | `NexoraPatient2026!` | `/patient/dashboard` |
| Doctor | `NX-DOC-890214` | `NexoraDoctor2026!` | `/doctor/dashboard` |
| Administrator | `NX-ADM-0001` | `NexoraAdmin2026!` | `/admin/dashboard` |

## Storage points

The demo keeps three separate in-memory role stores in `src/data/authData.js`:

- `patientAccounts`
- `doctorAccounts`
- `adminAccounts`

`identifyRoleFromId()` reads the ID prefix, then `authenticate()` searches only the matching store. The current user exists in React Context for the active session. No password is written to localStorage, sessionStorage, cookies, or a backend.
