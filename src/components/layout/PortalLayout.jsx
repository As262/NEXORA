import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertCircle,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  UserRound,
  Users,
  Video,
  X,
} from 'lucide-react'
import { useNexora } from '../../context/NexoraContext'
import { cn } from '../../utils/cn'
import { Avatar, Badge, Button } from '../ui'

const roleConfig = {
  patient: {
    label: 'Patient',
    root: '/patient/dashboard',
    nav: [
      { label: 'Dashboard', to: '/patient/dashboard', icon: LayoutDashboard },
      { label: 'Discover Doctors', to: '/patient/discover', icon: Stethoscope, badge: '120+' },
      { label: 'Appointments', to: '/patient/appointments', icon: CalendarDays, badge: '2' },
      { label: 'Consultations', to: '/patient/consultations', icon: Video },
      { label: 'Prescriptions', to: '/patient/prescriptions', icon: FileText },
      { label: 'Health Records', to: '/patient/records', icon: HeartPulse },
      { label: 'Notifications', to: '/patient/notifications', icon: Bell },
      { label: 'Settings', to: '/patient/settings', icon: Settings },
    ],
    mobile: [
      { label: 'Home', to: '/patient/dashboard', icon: LayoutDashboard },
      { label: 'Doctors', to: '/patient/discover', icon: Stethoscope },
      { label: 'Visits', to: '/patient/appointments', icon: CalendarDays },
      { label: 'Records', to: '/patient/records', icon: HeartPulse },
    ],
  },
  doctor: {
    label: 'Doctor',
    root: '/doctor/dashboard',
    nav: [
      { label: 'Doctor Dashboard', to: '/doctor/dashboard', icon: LayoutDashboard },
      { label: 'Consultation Queue', to: '/doctor/appointments', icon: ClipboardList, badge: '3 waiting' },
      { label: 'Schedule & Availability', to: '/doctor/availability', icon: SlidersHorizontal },
      { label: 'Patient Records & Telemetry', to: '/doctor/patients', icon: HeartPulse },
      { label: 'Prescriptions & EPCS', to: '/doctor/prescriptions/new', icon: FileText },
      { label: 'Clinical Analytics', to: '/doctor/analytics', icon: Activity },
      { label: 'Messages / Triage', to: '/doctor/messages', icon: MessageSquare },
      { label: 'Settings & Security', to: '/doctor/settings', icon: ShieldCheck },
    ],
    mobile: [
      { label: 'Home', to: '/doctor/dashboard', icon: LayoutDashboard },
      { label: 'Queue', to: '/doctor/appointments', icon: ClipboardList },
      { label: 'Schedule', to: '/doctor/availability', icon: SlidersHorizontal },
      { label: 'Rx', to: '/doctor/prescriptions/new', icon: FileText },
    ],
  },
  admin: {
    label: 'Admin',
    root: '/admin/dashboard',
    nav: [
      { label: 'Admin Overview', to: '/admin/dashboard', icon: LayoutDashboard },
      { label: 'Doctor Verification', to: '/admin/verification', icon: ShieldCheck, badge: '8' },
      { label: 'User Management', to: '/admin/users', icon: Users },
      { label: 'Audit Logs', to: '/admin/audit-logs', icon: FileText },
      { label: 'System Telemetry', to: '/admin/telemetry', icon: Activity },
      { label: 'Access Control', to: '/admin/access-control', icon: ShieldCheck },
      { label: 'System Settings', to: '/admin/settings', icon: Settings },
    ],
    mobile: [
      { label: 'Overview', to: '/admin/dashboard', icon: LayoutDashboard },
      { label: 'Verify', to: '/admin/verification', icon: ShieldCheck },
      { label: 'Users', to: '/admin/users', icon: Users },
      { label: 'Audit', to: '/admin/audit-logs', icon: FileText },
    ],
  },
}

