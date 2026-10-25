export const patientAccounts = [
  {
    id: 'NX-PAT-892401',
    password: 'NexoraPatient2026!',
    role: 'patient',
    name: 'Alex Mercer',
    email: 'alex.mercer@nexora.io',
  },
]

export const doctorAccounts = [
  {
    id: 'NX-DOC-890214',
    password: 'NexoraDoctor2026!',
    role: 'doctor',
    name: 'Dr. Elena Rostova',
    email: 'elena.rostova@nexora.io',
  },
]

export const adminAccounts = [
  {
    id: 'NX-ADM-0001',
    password: 'NexoraAdmin2026!',
    role: 'admin',
    name: 'Maya Chen',
    email: 'maya.chen@nexora.io',
  },
]

export const roleStores = {
  patient: patientAccounts,
  doctor: doctorAccounts,
  admin: adminAccounts,
}

export function identifyRoleFromId(identifier) {
  const normalized = identifier.trim().toUpperCase()
  if (normalized.startsWith('NX-PAT-')) return 'patient'
  if (normalized.startsWith('NX-DOC-')) return 'doctor'
  if (normalized.startsWith('NX-ADM-')) return 'admin'
  return null
}

export function authenticate(identifier, password) {
  const normalized = identifier.trim().toUpperCase()
  const role = identifyRoleFromId(normalized)
  if (!role) return null
  return roleStores[role].find((account) => account.id === normalized && account.password === password) ?? null
}
