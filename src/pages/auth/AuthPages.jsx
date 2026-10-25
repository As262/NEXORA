import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, HeartPulse, LockKeyhole, ShieldCheck } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Card, Field, Alert } from '../../components/ui'
import { useNexora } from '../../context/NexoraContext'
import { GoogleSignInButton } from '../../components/auth/GoogleSignInButton'

function AuthFrame({ eyebrow, title, description, children, footer }) {
  return (
    <main className="relative flex min-h-[calc(100vh-73px)] items-center justify-center overflow-hidden px-4 py-12 sm:px-6"><div className="pointer-events-none absolute -left-24 top-20 h-72 w-72 rounded-full bg-nexora-blue/15 blur-[120px]" /><div className="pointer-events-none absolute -right-24 bottom-10 h-80 w-80 rounded-full bg-nexora-cyan/10 blur-[120px]" /><Card className="relative w-full max-w-md p-6 sm:p-8"><div className="mb-8 flex items-center gap-2"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-nexora-cyan/10 text-nexora-cyan"><HeartPulse className="h-5 w-5" /></span><div><p className="font-display text-sm font-bold tracking-[0.14em] text-nexora-text">NEXORA</p><p className="font-body text-[10px] font-bold uppercase tracking-[0.18em] text-nexora-cyan">Health portal</p></div></div><p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-nexora-cyan">{eyebrow}</p><h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-nexora-text">{title}</h1><p className="mt-2 font-body text-sm leading-6 text-nexora-muted">{description}</p><div className="mt-7">{children}</div>{footer ? <div className="mt-7 border-t border-nexora-border pt-5 text-center font-body text-sm text-nexora-muted">{footer}</div> : null}</Card></main>
  )
}

function PasswordField({ label = 'Password', register, error, name = 'password', autoComplete = 'current-password' }) {
  const [visible, setVisible] = useState(false)
  return <div className="relative"><Field label={label} type={visible ? 'text' : 'password'} autoComplete={autoComplete} error={error} {...register(name)} /><button type="button" onClick={() => setVisible((current) => !current)} className="absolute right-3 top-8 rounded p-1 text-nexora-muted hover:text-nexora-text" aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
}

const signInSchema = z.object({ identifier: z.string().min(5, 'Enter your NEXORA ID'), password: z.string().min(8, 'Use at least 8 characters') })
const registerSchema = z.object({ firstName: z.string().min(2, 'Enter your first name'), lastName: z.string().min(2, 'Enter your last name'), email: z.string().email('Enter a valid email address'), password: z.string().min(8, 'Use at least 8 characters'), consent: z.literal(true, { error: 'Consent is required for this demo' }) })
const forgotSchema = z.object({ email: z.string().email('Enter a valid email address') })
const resetSchema = z.object({ password: z.string().min(8, 'Use at least 8 characters'), confirmPassword: z.string().min(8, 'Use at least 8 characters') }).refine((data) => data.password === data.confirmPassword, { message: 'Passwords must match', path: ['confirmPassword'] })

export function SignInPage() {
  const navigate = useNavigate()
  const { login, signInWithGoogle } = useNexora()
  const [googleError, setGoogleError] = useState('')
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(signInSchema), defaultValues: { identifier: 'NX-PAT-892401', password: 'NexoraPatient2026!' } })
  const onSubmit = (data) => {
    const result = login(data.identifier, data.password)
    if (!result.ok) {
      setError('root', { message: result.error })
      return
    }
    navigate(result.account.role === 'patient' ? '/patient/dashboard' : result.account.role === 'doctor' ? '/doctor/dashboard' : '/admin/dashboard')
  }
  const onGoogleCredential = useCallback(async (credential) => {
    setGoogleError('')
    try {
      const role = await signInWithGoogle(credential)
      navigate(role === 'patient' ? '/patient/dashboard' : role === 'doctor' ? '/doctor/dashboard' : '/admin/dashboard')
    } catch (error) {
      setGoogleError(error.message)
    }
  }, [navigate, signInWithGoogle])
  return <AuthFrame eyebrow="One secure portal · role detected from ID" title="Welcome back" description="Enter your NEXORA ID. The ID prefix automatically routes you to the patient, doctor, or administrator workspace." footer={<>New to NEXORA? <Link className="font-semibold text-nexora-cyan hover:underline" to="/auth/register">Create a patient account</Link></>}><form onSubmit={handleSubmit(onSubmit)} className="space-y-4">{errors.root?.message ? <Alert tone="error">{errors.root.message}</Alert> : null}<Field label="NEXORA ID" autoComplete="username" hint="Use NX-PAT-…, NX-DOC-…, or NX-ADM-…" error={errors.identifier?.message} {...register('identifier')} /><PasswordField register={register} error={errors.password?.message} /><div className="grid grid-cols-3 gap-2"><span className="rounded-lg border border-nexora-cyan/20 bg-nexora-cyan/5 px-2 py-2 text-center font-body text-[10px] font-semibold text-nexora-cyan">NX-PAT<br />Patient</span><span className="rounded-lg border border-nexora-blue/20 bg-nexora-blue/5 px-2 py-2 text-center font-body text-[10px] font-semibold text-[#a6b9ff]">NX-DOC<br />Doctor</span><span className="rounded-lg border border-nexora-violet/20 bg-nexora-violet/5 px-2 py-2 text-center font-body text-[10px] font-semibold text-nexora-violet">NX-ADM<br />Admin</span></div><div className="flex items-center justify-between"><label className="flex items-center gap-2 font-body text-xs text-nexora-muted"><input type="checkbox" defaultChecked className="h-4 w-4 rounded border-nexora-border bg-nexora-surface accent-nexora-cyan" /> Keep this demo session open</label><Link to="/auth/forgot-password" className="font-body text-xs font-semibold text-nexora-cyan hover:underline">Forgot password?</Link></div><Button type="submit" loading={isSubmitting} className="w-full" icon={LockKeyhole}>Sign in securely</Button><div className="relative py-1 text-center text-[11px] uppercase tracking-[0.16em] text-nexora-muted"><span className="relative z-10 bg-nexora-card px-3">or continue with</span><span className="absolute inset-x-0 top-1/2 border-t border-nexora-border" /></div><GoogleSignInButton onCredential={onGoogleCredential} disabled={isSubmitting} />{googleError ? <p className="text-center text-xs text-nexora-error" role="alert">{googleError}</p> : null}<p className="text-center font-body text-[11px] text-nexora-muted">Demo credentials are listed in <code className="text-nexora-cyan">test-pass.md</code>. Passwords are not persisted in browser storage.</p></form></AuthFrame>
}

