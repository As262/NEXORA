// Availability uses one explicit IANA zone. UTC instants are the booking keys.
export function timeLabel(minutes) {
  return `${String(Math.floor(minutes / 60) % 12 || 12).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')} ${minutes < 720 ? 'AM' : 'PM'}`
}
function parseTime(label) {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(label.trim())
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12 || Number(match[2]) > 59) throw new Error('Invalid availability time')
  return (Number(match[1]) % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(match[2])
}
export function slotsForDate(doctor, date, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return []
  const day = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date || day > new Date(now.getTime() + 90 * 86400000)) return []
  const rule = doctor.availability.find(r => r.day === day.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }))
  if (!rule?.active || doctor.leaves?.includes(date)) return []
  const result = []
  const duration = doctor.slotMinutes ?? 30
  const buffer = doctor.bufferMinutes ?? 0
  if (![30, 60].includes(duration) || ![0, 30].includes(buffer)) return []
  for (const block of rule.blocks) {
    const [from, to] = block.split(/\s+[–-]\s+/)
    const end = parseTime(to)
    for (let minute = parseTime(from); minute + duration + buffer <= end; minute += duration + buffer) {
      // Asia/Kolkata is UTC+05:30, with no DST. Other zones are deliberately rejected.
      const startAt = new Date(Date.parse(`${date}T00:00:00Z`) + (minute - 330) * 60000)
      if (startAt > now) result.push({ date, time: timeLabel(minute), startAt, endAt: new Date(startAt.getTime() + duration * 60000), busyUntil: new Date(startAt.getTime() + (duration + buffer) * 60000), duration: `${duration} min` })
    }
  }
  return result
}
export function validateAvailability(rules) {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
  if (!Array.isArray(rules) || rules.length !== 7 || new Set(rules.map(r => r?.day)).size !== 7) return false
  try {
    return rules.every(r => {
      if (!days.includes(r.day) || typeof r.active !== 'boolean' || !Array.isArray(r.blocks) || r.blocks.length > 4 || (r.active && !r.blocks.length)) return false
      const ranges = r.blocks.map(b => {
        if (typeof b !== 'string') throw new Error('Invalid block')
        const parts = b.split(/\s+[–-]\s+/)
        if (parts.length !== 2) throw new Error('Invalid block')
        return parts.map(parseTime)
      }).sort((a, b) => a[0] - b[0])
      return ranges.every(([start, end], i) => start % 30 === 0 && end % 30 === 0 && start < end && end - start >= 30 && (i === 0 || start >= ranges[i - 1][1]))
    })
  } catch { return false }
}

// One policy is shared by REST and the signalling server; dates are UTC instants.
export function consultationOpen(appointment, now = new Date()) {
  return Boolean(appointment?.active && appointment.status === 'confirmed' && appointment.mode === 'HD video consultation'
    && now.getTime() >= new Date(appointment.startAt).getTime() - 15 * 60000
    && now.getTime() <= new Date(appointment.endAt).getTime() + 30 * 60000)
}

export function validateScheduleSettings({ slotMinutes = 30, bufferMinutes = 0, leaves = [] }) {
  return [30, 60].includes(slotMinutes) && [0, 30].includes(bufferMinutes)
    && Array.isArray(leaves) && leaves.length <= 366 && new Set(leaves).size === leaves.length
    && leaves.every(date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
      && !Number.isNaN(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date)
}

// Doctor recovery time is reserved separately; patients can see another clinician
// as soon as their own consultation ends. Missing legacy buffer equals zero.
export function intervalsConflict(appointment, slot, doctorId, patientId) {
  const start = +new Date(appointment.startAt), end = +new Date(appointment.endAt)
  const slotStart = +new Date(slot.startAt), slotEnd = +new Date(slot.endAt)
  return (appointment.doctorId === doctorId && start < +new Date(slot.busyUntil || slot.endAt)
    && +new Date(appointment.busyUntil || appointment.endAt) > slotStart)
    || (appointment.patientId === patientId && start < slotEnd && end > slotStart)
}
