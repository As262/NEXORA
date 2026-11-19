import 'dotenv/config'
import { MongoClient } from 'mongodb'
import { createMailer } from '../server/mailer.js'
import { createSmsSender } from '../server/sms.js'
import { vault } from '../server/security.js'
import { runReminderBatch, retentionDryRun } from '../server/clinical-features.js'

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
try {
  await client.connect()
  const db = client.db(process.env.MONGODB_DB_NAME || 'nexora')
  if (process.argv.includes('--retention-dry-run')) console.log(JSON.stringify(await retentionDryRun(db)))
  else {
    const mailer = createMailer()
    try { console.log(JSON.stringify(await runReminderBatch({ db, mailer, smsSender: createSmsSender(), encryption: process.env.ENCRYPTION_KEY ? vault(process.env.ENCRYPTION_KEY) : undefined }))) } finally { mailer?.close() }
  }
} catch { console.error('Reminder operation failed. Check database and mail configuration; no credentials are logged.'); process.exitCode = 1 }
finally { await client.close() }
