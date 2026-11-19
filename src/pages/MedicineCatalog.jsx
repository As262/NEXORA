import { useEffect, useState } from 'react'
import { Alert, Button, Card, Field } from '../components/ui'
import { PageHeader } from '../components/common/PortalPrimitives'
import { getJson, postJson, updateJson } from '../services/api'
export function MedicationField() {
  const [items, setItems] = useState([])
  const [medication, setMedication] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { getJson('/medicines').then(r => setItems(r.medicines.filter(m => m.active))).catch(e => setError(e.message)) }, [])
  return <><label className="block text-sm text-nexora-muted">Medicine catalogue (optional)<select aria-label="Medicine catalogue" className="mt-2 w-full rounded-lg bg-nexora-surface p-3" defaultValue="" onChange={e => { const item = items.find(m => m.id === e.target.value); if (item) setMedication([item.name, item.strength, item.form].filter(Boolean).join(' ')) }}><option value="">Choose a catalogue entry or enter medication below</option>{items.map(m => <option key={m.id} value={m.id}>{m.name} {m.strength} {m.form}</option>)}</select></label>{error && <p className="text-sm text-nexora-warning">Catalogue unavailable: {error}. You can enter medication manually.</p>}<Field label="Medication" name="medication" required minLength={2} maxLength={200} value={medication} onChange={e => setMedication(e.target.value)} /><p className="text-xs text-nexora-muted">Catalogue entries identify medicines only. The prescribing clinician must independently choose and verify dosage, duration and suitability.</p></>
}
export function MedicineCatalog() {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const reload = async () => { setItems((await getJson('/medicines')).medicines) }
  useEffect(() => { getJson('/medicines').then(r => setItems(r.medicines)).catch(e => setError(e.message)) }, [])
  return <div className="space-y-6"><PageHeader title="Medicine catalogue" description="Maintain medicine names, strengths and forms for clinician selection. This catalogue does not recommend treatment or doses." actions={<Button variant="secondary" onClick={async () => { try { await reload(); setError('') } catch (e) { setError(e.message) } }}>Refresh catalogue</Button>} />{error && <Alert tone="error">{error}</Alert>}<Card><form className="grid gap-4 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); const form = e.currentTarget; setBusy(true); setError(''); try { await postJson('/medicines', Object.fromEntries(new FormData(form))); await reload(); form.reset() } catch (e) { setError(e.message) } finally { setBusy(false) } }}><Field label="Medicine name" name="name" required minLength={2} maxLength={100} /><Field label="Strength" name="strength" maxLength={60} required /><Field label="Form" name="form" maxLength={60} required /><Button type="submit" loading={busy}>Add medicine</Button></form></Card><Field label="Search catalogue" value={query} onChange={e => setQuery(e.target.value)} />{items.filter(m => `${m.name} ${m.strength} ${m.form}`.toLowerCase().includes(query.toLowerCase())).map(m => <Card key={m.id}><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg text-nexora-text">{m.name} {m.strength}</h2><p className="text-sm text-nexora-muted">{m.form} · {m.active ? 'Active' : 'Inactive'}</p></div><Button variant="secondary" loading={busy} onClick={async () => { setBusy(true); setError(''); try { await updateJson(`/medicines/${m.id}`, { active: !m.active, version: m.version }); await reload() } catch (e) { setError(e.message) } finally { setBusy(false) } }}>{m.active ? 'Deactivate medicine' : 'Activate medicine'}</Button></div></Card>)}{!items.length && <Card>No catalogue entries yet. Clinicians can enter medication manually.</Card>}</div>
}
