import { useMemo, useState } from 'react'
import { Grid2X2, Info, List, Mic, Search, SlidersHorizontal, Sparkles, Star, Zap } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, SectionHeading } from '../../components/ui'
import { DoctorCard, PageHeader } from '../../components/common/PortalPrimitives'
import { useNexora } from '../../context/NexoraContext'
import { specialties } from '../../data/mockData'
import { cn } from '../../utils/cn'

export function DoctorDiscoveryPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { doctors, selectDoctor, setDemoMessage } = useNexora()
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [specialty, setSpecialty] = useState('all')
  const [availability, setAvailability] = useState('today')
  const [minRating, setMinRating] = useState(4.8)
  const [view, setView] = useState('grid')
  const [sort, setSort] = useState('recommended')

  const filteredDoctors = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const results = doctors.filter((doctor) => {
      const matchesQuery = !normalized || [doctor.name, doctor.specialty, doctor.focus, doctor.role].join(' ').toLowerCase().includes(normalized)
      const matchesSpecialty = specialty === 'all' || doctor.specialty.toLowerCase().includes(specialty.toLowerCase())
      const matchesAvailability = availability === 'all' || (availability === 'today' ? doctor.nextSlot.includes('Oct 28') : availability === '24h' ? doctor.nextSlot.includes('Oct 28') || doctor.nextSlot.includes('Oct 29') : true)
      return matchesQuery && matchesSpecialty && matchesAvailability && doctor.rating >= minRating
    })
    return [...results].sort((left, right) => sort === 'price' ? left.price - right.price : sort === 'rating' ? right.rating - left.rating : right.consults - left.consults)
  }, [availability, doctors, minRating, query, sort, specialty])

  const openProfile = (doctorId) => {
    selectDoctor(doctorId)
    navigate(`/patient/doctors/${doctorId}`)
  }
  const startBooking = (doctorId) => {
    selectDoctor(doctorId)
    navigate(`/patient/booking/${doctorId}`)
  }

  const resetFilters = () => {
    setQuery('')
    setSpecialty('all')
    setAvailability('all')
    setMinRating(0)
    setDemoMessage('Discovery filters reset')
  }

  return (
    <div className="space-y-7">
      <PageHeader eyebrow="NEXORA clinical network / secure doctor discovery" title="Discover verified specialists" description="Connect with board-certified clinicians available for instant high-definition video consultation or scheduled visits across specialized care tracks." actions={<Button variant="secondary" icon={Zap} onClick={() => setDemoMessage('Rapid triage matching is simulated for this preview')}>Launch rapid triage</Button>} />
      <Card className="space-y-4 p-4 sm:p-5"><form onSubmit={(event) => { event.preventDefault(); setDemoMessage(query ? `Search applied for “${query}”` : 'Showing all specialists') }} className="relative flex flex-col gap-3 sm:flex-row"><Search className="absolute left-3 top-3.5 h-4 w-4 text-nexora-cyan" /><input value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-nexora-border bg-nexora-surface py-3 pl-9 pr-24 font-body text-sm text-nexora-text outline-none placeholder:text-[#718198] focus:border-nexora-cyan" placeholder="Search by name, symptom, or specialty..." /><div className="flex gap-2 sm:absolute sm:right-2 sm:top-2"><Button type="button" variant="secondary" size="sm" icon={Mic} onClick={() => setDemoMessage('Voice search is available in the production integration')}>Voice</Button><Button type="submit" size="sm">Search</Button></div></form><div className="flex flex-wrap items-center gap-2"><label className="relative"><span className="sr-only">Specialty</span><select value={specialty} onChange={(event) => setSpecialty(event.target.value)} className="appearance-none rounded-lg border border-nexora-border bg-nexora-hover px-3 py-2 pr-9 font-body text-xs font-semibold text-nexora-cyan outline-none"><option value="all">All specialties</option>{specialties.map((item) => <option key={item.id} value={item.label}>{item.label}</option>)}</select><SlidersHorizontal className="pointer-events-none absolute right-2 top-2.5 h-3.5 w-3.5 text-nexora-cyan" /></label><button type="button" onClick={() => setAvailability((current) => current === 'today' ? 'all' : 'today')} className={cn('rounded-lg border px-3 py-2 font-body text-xs font-semibold transition', availability === 'today' ? 'border-nexora-cyan/40 bg-nexora-cyan/10 text-nexora-cyan' : 'border-nexora-border bg-nexora-surface text-nexora-muted hover:text-nexora-text')}>Available today</button><button type="button" onClick={() => setAvailability((current) => current === '24h' ? 'all' : '24h')} className={cn('rounded-lg border px-3 py-2 font-body text-xs font-semibold transition', availability === '24h' ? 'border-nexora-blue/40 bg-nexora-blue/10 text-[#a6b9ff]' : 'border-nexora-border bg-nexora-surface text-nexora-muted hover:text-nexora-text')}>Within 24 hours</button><button type="button" onClick={() => setMinRating((current) => current ? 0 : 4.8)} className={cn('rounded-lg border px-3 py-2 font-body text-xs font-semibold transition', minRating ? 'border-nexora-warning/40 bg-nexora-warning/10 text-nexora-warning' : 'border-nexora-border bg-nexora-surface text-nexora-muted hover:text-nexora-text')}><Star className="mr-1 inline h-3.5 w-3.5 fill-current" />4.8+</button><button type="button" onClick={resetFilters} className="ml-auto rounded-lg px-3 py-2 font-body text-xs font-semibold text-nexora-cyan transition hover:bg-nexora-cyan/5">Reset filters</button></div><div className="flex flex-wrap items-center gap-2 border-t border-nexora-border pt-3"><span className="font-body text-[10px] font-semibold uppercase tracking-[0.14em] text-nexora-muted">Applied filters</span>{specialty !== 'all' ? <Badge tone="cyan">{specialty}</Badge> : null}{availability !== 'all' ? <Badge tone="blue">{availability === 'today' ? 'Available today' : 'Within 24 hours'}</Badge> : null}{minRating ? <Badge tone="warning">Rating {minRating}+</Badge> : null}{specialty === 'all' && availability === 'all' && !minRating ? <span className="font-body text-xs text-nexora-muted">No filters — showing the complete demo directory</span> : null}</div></Card>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-display text-xl font-semibold text-nexora-text">Showing {filteredDoctors.length * 12 || 0} verified specialists</h2><p className="mt-1 font-body text-xs text-nexora-cyan">14 on-call live · registry synchronized</p></div><div className="flex items-center gap-2"><label className="flex items-center gap-2 font-body text-xs text-nexora-muted"><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)} className="rounded-lg border border-nexora-border bg-nexora-card px-3 py-2 text-xs text-nexora-text outline-none"><option value="recommended">Recommended</option><option value="rating">Highest rating</option><option value="price">Lowest fee</option></select></label><div className="flex rounded-lg border border-nexora-border bg-nexora-card p-1"><button type="button" onClick={() => setView('grid')} className={cn('rounded p-1.5', view === 'grid' ? 'bg-nexora-cyan/10 text-nexora-cyan' : 'text-nexora-muted')} aria-label="Grid view"><Grid2X2 className="h-4 w-4" /></button><button type="button" onClick={() => setView('list')} className={cn('rounded p-1.5', view === 'list' ? 'bg-nexora-cyan/10 text-nexora-cyan' : 'text-nexora-muted')} aria-label="List view"><List className="h-4 w-4" /></button></div></div></div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]"><div className={cn('space-y-4', view === 'grid' && 'grid gap-4 space-y-0 md:grid-cols-2')}>{filteredDoctors.length ? filteredDoctors.map((doctor) => <DoctorCard key={doctor.id} doctor={doctor} onSelect={openProfile} onBook={startBooking} compact={view === 'list'} />) : <Card className="md:col-span-2"><div className="flex flex-col items-center py-12 text-center"><Info className="h-8 w-8 text-nexora-muted" /><h3 className="mt-4 font-display text-lg font-semibold text-nexora-text">No specialists match these filters</h3><p className="mt-2 max-w-md font-body text-sm text-nexora-muted">Try another specialty or clear the availability and rating filters to see the full synthetic directory.</p><Button variant="secondary" size="sm" className="mt-5" onClick={resetFilters}>Reset directory</Button></div></Card>}</div><div className="space-y-4"><Card className="relative overflow-hidden"><div className="absolute -right-10 -top-12 h-32 w-32 rounded-full bg-nexora-cyan/10 blur-2xl" /><Badge tone="error" dot>Rapid triage node</Badge><h3 className="mt-4 font-display text-2xl font-semibold text-nexora-text">Need an immediate consultation?</h3><p className="mt-2 font-body text-sm leading-6 text-nexora-muted">Skip scheduling. Match instantly with an on-call verified telemedicine physician.</p><div className="mt-5 grid grid-cols-2 gap-2"><div className="rounded-xl bg-nexora-surface p-3"><p className="font-body text-[10px] uppercase tracking-[0.12em] text-nexora-muted">Average wait</p><p className="mt-2 font-display text-2xl font-semibold text-nexora-cyan">4m</p></div><div className="rounded-xl bg-nexora-surface p-3"><p className="font-body text-[10px] uppercase tracking-[0.12em] text-nexora-muted">Match precision</p><p className="mt-2 font-display text-2xl font-semibold text-nexora-text">99.4%</p></div></div><Button className="mt-5 w-full" icon={Zap} onClick={() => navigate('/patient/waiting-room')}>Launch instant match</Button><p className="mt-3 text-center font-body text-[11px] text-nexora-muted">Encrypted biometric diagnostic pre-assessment included</p></Card><Card><SectionHeading title="Specialty quick browse" /><div className="mt-4 space-y-2">{specialties.map((item) => <button type="button" key={item.id} onClick={() => setSpecialty(item.label)} className="flex w-full items-center justify-between rounded-xl bg-nexora-surface px-3 py-3 text-left transition hover:bg-nexora-hover"><span className="flex items-center gap-2 font-body text-xs font-semibold text-nexora-text"><Sparkles className="h-3.5 w-3.5 text-nexora-cyan" />{item.label}</span><span className="font-body text-[10px] text-nexora-muted">{item.availability} available</span></button>)}</div></Card><Card><div className="flex gap-3"><ShieldIcon /><p className="font-body text-xs leading-5 text-nexora-muted"><strong className="text-nexora-text">100% board-certified & DEA licensed.</strong> Every specialist undergoes credential verification through the Nexora Trust Protocol.</p></div></Card></div></div>
    </div>
  )
}

function ShieldIcon() {
  return <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-nexora-success/10 text-nexora-success"><ShieldCheckIcon /></span>
}

function ShieldCheckIcon() {
  return <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
}