function Logo({ compact = false }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-nexora-cyan/30 bg-nexora-cyan/10 text-nexora-cyan shadow-photon">
        <HeartPulse className="h-5 w-5" />
      </span>
      {!compact ? (
        <span className="leading-none">
          <span className="block font-display text-sm font-bold tracking-[0.12em] text-nexora-text">NEXORA</span>
          <span className="block font-body text-[10px] font-bold uppercase tracking-[0.2em] text-nexora-cyan">Health systems</span>
        </span>
      ) : null}
    </div>
  )
}

function RoleSwitcher({ onNavigate }) {
  const { role, setRole } = useNexora()
  const navigate = useNavigate()
  const roles = [
    { key: 'patient', label: 'Patient', path: '/patient/dashboard' },
    { key: 'doctor', label: 'Doctor', path: '/doctor/dashboard' },
    { key: 'admin', label: 'Admin', path: '/admin/dashboard' },
  ]

  const handleRole = (nextRole, path) => {
    setRole(nextRole)
    navigate(path)
    onNavigate?.()
  }

  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl border border-nexora-border bg-nexora-surface p-1">
      {roles.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => handleRole(item.key, item.path)}
          className={cn(
            'rounded-lg px-2 py-2 font-body text-[11px] font-semibold transition',
            role === item.key ? 'bg-nexora-cyan text-nexora-canvas shadow-photon' : 'text-nexora-muted hover:bg-nexora-hover hover:text-nexora-text',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

function Sidebar({ collapsed, onCollapse, mobileOpen, onClose }) {
  const { role, patient } = useNexora()
  const config = roleConfig[role]
  return (
    <>
      {mobileOpen ? <button type="button" aria-label="Close navigation" onClick={onClose} className="fixed inset-0 z-40 bg-black/70 lg:hidden" /> : null}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-nexora-border/60 bg-[#090f1b]/95 shadow-2xl backdrop-blur-xl transition-transform duration-300 lg:translate-x-0',
          collapsed ? 'lg:w-[84px]' : 'lg:w-[280px]',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="flex h-[76px] items-center justify-between border-b border-nexora-border/60 px-4">
          <Logo compact={collapsed} />
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-nexora-muted hover:bg-nexora-hover hover:text-nexora-text lg:hidden" aria-label="Close navigation"><X className="h-4 w-4" /></button>
        </div>
        <div className={cn('px-4 pt-5', collapsed && 'lg:px-3')}>
          <div className={cn('rounded-xl border border-nexora-border bg-nexora-surface/80 p-3', collapsed && 'lg:flex lg:justify-center lg:p-2')}>
            {collapsed ? <Activity className="hidden h-4 w-4 text-nexora-cyan lg:block" /> : <div className="flex items-center justify-between gap-2"><div><p className="font-body text-[10px] uppercase tracking-[0.15em] text-nexora-muted">Node / {role === 'admin' ? 'PROV-NET' : role === 'doctor' ? 'CLINICAL' : 'PATIENT'}</p><p className="mt-1 font-body text-xs font-semibold text-nexora-cyan">Secure sync active</p></div><span className="h-2 w-2 animate-pulse rounded-full bg-nexora-success" /></div>}
          </div>
        </div>
        <div className={cn('px-4 pt-5', collapsed && 'lg:px-3')}><RoleSwitcher onNavigate={onClose} /></div>
        <nav className={cn('flex-1 space-y-1 overflow-y-auto px-3 py-5', collapsed && 'lg:px-2')} aria-label={`${config.label} navigation`}>
          {config.nav.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) => cn(
                  'group flex items-center gap-3 rounded-xl px-3 py-3 font-body text-sm font-medium transition',
                  isActive ? 'bg-nexora-hover text-nexora-cyan shadow-[inset_3px_0_0_#42E8F5]' : 'text-nexora-muted hover:bg-nexora-card hover:text-nexora-text',
                  collapsed && 'lg:justify-center lg:px-2',
                )}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className={cn('flex-1', collapsed && 'lg:hidden')}>{item.label}</span>
                {item.badge ? <span className={cn('rounded-full bg-nexora-cyan/15 px-2 py-0.5 font-body text-[10px] font-semibold text-nexora-cyan', collapsed && 'lg:hidden')}>{item.badge}</span> : null}
              </NavLink>
            )
          })}
        </nav>
        <div className={cn('border-t border-nexora-border/60 p-4', collapsed && 'lg:px-3')}>
          {!collapsed ? <div className="mb-3 rounded-xl bg-nexora-cyan/5 p-3"><p className="font-body text-xs font-semibold text-nexora-cyan">✦ 24/7 Rapid Triage</p><p className="mt-1 font-body text-[11px] leading-5 text-nexora-muted">Simulated clinical support node available.</p></div> : null}
          <div className={cn('flex items-center gap-3 rounded-xl bg-nexora-card p-2.5', collapsed && 'lg:justify-center')}>
            <Avatar name={role === 'doctor' ? 'Elena Rostova' : role === 'admin' ? 'Maya Chen' : patient.name} size="sm" status />
            <div className={cn('min-w-0 flex-1', collapsed && 'lg:hidden')}><p className="truncate font-body text-xs font-semibold text-nexora-text">{role === 'doctor' ? 'Dr. Elena Rostova' : role === 'admin' ? 'Maya Chen' : patient.name}</p><p className="truncate font-body text-[10px] text-nexora-muted">{role === 'doctor' ? 'MD, PhD, FACC' : role === 'admin' ? 'System administrator' : patient.id}</p></div>
          </div>
        </div>
        <button type="button" onClick={onCollapse} className="absolute -right-3 top-24 hidden h-7 w-7 items-center justify-center rounded-full border border-nexora-border bg-nexora-card text-nexora-muted shadow lg:flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>{collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}</button>
      </aside>
    </>
  )
}

