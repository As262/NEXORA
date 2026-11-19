import { randomUUID } from 'node:crypto'

export function registerMedicineRoutes({ app, db, guard, audit, fail }) {
  const collection = db.collection('medicines')
  const field = (value, max) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max || [...value].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) throw fail(400, 'Provide a valid medicine name, strength and form.')
    return value.trim()
  }
  const publicEntry = ({ _id, normalized, ...entry }) => entry
  app.get('/api/v1/medicines', guard('doctor', 'admin'), async (req, res) => {
    const query = req.query.q === undefined ? '' : field(req.query.q, 80)
    const filter = req.user.role === 'admin' ? {} : { active: true }
    if (query) filter.name = { $regex: query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    const medicines = await collection.find(filter).sort({ name: 1 }).limit(100).toArray()
    res.json({ medicines: medicines.map(publicEntry), notice: 'Clinic-maintained catalog. Verify medication suitability independently; no dosing guidance is provided.' })
  })
  app.post('/api/v1/medicines', guard('admin'), async (req, res) => {
    const name = field(req.body.name, 150), strength = field(req.body.strength, 80), form = field(req.body.form, 80)
    const entry = { id: `med-${randomUUID()}`, name, strength, form, normalized: [name, strength, form].map(v => v.toLowerCase()).join('|'), active: true, version: 0, createdAt: new Date() }
    await collection.insertOne(entry)
    await audit(req.user, 'Created medicine catalog entry', entry.id)
    res.status(201).json({ medicine: publicEntry(entry) })
  })
  app.patch('/api/v1/medicines/:id', guard('admin'), async (req, res) => {
    if (!Number.isInteger(req.body.version) || typeof req.body.active !== 'boolean') throw fail(400, 'Provide the current version and catalog availability.')
    const entry = await collection.findOneAndUpdate({ id: req.params.id, version: req.body.version }, { $set: { active: req.body.active }, $inc: { version: 1 } }, { returnDocument: 'after' })
    if (!entry) throw fail(409, 'Catalog entry changed or does not exist. Refresh and retry.')
    await audit(req.user, 'Updated medicine catalog availability', entry.id)
    res.json({ medicine: publicEntry(entry) })
  })
}
