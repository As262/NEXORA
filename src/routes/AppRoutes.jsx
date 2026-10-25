import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { MarketingLayout, PortalLayout } from '../components/layout/PortalLayout'
import { LandingPage } from '../pages/public/LandingPage'
import { ForgotPasswordPage, RegisterPage, ResetPasswordPage, SignInPage } from '../pages/auth/AuthPages'
import { PatientDashboardPage } from '../pages/patient/PatientDashboardPage'
import { DoctorDiscoveryPage } from '../pages/patient/DoctorDiscoveryPage'
import { BookingConfirmationPage, BookingWizardPage, DoctorProfilePage, PaymentStatusPage } from '../pages/patient/BookingPages'
import { AppointmentDetailsPage, AppointmentsPage, ConsultationSummaryPage, ConsultationsPage } from '../pages/patient/PatientCarePages'
import { PatientVideoConsultationPage, PatientWaitingRoomPage } from '../pages/patient/PatientMeetingPages'
import { MedicalRecordsPage, NotificationsPage, PatientSettingsPage, PrescriptionDetailPage, PrescriptionsPage, RecordDetailPage } from '../pages/patient/PatientRecordsPages'
import { AvailabilityPage, DoctorAppointmentsPage, DoctorPrescriptionPage, DoctorSimplePage } from '../pages/doctor/DoctorPages'
import { DoctorConsultationFixedPage, DoctorDashboardFixedPage } from '../pages/doctor/DoctorDashboardFixedPage'
import { AdminDashboardPage, AdminSimplePage, AuditLogsPage, DoctorVerificationPage, UserManagementPage } from '../pages/admin/AdminPages'
import { Activity, MessageSquare, Settings, ShieldCheck, Users } from 'lucide-react'
import { useNexora } from '../context/NexoraContext'

function RoleGuard({ role }) {
  const { currentUser } = useNexora()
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
          <Route path="/patient/consultations" element={<ConsultationsPage />} />
          <Route path="/patient/waiting-room" element={<PatientWaitingRoomPage />} />
          <Route path="/patient/waiting-room/:appointmentId" element={<PatientWaitingRoomPage />} />
          <Route path="/patient/consultation/:appointmentId" element={<PatientVideoConsultationPage />} />
          <Route path="/patient/consultation-summary/:appointmentId" element={<ConsultationSummaryPage />} />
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
          <Route path="/doctor/consultation/:queueId" element={<DoctorConsultationFixedPage />} />
          <Route path="/doctor/prescriptions/new" element={<DoctorPrescriptionPage />} />
          <Route path="/doctor/patients" element={<DoctorSimplePage title="Patient records & telemetry" description="Review connected patient records, device streams, and clinician notes." icon={Users} />} />
          <Route path="/doctor/analytics" element={<DoctorSimplePage title="Clinical analytics" description="Track consult outcomes, on-time starts, and care quality signals." icon={Activity} />} />
          <Route path="/doctor/messages" element={<DoctorSimplePage title="Messages & triage" description="Coordinate follow-up questions and triage signals with the care team." icon={MessageSquare} />} />
          <Route path="/doctor/settings" element={<DoctorSimplePage title="Settings & security" description="Manage clinician identity, device trust, and notification controls." icon={ShieldCheck} />} />
        </Route>

        <Route element={<RoleGuard role="admin" />}>
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
          <Route path="/admin/verification" element={<DoctorVerificationPage />} />
          <Route path="/admin/users" element={<UserManagementPage />} />
          <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
          <Route path="/admin/telemetry" element={<AdminSimplePage title="System telemetry" description="Monitor clinical throughput, node latency, and infrastructure health." icon={Activity} />} />
          <Route path="/admin/access-control" element={<AdminSimplePage title="Access control" description="Inspect role permissions, break-glass policies, and secure identity controls." icon={ShieldCheck} />} />
          <Route path="/admin/settings" element={<AdminSimplePage title="System settings" description="Configure governance defaults, network preferences, and admin notifications." icon={Settings} />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