function TopBar({ onMenu }) {
  const { role, notifications, setDemoMessage, patient, currentUser, logout } = useNexora()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useRef(null)
  const unread = notifications.filter((item) => !item.read).length

  useEffect(() => {
    if (!profileOpen) return undefined
    const handlePointerDown = (event) => {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    return () => document.removeEventListener('mousedown', handlePointerDown)
  }, [profileOpen])

  const submitSearch = (event) => {
    event.preventDefault()
    const target = role === 'patient' ? '/patient/discover' : role === 'doctor' ? '/doctor/appointments' : '/admin/users'
    navigate(`${target}${query ? `?q=${encodeURIComponent(query)}` : ''}`)
    setDemoMessage(query ? `Searching secure workspace for “${query}”` : 'Search opened')
  }

  return (
    <header className="sticky top-0 z-30 flex h-[76px] items-center gap-3 border-b border-nexora-border/50 bg-nexora-canvas/80 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <button type="button" onClick={onMenu} className="rounded-lg p-2 text-nexora-muted hover:bg-nexora-card hover:text-nexora-text lg:hidden" aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
      <form onSubmit={submitSearch} className="relative ml-auto flex min-w-0 flex-1 max-w-2xl items-center">
        <Search className="absolute left-3 h-4 w-4 text-nexora-muted" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} className="w-full rounded-xl border border-nexora-border bg-nexora-surface py-2.5 pl-9 pr-14 font-body text-xs text-nexora-text outline-none placeholder:text-[#718198] focus:border-nexora-blue" placeholder="Search verified doctors, conditions, records..." aria-label="Search workspace" />
        <kbd className="absolute right-3 hidden rounded border border-nexora-border bg-nexora-card px-1.5 py-0.5 font-body text-[10px] text-nexora-muted sm:block">⌘K</kbd>
      </form>
      <Button variant="danger" size="sm" icon={AlertCircle} onClick={() => navigate(role === 'patient' ? '/patient/waiting-room' : role === 'doctor' ? '/doctor/consultation/queue-3' : '/admin/verification')} className="hidden shrink-0 sm:inline-flex">{role === 'admin' ? 'Urgent review' : 'SOS quick consult'}</Button>
      <button type="button" onClick={() => navigate(role === 'patient' ? '/patient/notifications' : role === 'doctor' ? '/doctor/messages' : '/admin/audit-logs')} className="relative rounded-xl border border-nexora-border bg-nexora-card p-2.5 text-nexora-muted transition hover:border-nexora-blue hover:text-nexora-text" aria-label="Open notifications"><Bell className="h-4 w-4" />{unread > 0 ? <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-nexora-cyan px-1 font-body text-[9px] font-bold text-nexora-canvas">{unread}</span> : null}</button>
      <button type="button" onClick={() => navigate(role === 'patient' ? '/patient/settings' : role === 'doctor' ? '/doctor/settings' : '/admin/settings')} className="hidden rounded-xl border border-nexora-border bg-nexora-card p-2.5 text-nexora-muted transition hover:border-nexora-blue hover:text-nexora-text sm:block" aria-label="Open settings"><Settings className="h-4 w-4" /></button>
      <div ref={profileRef} className="relative">
        <button type="button" onClick={() => setProfileOpen((current) => !current)} className="flex items-center gap-1 rounded-xl border border-nexora-border bg-nexora-card p-1.5 text-left transition hover:border-nexora-blue" aria-label="Open profile menu" aria-expanded={profileOpen}>
          <Avatar name={role === 'doctor' ? 'Elena Rostova' : role === 'admin' ? 'Maya Chen' : patient.name} size="sm" status />
          <ChevronDown className={cn('mr-1 hidden h-3.5 w-3.5 text-nexora-muted transition sm:block', profileOpen && 'rotate-180')} />
        </button>
        {profileOpen ? <div className="absolute right-0 top-14 z-50 w-64 rounded-2xl border border-nexora-border bg-nexora-hover p-2 shadow-2xl" role="menu">
          <div className="border-b border-nexora-border px-3 pb-3 pt-2"><p className="font-display text-sm font-semibold text-nexora-text">{currentUser?.name ?? (role === 'doctor' ? 'Dr. Elena Rostova' : role === 'admin' ? 'Maya Chen' : patient.name)}</p><p className="mt-1 font-body text-xs text-nexora-muted">{currentUser?.id ?? (role === 'doctor' ? 'NX-DOC-890214' : role === 'admin' ? 'NX-ADM-0001' : 'NX-PAT-892401')}</p></div>
          <button type="button" onClick={() => { setProfileOpen(false); navigate(role === 'patient' ? '/patient/settings' : role === 'doctor' ? '/doctor/settings' : '/admin/settings') }} className="mt-2 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-body text-sm text-nexora-muted transition hover:bg-nexora-card hover:text-nexora-text" role="menuitem"><UserRound className="h-4 w-4 text-nexora-cyan" /> Profile & settings</button>
          <button type="button" onClick={() => { setProfileOpen(false); navigate(role === 'patient' ? '/patient/notifications' : role === 'doctor' ? '/doctor/messages' : '/admin/audit-logs') }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-body text-sm text-nexora-muted transition hover:bg-nexora-card hover:text-nexora-text" role="menuitem"><Bell className="h-4 w-4 text-nexora-violet" /> Activity & alerts</button>
          <div className="my-2 border-t border-nexora-border" />
          <button type="button" onClick={() => { setProfileOpen(false); logout(); navigate('/auth/sign-in') }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-body text-sm font-semibold text-nexora-error transition hover:bg-nexora-error/10" role="menuitem"><LogOut className="h-4 w-4" /> Log out</button>
        </div> : null}
      </div>
    </header>
  )
}

function MobileBottomNav() {
  const { role } = useNexora()
  const items = roleConfig[role].mobile
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-nexora-border bg-[#0b1220]/95 px-2 py-2 backdrop-blur-xl lg:hidden" aria-label="Mobile navigation">
      {items.map((item) => {
        const Icon = item.icon
        return <NavLink key={item.to} to={item.to} className={({ isActive }) => cn('flex flex-col items-center gap-1 rounded-xl px-2 py-2 font-body text-[10px] font-semibold transition', isActive ? 'bg-nexora-cyan/10 text-nexora-cyan' : 'text-nexora-muted')}><Icon className="h-4 w-4" /><span>{item.label}</span></NavLink>
      })}
    </nav>
  )
}

export function PortalLayout() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const { demoMessage, setDemoMessage, role, setRole } = useNexora()
  const routeRole = location.pathname.startsWith('/doctor') ? 'doctor' : location.pathname.startsWith('/admin') ? 'admin' : 'patient'
  const pageLabel = location.pathname.split('/').filter(Boolean).slice(-1)[0]?.replaceAll('-', ' ') || 'dashboard'

  useEffect(() => {
    if (role !== routeRole) setRole(routeRole)
  }, [role, routeRole, setRole])

  return (
    <div className="min-h-screen bg-nexora-canvas bg-clinical-grid bg-[length:32px_32px] text-nexora-text">
      <Sidebar collapsed={collapsed} onCollapse={() => setCollapsed((current) => !current)} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className={cn('min-h-screen transition-[padding] duration-300 lg:pl-[280px]', collapsed && 'lg:pl-[84px]')}>
        <TopBar onMenu={() => setMobileOpen(true)} />
        <main className="mx-auto max-w-[1600px] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-body text-[11px] uppercase tracking-[0.14em] text-nexora-muted"><span>NEXORA</span><span className="text-nexora-border">/</span><span>{role}</span><span className="text-nexora-border">/</span><span className="text-nexora-cyan">{pageLabel}</span></div>
            <Badge tone="success" dot>Demo environment · synthetic data</Badge>
          </div>
          {demoMessage ? <div className="mb-5 flex items-center justify-between rounded-xl border border-nexora-success/25 bg-nexora-success/10 px-4 py-3 font-body text-sm text-nexora-success"><span>{demoMessage}</span><button type="button" onClick={() => setDemoMessage('')} aria-label="Dismiss status" className="text-current opacity-70 hover:opacity-100"><X className="h-4 w-4" /></button></div> : null}
          <Outlet />
        </main>
        <MobileBottomNav />
      </div>
    </div>
  )
}

export function MarketingLayout() {
  const navigate = useNavigate()
  return (
    <div className="min-h-screen bg-nexora-canvas bg-clinical-grid bg-[length:32px_32px] text-nexora-text">
      <header className="sticky top-0 z-40 border-b border-nexora-border/60 bg-nexora-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <NavLink to="/" className="flex items-center gap-2"><Logo /></NavLink>
          <nav className="hidden items-center gap-7 font-body text-sm text-nexora-muted md:flex"><a href="#care" className="transition hover:text-nexora-cyan">Care tracks</a><a href="#signal" className="transition hover:text-nexora-cyan">Why Nexora</a><a href="#security" className="transition hover:text-nexora-cyan">Security</a></nav>
          <div className="flex items-center gap-2"><Button variant="ghost" size="sm" onClick={() => navigate('/auth/sign-in')}>Sign in</Button><Button size="sm" onClick={() => navigate('/auth/register')}>Create account</Button></div>
        </div>
      </header>
      <Outlet />
      <footer className="border-t border-nexora-border/60 bg-nexora-surface/50"><div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-8 text-xs text-nexora-muted sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8"><span>© 2026 NEXORA HEALTH · Synthetic demo environment</span><span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-nexora-success" /> HIPAA-ready architecture preview · no real PHI</span></div></footer>
    </div>
  )
}
