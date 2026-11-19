import { randomUUID } from 'node:crypto'
import { doctors, availabilityBlocks, patientProfile, records, prescriptions } from '../src/data/mockData.js'
import { hashPassword } from './security.js'

export async function initializeDatabase(db, encryption) {
  await Promise.all([
    db.collection('users').createIndex({ email: 1 }, { unique: true }),
    db.collection('users').createIndex({ id: 1 }, { unique: true }),
    db.collection('users').createIndex({ googleId: 1 }, { unique: true, sparse: true }),
    db.collection('users').createIndex({ doctorId: 1 }, { unique: true, sparse: true }),
    db.collection('doctors').createIndex({ id: 1 }, { unique: true }),
    db.collection('appointments').createIndex({ doctorId: 1, startAt: 1 }, { unique: true, partialFilterExpression: { active: true } }),
    db.collection('appointments').createIndex({ patientId: 1, startAt: 1 }, { unique: true, partialFilterExpression: { active: true } }),
    db.collection('appointments').createIndex({ patientId: 1, createdAt: -1 }),
    db.collection('sessions').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('resetTokens').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('payments').createIndex({ id: 1 }, { unique: true }),
    db.collection('payments').createIndex({ patientId: 1, requestId: 1 }, { unique: true }),
    db.collection('payments').createIndex({ orderId: 1 }, { unique: true, sparse: true }),
    db.collection('payments').createIndex({ providerPaymentId: 1 }, { unique: true, sparse: true }),
    db.collection('appointments').createIndex({ status: 1, holdExpiresAt: 1 }),
    db.collection('consultFiles').createIndex({ id: 1 }, { unique: true }),
    db.collection('consultFiles').createIndex({ appointmentId: 1, createdAt: 1 }),
    db.collection('reminderJobs').createIndex({ status: 1, nextAttemptAt: 1 }),
    db.collection('medicines').createIndex({ normalized: 1 }, { unique: true }),
    db.collection('medicines').createIndex({ id: 1 }, { unique: true }),
    db.collection('smsChallenges').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('smsRateWindows').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('records').createIndex({ 'sharedWith.doctorUserId': 1 }),
  ])
  await db.collection('scheduleLocks').updateOne({ _id: 'scheduling' }, { $setOnInsert: { revision: 0 } }, { upsert: true })
  for (const clinician of await db.collection('users').find({ role: 'doctor', doctorId: { $exists: true } }).toArray()) await db.collection('doctors').updateOne({ id: clinician.doctorId, ownerUserId: { $exists: false } }, { $set: { ownerUserId: clinician.id } })
  for (const doctor of doctors) {
    await db.collection('doctors').updateOne({ id: doctor.id }, { $setOnInsert: { ...doctor, slots: {}, timezone: 'Asia/Kolkata', approved: true, availability: availabilityBlocks } }, { upsert: true })
    // Educational TEST fees are deliberately INR values, not currency conversion.
    await db.collection('doctors').updateOne({ id: doctor.id, feeInr: { $exists: false } }, { $set: { feeInr: doctor.price } })
  }
  if (process.env.SEED_DEMO !== 'true') return
  const accounts = [
    { id: 'NX-PAT-892401', role: 'patient', name: 'Alex Mercer', email: 'alex.mercer@nexora.io', password: 'NexoraPatient2026!', profile: patientProfile },
    { id: 'NX-DOC-890214', role: 'doctor', name: 'Dr. Elena Rostova', email: 'elena.rostova@nexora.io', password: 'NexoraDoctor2026!', doctorId: 'dr-elena-rostova' },
    { id: 'NX-ADM-0001', role: 'admin', name: 'Maya Chen', email: 'maya.chen@nexora.io', password: 'NexoraAdmin2026!' },
  ]
  for (const { password, profile, ...account } of accounts) {
    await db.collection('users').updateOne({ email: account.email }, { $setOnInsert: { ...account, passwordHash: await hashPassword(password), profileEncrypted: encryption.encrypt(profile || {}), createdAt: new Date() } }, { upsert: true })
    if (account.doctorId) await db.collection('doctors').updateOne({ id: account.doctorId, ownerUserId: { $exists: false } }, { $set: { ownerUserId: account.id } })
  }
  for (const [collection, items] of [['records', records], ['prescriptions', prescriptions]]) {
    for (const item of items) await db.collection(collection).updateOne({ id: item.id }, { $setOnInsert: { id: item.id, patientId: accounts[0].id, doctorId: item.doctorId || 'dr-elena-rostova', encrypted: encryption.encrypt(item), createdAt: new Date(), verification: randomUUID() } }, { upsert: true })
  }
}
