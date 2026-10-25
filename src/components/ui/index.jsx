import { Check, CircleAlert, Info, LoaderCircle, X } from 'lucide-react'
import { cn } from '../../utils/cn'

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className,
  loading = false,
  icon: Icon,
  type = 'button',
  ...props
}) {
  const variants = {
    primary: 'bg-nexora-cyan text-nexora-canvas shadow-[0_0_22px_rgba(66,232,245,0.24)] hover:bg-[#72f1fa] hover:shadow-[0_0_28px_rgba(66,232,245,0.38)]',
    secondary: 'border border-nexora-border bg-nexora-card text-nexora-text hover:border-nexora-blue hover:bg-nexora-hover',
    ghost: 'bg-transparent text-nexora-muted hover:bg-nexora-cyan/5 hover:text-nexora-cyan',
    danger: 'border border-nexora-error/40 bg-nexora-error/10 text-nexora-error hover:bg-nexora-error/20',
    violet: 'bg-nexora-violet text-nexora-canvas shadow-[0_0_22px_rgba(167,139,250,0.22)] hover:bg-[#baa4ff]',
  }
  const sizes = {
    sm: 'px-3 py-2 text-xs',
    md: 'px-4 py-2.5 text-sm',
    lg: 'px-5 py-3 text-sm',
    icon: 'h-10 w-10 p-0',
  }

  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-nexora-cyan/70 focus-visible:ring-offset-2 focus-visible:ring-offset-nexora-canvas',
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : null}
      {children}
    </button>
  )
}

export function Card({ children, className, interactive = false, ...props }) {
  return (
    <section
      className={cn(
        'rounded-2xl border border-nexora-border/80 bg-nexora-card/85 p-5 shadow-[0_16px_50px_rgba(0,0,0,0.12)] backdrop-blur-xl',
        interactive && 'transition duration-300 hover:-translate-y-0.5 hover:border-nexora-blue/50 hover:bg-nexora-hover/90',
        className,
      )}
      {...props}
    >
      {children}
    </section>
  )
}

export function Badge({ children, tone = 'default', dot = false, className }) {
  const tones = {
    default: 'border-nexora-border bg-nexora-surface text-nexora-muted',
    cyan: 'border-nexora-cyan/20 bg-nexora-cyan/10 text-nexora-cyan',
    blue: 'border-nexora-blue/25 bg-nexora-blue/10 text-[#9db6ff]',
    violet: 'border-nexora-violet/25 bg-nexora-violet/10 text-nexora-violet',
    success: 'border-nexora-success/25 bg-nexora-success/10 text-nexora-success',
    warning: 'border-nexora-warning/25 bg-nexora-warning/10 text-nexora-warning',
    error: 'border-nexora-error/25 bg-nexora-error/10 text-nexora-error',
  }
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-body text-[11px] font-semibold tracking-wide', tones[tone], className)}>
      {dot ? <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" /> : null}
      {children}
    </span>
  )
}

export function Avatar({ name, src, size = 'md', status = false, className }) {
  const sizes = {
    sm: 'h-9 w-9 text-xs',
    md: 'h-12 w-12 text-sm',
    lg: 'h-20 w-20 text-lg',
    xl: 'h-28 w-28 text-2xl',
  }
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  return (
    <div className={cn('relative shrink-0', className)}>
      <div className={cn('overflow-hidden rounded-2xl border border-nexora-border bg-gradient-to-br from-nexora-blue/30 via-nexora-card to-nexora-cyan/10', sizes[size])}>
        {src ? <img src={src} alt={name} className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center font-display font-bold text-nexora-cyan">{initials}</div>}
      </div>
      {status ? <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-4 border-nexora-card bg-nexora-success" aria-label="Online" /> : null}
    </div>
  )
}

export function Field({ label, error, hint, className, ...props }) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      {label ? <span className="block font-body text-xs font-semibold uppercase tracking-[0.12em] text-nexora-muted">{label}</span> : null}
      <input
        className={cn(
          'w-full rounded-lg border border-nexora-border bg-nexora-surface px-3.5 py-3 font-body text-sm text-nexora-text outline-none placeholder:text-[#718198] transition focus:border-nexora-cyan focus:ring-4 focus:ring-nexora-cyan/10 disabled:cursor-not-allowed disabled:opacity-60',
          error && 'border-nexora-error focus:border-nexora-error focus:ring-nexora-error/10',
        )}
        {...props}
      />
      {hint ? <span className="block text-xs text-nexora-muted">{hint}</span> : null}
      {error ? <span className="block text-xs text-nexora-error">{error}</span> : null}
    </label>
  )
}

