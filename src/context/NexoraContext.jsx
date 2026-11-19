import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { doctors as previewDoctors } from '../data/mockData'
import { getJson, postJson, updateJson } from '../services/api'
const NexoraContext = createContext(null)
const empty = { appointments: [], notifications: [], prescriptions: [], availability: [], records: [], users: [], auditLogs: [], doctorQueue: [], patient: {}, doctors: previewDoctors.map(d => ({ ...d, slots: {} })) }
export function NexoraProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(empty)
  const [demoMessage, setDemoMessage] = useState('')
  const [selectedDoctorId, setSelectedDoctorId] = useState('dr-elena-rostova')
  const [booking, setBooking] = useState({ doctorId: 'dr-elena-rostova', mode: 'video', date: '', time: '', reason: '', intakeNotes: '', telemetry: false, insurance: false })
  const refresh = useCallback(async () => {
    const result = await getJson('/workspace')
    setData(result)
    setCurrentUser(user => user ? { ...user, name: result.patient.name } : user)
    return result
  }, [])
  useEffect(() => {
    let active = true
    getJson('/auth/me').then(async ({ user }) => {
      const workspace = await getJson('/workspace')
      if (active) { setCurrentUser(user); setData(workspace) }
    }).catch(error => { if (error.status !== 401 && active) setDemoMessage(error.message) }).finally(() => { if (active) setLoading(false) })
    getJson('/doctors').then(result => { if (active) setData(d => ({ ...d, doctors: result.doctors })) }).catch(() => {})
    return () => { active = false }
  }, [])
  const currentUserId = currentUser?.id
  useEffect(() => {
    if (!currentUserId) return
    let active = true
    const sync = async () => {
      if (document.visibilityState === 'hidden') return
      try {
        const { user } = await getJson('/auth/me')
        const workspace = await getJson('/workspace')
        if (active) { setCurrentUser(user); setData(workspace) }
      } catch (error) {
        if (active && error.status === 401) { setCurrentUser(null); setData(empty); setDemoMessage('Your session changed. Please sign in again.') }
      }
    }
    window.addEventListener('focus', sync)
    const timer = setInterval(sync, 30000)
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', sync) }
  }, [currentUserId])
  const acceptSession = useCallback(async result => {
    const workspace = await getJson('/workspace')
    setData(workspace)
    setCurrentUser(result.user)
    return result.user
  }, [])
  const login = useCallback(async (identifier, password) => {
    try { const account = await acceptSession(await postJson('/auth/login', { identifier, password })); return { ok: true, account } } catch (error) { return { ok: false, error: error.message } }
  }, [acceptSession])
  const registerAccount = useCallback(async values => acceptSession(await postJson('/auth/register', values)), [acceptSession])
  const signInWithGoogle = useCallback(async credential => (await acceptSession(await postJson('/auth/google', { credential }))).role, [acceptSession])
  const logout = useCallback(async () => {
    try { await postJson('/auth/logout', {}); setCurrentUser(null); setData(empty); setDemoMessage('') } catch (error) { setDemoMessage(error.message) }
  }, [])
  const mutate = useCallback(async (path, body, method = 'POST') => {
    try { const result = await (method === 'POST' ? postJson(path, body) : updateJson(path, body, method)); await refresh(); setDemoMessage('Changes saved'); return result } catch (error) { if (error.status === 409) await refresh().catch(() => {}); setDemoMessage(error.message); throw error }
  }, [refresh])
  // Event handlers report failures through the portal notice instead of unhandled promises.
  const action = useCallback((path, body, method = 'PATCH') => mutate(path, body, method).catch(() => null), [mutate])
  const selectDoctor = useCallback(id => {
    const doctor = data.doctors.find(d => d.id === id)
    if (!doctor) return
    const date = Object.keys(doctor.slots)[0] || ''
    setSelectedDoctorId(id)
    setBooking(b => b.doctorId === id && doctor.slots[b.date]?.includes(b.time) ? b : ({ ...b, doctorId: id, date, time: doctor.slots[date]?.[0] || '' }))
  }, [data.doctors])
  const selectedDoctor = data.doctors.find(d => d.id === selectedDoctorId) || data.doctors[0] || previewDoctors[0]
  const createBooking = useCallback(async () => (await mutate('/appointments', booking)).appointment, [booking, mutate])
  const value = useMemo(() => ({
    ...data, currentUser, authUser: currentUser, role: currentUser?.role || 'patient', isAuthenticated: Boolean(currentUser), loading,
    login, registerAccount, logout, signInWithGoogle, refresh, mutate, action,
    setRole: () => {}, demoMessage, setDemoMessage, booking, selectedDoctorId, selectedDoctor, selectDoctor,
    updateBooking: updates => setBooking(b => ({ ...b, ...updates })), createBooking,
    cancelAppointment: id => action(`/appointments/${id}/cancel`, {}),
    rescheduleAppointment: (id, slot) => action(`/appointments/${id}/reschedule`, slot || {}),
    markNotificationRead: id => action(`/notifications/${id}`, {}),
    markAllNotificationsRead: () => action('/notifications/all', {}),
    addPrescription: p => mutate('/prescriptions', p),
    toggleAvailability: day => action('/availability', { availability: data.availability.map(r => r.day === day ? { ...r, active: !r.active } : r) }, 'PUT'),
  }), [data, currentUser, loading, login, registerAccount, logout, signInWithGoogle, refresh, mutate, action, demoMessage, booking, selectedDoctorId, selectedDoctor, selectDoctor, createBooking])
  return <NexoraContext.Provider value={value}>{children}</NexoraContext.Provider>
}
// eslint-disable-next-line react-refresh/only-export-components
export function useNexora() {
  const value = useContext(NexoraContext)
  if (!value) throw new Error('useNexora must be used within NexoraProvider')
  return value
}
