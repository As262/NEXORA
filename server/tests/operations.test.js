import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import { exportBackup, restoreBackup } from '../backup.js'
import { slotsForDate, validateScheduleSettings, intervalsConflict, consultationOpen } from '../scheduling.js'

test('encrypted snapshot restores dates/indexes into a fresh database and excludes authentication sessions', { timeout: 120000 }, async () => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const client = await MongoClient.connect(mongo.getUri())
  try {
    const source = client.db('source'), target = client.db('source_restore_test')
    await source.collection('users').insertOne({ id: 'private-user', at: new Date('2026-11-09T10:00:00Z') })
    // MongoDB's initial find batch is limited to 101 documents.
    await source.collection('users').insertMany(Array.from({ length: 110 }, (_, index) => ({ id: `fixture-${index}` })))
    await source.collection('users').createIndex({ id: 1 }, { unique: true })
    await source.collection('sessions').insertOne({ secret: 'must-not-restore' })
    const key = 'backup-test-random-key-with-more-than-32-characters'
    const archive = await exportBackup(source, key)
    assert.ok(!archive.includes('private-user'))
    assert.ok(!archive.includes('must-not-restore'))
    await assert.rejects(restoreBackup(target, archive.slice(0, -5) + 'AAAAA', key))
    await assert.rejects(restoreBackup(target, archive, 'wrong-key-with-at-least-32-characters'))
    await assert.rejects(restoreBackup(source, archive, key), /separate database/)
    const restored = await restoreBackup(target, archive, key)
    assert.equal(restored.documents, 111)
    assert.equal((await target.collection('users').findOne({ id: 'private-user' })).at.toISOString(), '2026-11-09T10:00:00.000Z')
    assert.equal(await target.collection('sessions').countDocuments(), 0)
    await assert.rejects(target.collection('users').insertOne({ id: 'private-user' }), e => e.code === 11000)
    await assert.rejects(restoreBackup(target, archive, key), /empty/)
  } finally { await client.close(); await mongo.stop() }
})

test('duration, buffer and leave settings preserve IST instants and reject invalid schedules', () => {
  const doctor = { slotMinutes: 60, bufferMinutes: 30, availability: [{ day: 'Monday', active: true, blocks: ['09:00 AM – 12:00 PM'] }] }
  const now = new Date('2026-11-08T00:00:00Z')
  const slots = slotsForDate(doctor, '2026-11-09', now)
  assert.deepEqual(slots.map(s => s.time), ['09:00 AM', '10:30 AM'])
  assert.equal(slots[0].startAt.toISOString(), '2026-11-09T03:30:00.000Z')
  assert.equal(slots[0].endAt.toISOString(), '2026-11-09T04:30:00.000Z')
  assert.equal(slots[0].busyUntil.toISOString(), '2026-11-09T05:00:00.000Z')
  assert.equal(slotsForDate({ ...doctor, leaves: ['2026-11-09'] }, '2026-11-09', now).length, 0)
  assert.equal(validateScheduleSettings({ slotMinutes: 60, bufferMinutes: 30, leaves: ['2026-11-09'] }), true)
  for (const value of [{ slotMinutes: 15 }, { bufferMinutes: -1 }, { leaves: ['2026-02-31'] }, { leaves: ['2026-11-09', '2026-11-09'] }]) assert.equal(validateScheduleSettings(value), false)
  const appointment = { ...slots[0], doctorId: 'd', patientId: 'p' }
  const insideBuffer = { startAt: new Date('2026-11-09T04:30:00Z'), endAt: new Date('2026-11-09T05:00:00Z') }
  assert.equal(intervalsConflict(appointment, insideBuffer, 'd', 'other'), true)
  assert.equal(intervalsConflict(appointment, insideBuffer, 'other', 'p'), false)
  assert.equal(consultationOpen({ ...appointment, active: true, status: 'payment_pending', mode: 'HD video consultation' }, slots[0].startAt), false)
})