export function RegisterPage() {
  const navigate = useNavigate()
  const { setDemoMessage, signInWithGoogle } = useNexora()
  const [googleError, setGoogleError] = useState('')
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(registerSchema), defaultValues: { firstName: '', lastName: '', email: '', password: '', consent: false } })
  const onSubmit = () => { setDemoMessage('Patient account created in demo mode'); navigate('/auth/sign-in') }
  const onGoogleCredential = useCallback(async (credential) => {
    setGoogleError('')
    try {
      await signInWithGoogle(credential)
      navigate('/patient/dashboard')
    } catch (error) {
      setGoogleError(error.message)
    }
  }, [navigate, signInWithGoogle])
  return <AuthFrame eyebrow="Patient registration" title="Create your care profile" description="Set up a secure demo profile so your appointments, records, and prescriptions stay connected." footer={<>Already have access? <Link className="font-semibold text-nexora-cyan hover:underline" to="/auth/sign-in">Sign in</Link></>}><form onSubmit={handleSubmit(onSubmit)} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><Field label="First name" autoComplete="given-name" error={errors.firstName?.message} {...register('firstName')} /><Field label="Last name" autoComplete="family-name" error={errors.lastName?.message} {...register('lastName')} /></div><Field label="Email address" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} /><PasswordField label="Create password" name="password" autoComplete="new-password" register={register} error={errors.password?.message} /><label className="flex items-start gap-2 font-body text-xs leading-5 text-nexora-muted"><input type="checkbox" className="mt-1 h-4 w-4 rounded border-nexora-border bg-nexora-surface accent-nexora-cyan" {...register('consent')} /><span>I understand this is a frontend simulation and contains synthetic care data only.</span></label>{errors.consent ? <p className="text-xs text-nexora-error">{errors.consent.message}</p> : null}<Button type="submit" loading={isSubmitting} className="w-full" icon={ShieldCheck}>Create patient account</Button><div className="relative py-1 text-center text-[11px] uppercase tracking-[0.16em] text-nexora-muted"><span className="relative z-10 bg-nexora-card px-3">or continue with</span><span className="absolute inset-x-0 top-1/2 border-t border-nexora-border" /></div><GoogleSignInButton onCredential={onGoogleCredential} disabled={isSubmitting} />{googleError ? <p className="text-center text-xs text-nexora-error" role="alert">{googleError}</p> : null}</form></AuthFrame>
}

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(forgotSchema), defaultValues: { email: 'alex.mercer@nexora.io' } })
  return <AuthFrame eyebrow="Account recovery" title="Reset your access" description="We will simulate sending a recovery link. No email is sent from this demo." footer={<Link className="inline-flex items-center gap-2 font-semibold text-nexora-cyan hover:underline" to="/auth/sign-in"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>}>{sent ? <div className="space-y-5"><Alert tone="success">Recovery link simulated. Continue to the reset screen to preview the next step.</Alert><Button className="w-full" onClick={() => window.location.assign('/auth/reset-password')}>Continue to reset password</Button></div> : <form onSubmit={handleSubmit(() => setSent(true))} className="space-y-4"><Field label="Email address" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} /><Button type="submit" loading={isSubmitting} className="w-full">Send recovery link</Button></form>}</AuthFrame>
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const { setDemoMessage } = useNexora()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(resetSchema) })
  const onSubmit = () => { setDemoMessage('Password reset simulated — no credential was stored'); navigate('/auth/sign-in') }
  return <AuthFrame eyebrow="Account recovery" title="Choose a new password" description="Use a strong password for the real product. This preview keeps it in memory for validation only." footer={<Link className="inline-flex items-center gap-2 font-semibold text-nexora-cyan hover:underline" to="/auth/sign-in"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>}><form onSubmit={handleSubmit(onSubmit)} className="space-y-4"><PasswordField label="New password" name="password" autoComplete="new-password" register={register} error={errors.password?.message} /><PasswordField label="Confirm password" name="confirmPassword" autoComplete="new-password" register={register} error={errors.confirmPassword?.message} /><Button type="submit" loading={isSubmitting} className="w-full">Reset password</Button></form></AuthFrame>
}
