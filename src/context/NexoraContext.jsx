import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import {
  appointments as initialAppointments,
  availabilityBlocks as initialAvailability,
  doctors,
  auditLogs,
  doctorQueue,
  notifications as initialNotifications,
  patientProfile,
  prescriptions as initialPrescriptions,
  records,
  users,
} from '../data/mockData'
import { exchangeGoogleCredential } from '../services/auth'
import { authenticate } from '../data/authData'

const NexoraContext = createContext(null)

export function NexoraProvider({ children }) {
  const [role, setRole] = useState('patient')
  const [currentUser, setCurrentUser] = useState(null)
  const [selectedDoctorId, setSelectedDoctorId] = useState('dr-elena-rostova')
  const [appointments, setAppointments] = useState(initialAppointments)
  const [notifications, setNotifications] = useState(initialNotifications)
  const [prescriptions, setPrescriptions] = useState(initialPrescriptions)
  const [availability, setAvailability] = useState(initialAvailability)
  const [demoMessage, setDemoMessage] = useState('')
  const [authUser, setAuthUser] = useState(null)
  const [booking, setBooking] = useState({
    doctorId: 'dr-elena-rostova',
    mode: 'video',
    date: '2026-10-28',
    time: '10:30 AM',
    reason: 'Heart palpitations & arrhythmia follow-up',
    intakeNotes: '',
    telemetry: true,
    insurance: true,
  })

  const selectedDoctor = useMemo(
    () => doctors.find((doctor) => doctor.id === selectedDoctorId) ?? doctors[0],
    [selectedDoctorId],
  )

  const setRoleAndNotify = useCallback((nextRole) => {
    setRole(nextRole)
    setDemoMessage(`${nextRole[0].toUpperCase()}${nextRole.slice(1)} workspace selected`)
  }, [])

  const signInWithGoogle = useCallback(async (credential) => {
    const result = await exchangeGoogleCredential(credential)
    const nextRole = result.user?.role ?? result.role
    if (!['patient', 'doctor', 'admin'].includes(nextRole)) {
      throw new Error('Google sign-in returned an invalid account role.')
    }
    const nextUser = result.user ?? { id: 'google-session', name: 'NEXORA account', role: nextRole }
    setAuthUser(nextUser)
    setCurrentUser(nextUser)
    setRole(nextRole)
    setDemoMessage('Signed in with Google')
    return nextRole
  }, [])

  const logout = useCallback(() => {
    setCurrentUser(null)
    setAuthUser(null)
    setRole('patient')
    setDemoMessage('')
  }, [])

  const login = useCallback((identifier, password) => {
    const account = authenticate(identifier, password)
    if (!account) {
      return { ok: false, error: 'The ID or password does not match a demo account.' }
    }
    setCurrentUser(account)
    setRole(account.role)
    setDemoMessage(`${account.name} signed in to the ${account.role} workspace`)
    return { ok: true, account }
  }, [])

  const selectDoctor = useCallback((doctorId) => {
    const doctor = doctors.find((item) => item.id === doctorId)
    if (!doctor) return
    setSelectedDoctorId(doctorId)
    setBooking((current) => ({
      ...current,
      doctorId,
      date: Object.keys(doctor.slots)[0] ?? current.date,
      time: doctor.slots[Object.keys(doctor.slots)[0]]?.[0] ?? current.time,
    }))
  }, [])

  const updateBooking = useCallback((updates) => {
    setBooking((current) => ({ ...current, ...updates }))
  }, [])

  const createBooking = useCallback(() => {
    const doctor = doctors.find((item) => item.id === booking.doctorId) ?? doctors[0]
    const newAppointment = {
      id: `apt-${Date.now()}`,
      doctorId: doctor.id,
      date: booking.date,
      time: booking.time,
      duration: booking.mode === 'video' ? '30 min' : '45 min',
      status: 'confirmed',
      mode: booking.mode === 'video' ? 'HD video consultation' : 'In-person examination',
      reason: booking.reason,
      location: booking.mode === 'video' ? 'US-East secure clinical node' : doctor.facility,
      paymentStatus: booking.insurance ? 'Covered · $40 copay' : `Paid · $${doctor.price}`,
      questionnaire: 'Complete',
    }
    setAppointments((current) => [newAppointment, ...current])
    setNotifications((current) => [
      {
        id: `note-${Date.now()}`,
        type: 'appointment',
        title: 'Appointment confirmed',
        message: `Your visit with ${doctor.name} is confirmed for ${booking.date} at ${booking.time}.`,
        time: 'Just now',
        read: false,
      },
      ...current,
    ])
    setDemoMessage('Appointment confirmed in the demo workspace')
    return newAppointment
  }, [booking])

  const cancelAppointment = useCallback((appointmentId) => {
    setAppointments((current) =>
      current.map((appointment) =>
        appointment.id === appointmentId ? { ...appointment, status: 'cancelled', paymentStatus: 'Refund pending' } : appointment,
      ),
    )
    setDemoMessage('Appointment cancelled · payment refund is simulated')
  }, [])

  const rescheduleAppointment = useCallback((appointmentId) => {
    setAppointments((current) =>
      current.map((appointment) =>
        appointment.id === appointmentId
          ? { ...appointment, date: '2026-10-30', time: '03:15 PM', status: 'confirmed' }
          : appointment,
      ),
    )
    setDemoMessage('Appointment moved to Oct 30, 2026 at 03:15 PM EDT')
  }, [])

  const markNotificationRead = useCallback((notificationId) => {
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === notificationId ? { ...notification, read: true } : notification,
      ),
    )
  }, [])

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((current) => current.map((notification) => ({ ...notification, read: true })))
    setDemoMessage('All notifications marked as read')
  }, [])

  const addPrescription = useCallback((prescription) => {
    setPrescriptions((current) => [{ ...prescription, id: `rx-${Date.now()}`, status: 'Active' }, ...current])
    setDemoMessage('Prescription saved to the simulated clinical record')
  }, [])

  const toggleAvailability = useCallback((day) => {
    setAvailability((current) =>
      current.map((item) => (item.day === day ? { ...item, active: !item.active } : item)),
    )
    setDemoMessage(`${day} availability updated`)
  }, [])

  const value = useMemo(
    () => ({
      role,
      currentUser,
      isAuthenticated: Boolean(currentUser),
      setRole: setRoleAndNotify,
      login,
      logout,
      patient: patientProfile,
      doctors,
      doctorQueue,
      users,
      auditLogs,
      records,
      selectedDoctor,
      selectedDoctorId,
      selectDoctor,
      booking,
      updateBooking,
      createBooking,
      appointments,
      cancelAppointment,
      rescheduleAppointment,
      notifications,
      markNotificationRead,
      markAllNotificationsRead,
      prescriptions,
      addPrescription,
      availability,
      toggleAvailability,
      demoMessage,
      setDemoMessage,
      authUser,
      signInWithGoogle,
    }),
    [
      role,
      currentUser,
      setRoleAndNotify,
      login,
      logout,
      selectedDoctor,
      selectedDoctorId,
      selectDoctor,
      booking,
      updateBooking,
      createBooking,
      appointments,
      cancelAppointment,
      rescheduleAppointment,
      notifications,
      markNotificationRead,
      markAllNotificationsRead,
      prescriptions,
      addPrescription,
      availability,
      toggleAvailability,
      demoMessage,
      authUser,
      signInWithGoogle,
    ],
  )

  return <NexoraContext.Provider value={value}>{children}</NexoraContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useNexora() {
  const context = useContext(NexoraContext)
  if (!context) {
    throw new Error('useNexora must be used within a NexoraProvider')
  }
  return context
}
