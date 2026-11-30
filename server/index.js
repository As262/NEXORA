import 'dotenv/config'
import { MongoClient } from 'mongodb'
import { createServer } from 'node:http'
import { createApp } from './app.js'
import { attachSignalling } from './signalling.js'
import { initializeDatabase } from './seed.js'
import { vault } from './security.js'
import { createEmailJsMailer, createMailer } from './mailer.js'
import { runReminderBatch } from './clinical-features.js'
for (const key of ['JWT_SECRET', 'ENCRYPTION_KEY']) if (!process.env[key] || process.env[key].length < 32) throw new Error(`${key} must contain at least 32 characters`)
if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required; configure local MongoDB or Atlas.')
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 })
await client.connect()
const db = client.db(process.env.MONGODB_DB_NAME || 'nexora')
const encryption = vault(process.env.ENCRYPTION_KEY)
await initializeDatabase(db, encryption)
const mailer = createMailer()
const emailJsMailer = createEmailJsMailer()
const reminderMailer = emailJsMailer || mailer
const { app, authenticateSession, expirePaymentHolds } = createApp({ db, encryption, mailer: mailer || emailJsMailer })
const holdCleanup = setInterval(() => expirePaymentHolds().catch(() => console.error('Payment hold cleanup failed; it will retry.')), 30000)
holdCleanup.unref()
let reminderWork
const reminderTimer = process.env.REMINDERS_ENABLED === 'false' ? null : setInterval(() => {
  if (reminderWork) return
  reminderWork = runReminderBatch({ db, mailer: reminderMailer }).catch(() => console.error('Reminder worker failed; durable jobs will retry.')).finally(() => { reminderWork = undefined })
}, 60000)
reminderTimer?.unref()
const server = createServer(app)
attachSignalling(server, { db, authenticateSession, encryption })
server.listen(Number(process.env.PORT || 5000), '0.0.0.0', () => console.log(`NEXORA listening on http://localhost:${process.env.PORT || 5000}`))
async function shutdown() { clearInterval(holdCleanup); clearInterval(reminderTimer); server.close(); if (reminderWork) await reminderWork; await client.close(); process.exit(0) }
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