export function Textarea({ label, error, hint, className, ...props }) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      {label ? <span className="block font-body text-xs font-semibold uppercase tracking-[0.12em] text-nexora-muted">{label}</span> : null}
      <textarea
        className={cn(
          'min-h-28 w-full resize-y rounded-lg border border-nexora-border bg-nexora-surface px-3.5 py-3 font-body text-sm text-nexora-text outline-none placeholder:text-[#718198] transition focus:border-nexora-cyan focus:ring-4 focus:ring-nexora-cyan/10',
          error && 'border-nexora-error focus:border-nexora-error focus:ring-nexora-error/10',
        )}
        {...props}
      />
      {hint ? <span className="block text-xs text-nexora-muted">{hint}</span> : null}
      {error ? <span className="block text-xs text-nexora-error">{error}</span> : null}
    </label>
  )
}

export function SectionHeading({ eyebrow, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div>
        {eyebrow ? <p className="mb-1 font-body text-[11px] font-bold uppercase tracking-[0.16em] text-nexora-cyan">{eyebrow}</p> : null}
        <h2 className="font-display text-xl font-semibold tracking-tight text-nexora-text sm:text-2xl">{title}</h2>
        {description ? <p className="mt-1 max-w-2xl font-body text-sm leading-6 text-nexora-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function StatCard({ label, value, detail, icon: Icon, tone = 'cyan', action }) {
  const tones = {
    cyan: 'text-nexora-cyan bg-nexora-cyan/10',
    blue: 'text-[#9db6ff] bg-nexora-blue/10',
    violet: 'text-nexora-violet bg-nexora-violet/10',
    success: 'text-nexora-success bg-nexora-success/10',
    warning: 'text-nexora-warning bg-nexora-warning/10',
  }
  return (
    <Card interactive className="flex min-h-36 flex-col justify-between p-4">
      <div className="flex items-start justify-between gap-3">
        <span className="font-body text-[11px] font-semibold uppercase tracking-[0.13em] text-nexora-muted">{label}</span>
        {Icon ? <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', tones[tone])}><Icon className="h-4 w-4" /></span> : null}
      </div>
      <div className="mt-5">
        <p className="font-display text-2xl font-semibold tracking-tight text-nexora-text">{value}</p>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-nexora-muted">
          <span>{detail}</span>
          {action ? <span className="text-nexora-cyan">{action}</span> : null}
        </div>
      </div>
    </Card>
  )
}

export function EmptyState({ icon: Icon = Info, title, description, action }) {
  return (
    <Card className="flex flex-col items-center justify-center py-12 text-center">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-nexora-surface text-nexora-cyan"><Icon className="h-5 w-5" /></span>
      <h3 className="font-display text-lg font-semibold text-nexora-text">{title}</h3>
      <p className="mt-2 max-w-md font-body text-sm leading-6 text-nexora-muted">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </Card>
  )
}

export function Modal({ title, description, onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#03050b]/80 p-4 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-nexora-cyan/25 bg-nexora-hover shadow-photon">
        <div className="flex items-start justify-between gap-4 border-b border-nexora-border p-5">
          <div>
            <h2 className="font-display text-xl font-semibold text-nexora-text">{title}</h2>
            {description ? <p className="mt-1 font-body text-sm text-nexora-muted">{description}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-nexora-muted transition hover:bg-nexora-card hover:text-nexora-text" aria-label="Close dialog"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t border-nexora-border p-5">{footer}</div> : null}
      </div>
    </div>
  )
}

export function Alert({ children, tone = 'info', onClose }) {
  const Icon = tone === 'error' ? CircleAlert : tone === 'success' ? Check : Info
  const style = tone === 'error' ? 'border-nexora-error/30 bg-nexora-error/10 text-nexora-error' : tone === 'success' ? 'border-nexora-success/30 bg-nexora-success/10 text-nexora-success' : 'border-nexora-blue/30 bg-nexora-blue/10 text-[#b7c7ff]'
  return (
    <div className={cn('flex items-start gap-3 rounded-xl border px-4 py-3 font-body text-sm', style)} role="status">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="flex-1">{children}</div>
      {onClose ? <button type="button" onClick={onClose} aria-label="Dismiss message" className="opacity-70 transition hover:opacity-100"><X className="h-4 w-4" /></button> : null}
    </div>
  )
}

export function ProgressBar({ value, tone = 'cyan' }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-nexora-surface" aria-label={`${value}% complete`}>
      <div className={cn('h-full rounded-full transition-all', tone === 'violet' ? 'bg-nexora-violet' : tone === 'blue' ? 'bg-nexora-blue' : 'bg-nexora-cyan')} style={{ width: `${value}%` }} />
    </div>
  )
}
