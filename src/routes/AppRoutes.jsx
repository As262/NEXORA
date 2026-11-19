import { DoctorDirectoryAdmin } from '../pages/DoctorDirectoryAdmin'
import { AccessOverview, AdminOverview, ConsultationHistory, ConsultationSummary, NotFoundPage } from '../pages/WorkspacePages'
import { MedicineCatalog } from '../pages/MedicineCatalog'
import { PaymentsLedger } from '../pages/PaymentsLedger'
import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { MarketingLayout, PortalLayout } from '../components/layout/PortalLayout'
import { LandingPage } from '../pages/public/LandingPage'
import { ForgotPasswordPage, RegisterPage, ResetPasswordPage, SignInPage } from '../pages/auth/AuthPages'
import { PatientHome as PatientDashboardPage } from '../pages/PatientHome'
import { DoctorDiscoveryPage } from '../pages/patient/DoctorDiscoveryPage'
import { DoctorProfile as DoctorProfilePage } from '../pages/DoctorProfile'
import { ConfirmationPage as BookingConfirmationPage, BookingFlow as BookingWizardPage, CheckoutPage as PaymentStatusPage } from '../pages/BookingFlow'
import { ConnectedAppointments as AppointmentDetailsPage, ConnectedAppointments as AppointmentsPage } from '../pages/ConnectedPages'
import { ConnectedWaitingRoom } from '../pages/WaitingRoom'
import { Notifications as NotificationsPage } from '../pages/Notifications'
import { ConnectedRecords as MedicalRecordsPage, ConnectedSettings as PatientSettingsPage, ConnectedRecords as PrescriptionDetailPage, ConnectedRecords as PrescriptionsPage, ConnectedRecords as RecordDetailPage } from '../pages/ConnectedPages'
import { ConnectedAvailability as AvailabilityPage, ConnectedAppointments as DoctorAppointmentsPage, ConnectedPrescriptionEditor as DoctorPrescriptionPage, ConnectedDoctorModule as DoctorSimplePage } from '../pages/ConnectedPages'
import { ConnectedDoctorDashboard as DoctorDashboardFixedPage } from '../pages/ConnectedPages'
import { ConnectedAdmin as AdminSimplePage, ConnectedAdmin as AuditLogsPage, ConnectedAdmin as UserManagementPage } from '../pages/ConnectedPages'
import { Activity, ShieldCheck, Users } from 'lucide-react'
import { useNexora } from '../context/NexoraContext'
import { ConsultationPage } from '../pages/ConsultationPage'

function RoleGuard({ role }) {
  const { currentUser, loading } = useNexora()
  if (loading) return <p className="p-8 text-nexora-muted">Loading your workspace…</p>
  if (!currentUser) return <Navigate to="/auth/sign-in" replace />
  if (currentUser.role !== role) return <Navigate to={`/${currentUser.role}/dashboard`} replace />
  return <Outlet />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<MarketingLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/auth/sign-in" element={<SignInPage />} />
        <Route path="/auth/register" element={<RegisterPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
      </Route>

      <Route element={<PortalLayout />}>
        <Route element={<RoleGuard role="patient" />}>
          <Route path="/patient" element={<Navigate to="/patient/dashboard" replace />} />
          <Route path="/patient/dashboard" element={<PatientDashboardPage />} />
          <Route path="/patient/discover" element={<DoctorDiscoveryPage />} />
          <Route path="/patient/doctors/:doctorId" element={<DoctorProfilePage />} />
          <Route path="/patient/booking/:doctorId" element={<BookingWizardPage />} />
          <Route path="/patient/payment" element={<PaymentStatusPage />} />
          <Route path="/patient/booking-confirmation/:appointmentId" element={<BookingConfirmationPage />} />
          <Route path="/patient/appointments" element={<AppointmentsPage />} />
          <Route path="/patient/appointments/:appointmentId" element={<AppointmentDetailsPage />} />
          <Route path="/patient/consultations" element={<ConsultationHistory />} />
          <Route path="/patient/waiting-room" element={<ConnectedWaitingRoom />} />
          <Route path="/patient/waiting-room/:appointmentId" element={<ConnectedWaitingRoom />} />
          <Route path="/patient/consultation/:appointmentId" element={<ConsultationPage />} />
          <Route path="/patient/consultation-summary/:appointmentId" element={<ConsultationSummary />} />
          <Route path="/patient/prescriptions" element={<PrescriptionsPage />} />
          <Route path="/patient/prescriptions/:prescriptionId" element={<PrescriptionDetailPage />} />
          <Route path="/patient/records" element={<MedicalRecordsPage />} />
          <Route path="/patient/records/:recordId" element={<RecordDetailPage />} />
          <Route path="/patient/settings" element={<PatientSettingsPage />} />
          <Route path="/patient/notifications" element={<NotificationsPage />} />
        </Route>

        <Route element={<RoleGuard role="doctor" />}>
          <Route path="/doctor" element={<Navigate to="/doctor/dashboard" replace />} />
          <Route path="/doctor/dashboard" element={<DoctorDashboardFixedPage />} />
          <Route path="/doctor/availability" element={<AvailabilityPage />} />
          <Route path="/doctor/appointments" element={<DoctorAppointmentsPage />} />
          <Route path="/doctor/consultation/:queueId" element={<ConsultationPage />} />
          <Route path="/doctor/prescriptions/new" element={<DoctorPrescriptionPage />} />
          <Route path="/doctor/patients" element={<DoctorSimplePage title="Patient history & shared records" description="Review appointment history and records patients have shared." icon={Users} />} />
          <Route path="/doctor/earnings" element={<PaymentsLedger />} />
          <Route path="/doctor/analytics" element={<DoctorSimplePage title="Clinical analytics" description="Track consult outcomes, on-time starts, and care quality signals." icon={Activity} />} />
          <Route path="/doctor/messages" element={<ConsultationHistory />} />
          <Route path="/doctor/consultation-summary/:appointmentId" element={<ConsultationSummary />} />
          <Route path="/doctor/notifications" element={<NotificationsPage />} />
          <Route path="/doctor/settings" element={<PatientSettingsPage title="Settings & security" description="Manage clinician identity, device trust, and notification controls." icon={ShieldCheck} />} />
        </Route>

        <Route element={<RoleGuard role="admin" />}>
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/admin/dashboard" element={<AdminOverview />} />
          <Route path="/admin/verification" element={<DoctorDirectoryAdmin />} />
          <Route path="/admin/users" element={<UserManagementPage />} />
          <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
          <Route path="/admin/medicines" element={<MedicineCatalog />} />
          <Route path="/admin/payments" element={<PaymentsLedger admin />} />
          <Route path="/admin/telemetry" element={<AdminSimplePage title="System telemetry" description="Monitor clinical throughput, node latency, and infrastructure health." icon={Activity} />} />
          <Route path="/admin/access-control" element={<AccessOverview />} />
          <Route path="/admin/notifications" element={<NotificationsPage />} />
          <Route path="/admin/settings" element={<PatientSettingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
