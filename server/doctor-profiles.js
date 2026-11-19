import { randomUUID } from 'node:crypto'

export function registerDoctorProfileRoutes({ app, db, guard, schedulingWrite, audit, fail, text }) {
  const fields = body => {
    const value = {}
    for (const key of ['name', 'specialty', 'credentials', 'facility']) value[key] = text(body[key], 2, 160)
    for (const key of ['city', 'bio', 'npi']) value[key] = body[key] === undefined || body[key] === '' ? '' : text(body[key], 1, key === 'bio' ? 2000 : 160)
    if (!Array.isArray(body.languages) || !body.languages.length || body.languages.length > 12) throw fail(400, 'Provide one to twelve languages.')
    value.languages = [...new Set(body.languages.map(language => text(language, 2, 50)))]
    if (!Number.isInteger(body.experience) || body.experience < 0 || body.experience > 80) throw fail(400, 'Experience must be between 0 and 80 years.')
    if (!Number.isFinite(body.feeInr) || body.feeInr < 1 || body.feeInr > 100000 || Math.round(body.feeInr * 100) / 100 !== body.feeInr) throw fail(400, 'Enter a valid INR test fee with at most two decimals.')
    return { ...value, experience: body.experience, feeInr: body.feeInr, price: body.feeInr, focus: value.specialty, role: value.specialty }
  }
  const publicProfile = ({ _id, ...doctor }) => doctor
  app.post('/api/v1/admin/doctors', guard('admin'), async (req, res) => {
    const values = fields(req.body)
    const doctor = { id: `dr-${randomUUID()}`, ...values, approved: false, version: 0, timezone: 'Asia/Kolkata', slotMinutes: 30, bufferMinutes: 0,
      leaves: [], slots: {}, tags: [], rating: null, consults: 0, image: '', heroImage: '', verified: 'Approval pending',
      availability: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day => ({ day, active: false, blocks: [] })), createdAt: new Date() }
    await schedulingWrite(req.user, async session => { await db.collection('doctors').insertOne(doctor, { session }) })
    await audit(req.user, 'Created doctor profile', doctor.id)
    res.status(201).json({ doctor: publicProfile(doctor) })
  })
  app.put('/api/v1/admin/doctors/:id', guard('admin'), async (req, res) => {
    const values = fields(req.body)
    if (!Number.isInteger(req.body.version) || req.body.version < 0) throw fail(400, 'Provide the current profile version.')
    const doctor = await schedulingWrite(req.user, async session => {
      const current = await db.collection('doctors').findOne({ id: req.params.id }, { session })
      if (!current) throw fail(404, 'Doctor profile not found.')
      if ((current.version || 0) !== req.body.version) throw fail(409, 'Doctor profile changed. Refresh before editing.')
      return db.collection('doctors').findOneAndUpdate({ id: current.id }, { $set: values, $inc: { version: 1 } }, { session, returnDocument: 'after' })
    })
    await audit(req.user, 'Updated doctor profile', doctor.id)
    res.json({ doctor: publicProfile(doctor) })
  })
}
