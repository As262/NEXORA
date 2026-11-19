import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { MongoClient } from 'mongodb'
import { createServer } from 'node:http'
import { createApp } from '../server/app.js'
import { initializeDatabase } from '../server/seed.js'
import { vault } from '../server/security.js'
import { attachSignalling } from '../server/signalling.js'

// Keep test resources in the runner process, so Windows can close them directly.
export default async function setup() {
  process.env.JWT_SECRET = 'browser-test-secret-with-at-least-32-characters'
  process.env.ENCRYPTION_KEY = 'browser-test-vault-key-with-at-least-32-characters'
  process.env.FRONTEND_ORIGIN = 'http://127.0.0.1:5180'
  process.env.SEED_DEMO = 'true'
  process.env.NODE_ENV = 'test'
  process.env.PAYMENT_MODE = 'demo'
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const client = await MongoClient.connect(mongo.getUri())
  const db = client.db('browser-tests')
  const encryption = vault(process.env.ENCRYPTION_KEY)
  await initializeDatabase(db, encryption)
  // A consultation already in progress; never bypass production time rules.
  const startAt = new Date(Math.floor(Date.now() / 1800000) * 1800000)
  await db.collection('appointments').insertOne({ id: 'browser-live-consult', patientId: 'NX-PAT-892401', patientName: 'Alex Mercer', doctorId: 'dr-elena-rostova', startAt, endAt: new Date(startAt.getTime() + 1800000), date: startAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), time: startAt.toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }), active: true, status: 'confirmed', mode: 'HD video consultation', duration: '30 min', version: 0, clinical: encryption.encrypt({ reason: 'Synthetic video fixture' }), createdAt: new Date() })
  // Separate lifecycle fixture: the existing call test completes its own room.
  // A 1 ms offset keeps test-only concurrent fixtures distinct under unique keys.
  const { _id: _fixtureId, ...live } = await db.collection('appointments').findOne({ id: 'browser-live-consult' })
  await db.collection('appointments').insertOne({ ...live, id: 'browser-video-lifecycle', startAt: new Date(startAt.getTime() + 1) })
  const result = createApp({ db, encryption })
  const server = createServer(result.app)
  const io = attachSignalling(server, { db, authenticateSession: result.authenticateSession, encryption })
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(5180, '127.0.0.1', resolve) })
  return async () => {
    await new Promise(resolve => io.close(resolve))
    await client.close()
    await mongo.stop()
  }
}
