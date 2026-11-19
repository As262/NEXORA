# NEXORA HEALTH demo credentials

These are public educational demo credentials. With `SEED_DEMO=true`, the backend creates these accounts in MongoDB using hashed passwords. Do not reuse these passwords or enable these accounts for private production data.

## One portal, server-assigned roles

The sign-in page accepts an email or NEXORA ID. The server authenticates the password and reads the stored role:

| Role | NEXORA ID | Demo password | Opens |
| --- | --- | --- | --- |
| Patient | `NX-PAT-892401` | `NexoraPatient2026!` | `/patient/dashboard` |
| Doctor | `NX-DOC-890214` | `NexoraDoctor2026!` | `/doctor/dashboard` |
| Administrator | `NX-ADM-0001` | `NexoraAdmin2026!` | `/admin/dashboard` |

## Storage points

Passwords are hashed on the server; the browser receives an HTTP-only session cookie. Frontend ID prefixes cannot change roles. Public registration and new Google signup create patients. Existing Google-linked accounts retain their stored role.

`src/data/authData.js` is historical demo fixture data and is not used for runtime authentication. Turn off `SEED_DEMO` after initial local setup. Turning it off does not delete existing demo accounts: disable them through the administrator workspace before using private data. See `DEPLOYMENT.md` for creating a private administrator.
