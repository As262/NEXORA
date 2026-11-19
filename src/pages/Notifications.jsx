import { useState } from 'react'
import { Alert, Button, Card } from '../components/ui'
import { PageHeader } from '../components/common/PortalPrimitives'
import { useNexora } from '../context/NexoraContext'
export function Notifications() {
  const { notifications, mutate } = useNexora()
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async id => { setBusy(true); setError(''); try { await mutate(`/notifications/${id}`, {}, 'PATCH') } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const visible = notifications.filter(n => filter === 'all' || !n.read)
  return <div className="space-y-6"><PageHeader title="Notifications" description="Appointment changes, care records and account updates." actions={<Button variant="secondary" disabled={busy || !notifications.some(n => !n.read)} onClick={() => save('all')}>Mark all as read</Button>} />{error && <Alert tone="error">{error}</Alert>}<div className="flex gap-3"><Button variant={filter === 'all' ? 'primary' : 'secondary'} onClick={() => setFilter('all')}>All updates</Button><Button variant={filter === 'unread' ? 'primary' : 'secondary'} onClick={() => setFilter('unread')}>Unread</Button></div>{!visible.length && <Card>{filter === 'unread' ? 'You are caught up. No unread notifications.' : 'No notifications yet. Updates will appear here as you use the service.'}</Card>}{visible.map(n => <Card key={n.id}><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-semibold">{!n.read && <span aria-label="Unread" className="mr-2 inline-block h-2 w-2 rounded-full bg-nexora-cyan" />}{n.title}</h2><p className="mt-2 text-sm text-nexora-muted">{n.message}</p><p className="mt-3 text-xs text-nexora-muted">{n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : n.time}</p></div>{!n.read && <Button variant="secondary" size="sm" disabled={busy} onClick={() => save(n.id)}>Mark as read</Button>}</div></Card>)}</div>
}
