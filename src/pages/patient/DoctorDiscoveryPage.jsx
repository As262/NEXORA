import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Button, Card, Field } from '../../components/ui'
import { DoctorCard, PageHeader } from '../../components/common/PortalPrimitives'
import { useNexora } from '../../context/NexoraContext'

const slotInstant = (date, time) => {
  const m = /^(\d{1,2}):(\d{2}) (AM|PM)$/.exec(time)
  if (!m) return Infinity
  return Date.parse(`${date}T${String(Number(m[1]) % 12 + (m[3] === 'PM' ? 12 : 0)).padStart(2, '0')}:${m[2]}:00+05:30`)
}
export function DoctorDiscoveryPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { doctors, selectDoctor, refresh } = useNexora()
  const query = params.get('q') || ''
  const [specialty, setSpecialty] = useState('')
  const [language, setLanguage] = useState('')
  const [city, setCity] = useState('')
  const [maxFee, setMaxFee] = useState('')
  const [availability, setAvailability] = useState('all')
  const [minRating, setMinRating] = useState(false)
  const [sort, setSort] = useState('next')
  const [error, setError] = useState('')
  const [refreshStatus, setRefreshStatus] = useState('idle')
  const [view, setView] = useState('grid')
  const next = d => Math.min(...Object.entries(d.slots || {}).flatMap(([date, times]) => times.map(t => slotInstant(date, t))))
  const filtered = useMemo(() => {
    const now = Date.now(), today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
    return doctors.filter(d => {
      const dates = Object.entries(d.slots || {}).filter(([, times]) => times.length)
      const inWindow = availability === 'all' || (availability === 'today' ? dates.some(([date]) => date === today) : dates.some(([date, times]) => times.some(t => slotInstant(date, t) >= now && slotInstant(date, t) <= now + 86400000)))
      return [d.name, d.specialty, d.focus, d.facility, d.city].join(' ').toLowerCase().includes(query.toLowerCase()) && (!specialty || d.specialty === specialty) && (!language || d.languages?.includes(language)) && (!city || `${d.city || ''} ${d.facility || ''}`.toLowerCase().includes(city.toLowerCase())) && (maxFee === '' || d.price <= Number(maxFee)) && (!minRating || d.rating >= 4.8) && inWindow
    }).sort((a, b) => sort === 'price' ? a.price - b.price : sort === 'rating' ? b.rating - a.rating : next(a) - next(b))
  }, [doctors, query, specialty, language, city, maxFee, minRating, availability, sort])
  const refreshAvailability = async () => {
    setRefreshStatus('loading')
    setError('')
    try {
      await refresh()
      setRefreshStatus('success')
    } catch (error) {
      setError(error.message)
      setRefreshStatus('idle')
    }
  }
  const reset = () => { setParams({}); setSpecialty(''); setLanguage(''); setCity(''); setMaxFee(''); setAvailability('all'); setMinRating(false); setSort('next') }
  const select = (id, route) => { selectDoctor(id); navigate(`/patient/${route}/${id}`) }
  const selectClass = 'mt-2 w-full rounded-lg border border-nexora-border bg-nexora-surface p-3 text-sm text-nexora-text'
  return <div className="space-y-6">
    <PageHeader
      title="Discover specialists"
      description="Search the approved doctor directory. All available appointment times are in Asia/Kolkata (IST)."
      actions={
        <Button variant="secondary" loading={refreshStatus === 'loading'} onClick={refreshAvailability}>
          {refreshStatus === 'loading' ? 'Refreshing availability…' : 'Refresh availability'}
        </Button>
      }
    />
    <p role="status" className={refreshStatus === 'success' ? 'text-sm text-nexora-muted' : 'sr-only'}>
      {refreshStatus === 'success' && 'Availability refreshed.'}
    </p>
    {error && <p role="alert" className="text-nexora-error">{error}</p>}
    <Card><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"><Field label="Search doctors" value={query} onChange={e => setParams(e.target.value ? { q: e.target.value } : {})} /><label className="text-sm text-nexora-muted">Specialty<select aria-label="Specialty" className={selectClass} value={specialty} onChange={e => setSpecialty(e.target.value)}><option value="">All specialties</option>{[...new Set(doctors.map(d => d.specialty))].map(v => <option key={v}>{v}</option>)}</select></label><label className="text-sm text-nexora-muted">Language<select aria-label="Language" className={selectClass} value={language} onChange={e => setLanguage(e.target.value)}><option value="">All languages</option>{[...new Set(doctors.flatMap(d => d.languages || []))].map(v => <option key={v}>{v}</option>)}</select></label><Field label="City or facility" value={city} onChange={e => setCity(e.target.value)} /><Field label="Maximum fee (INR)" type="number" min="0" value={maxFee} onChange={e => setMaxFee(e.target.value)} /><label className="text-sm text-nexora-muted">Sort by<select aria-label="Sort doctors" className={selectClass} value={sort} onChange={e => setSort(e.target.value)}><option value="next">Next available slot</option><option value="price">Lowest fee</option><option value="rating">Highest rating</option></select></label></div><div className="mt-5 flex flex-wrap gap-3"><Button aria-pressed={availability === 'today'} variant={availability === 'today' ? 'primary' : 'secondary'} onClick={() => setAvailability(availability === 'today' ? 'all' : 'today')}>Available today</Button><Button aria-pressed={availability === '24h'} variant={availability === '24h' ? 'primary' : 'secondary'} onClick={() => setAvailability(availability === '24h' ? 'all' : '24h')}>Within 24 hours</Button><Button aria-pressed={minRating} variant={minRating ? 'primary' : 'secondary'} onClick={() => setMinRating(v => !v)}>Rating 4.8+</Button><Button variant="ghost" onClick={reset}>Reset filters</Button></div></Card><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl text-nexora-text">Showing {filtered.length} specialists</h2><Button variant="secondary" onClick={() => setView(v => v === 'grid' ? 'list' : 'grid')}>{view === 'grid' ? 'List view' : 'Grid view'}</Button></div><div className={view === 'grid' ? 'grid gap-4 md:grid-cols-2' : 'space-y-4'}>{filtered.map(d => <DoctorCard key={d.id} doctor={d} compact={view === 'list'} onSelect={id => select(id, 'doctors')} onBook={id => select(id, 'booking')} />)}</div>{!filtered.length && <Card><p>No specialists match these filters.</p><Button className="mt-3" variant="secondary" onClick={reset}>Reset directory</Button></Card>}</div>
}
