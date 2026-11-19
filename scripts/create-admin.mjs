import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { MongoClient } from 'mongodb'
import { hashPassword, vault } from '../server/security.js'
const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME, MONGODB_URI, ENCRYPTION_KEY } = process.env
if (!ADMIN_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL) || !ADMIN_NAME || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 12 || !MONGODB_URI || !ENCRYPTION_KEY || ENCRYPTION_KEY.length < 32) {
  console.error('Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD (12+ characters) in your private .env, with MongoDB and encryption configured.'); process.exit(1)
}
const client = new MongoClient(MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
try {
  await client.connect()
  const db = client.db(process.env.MONGODB_DB_NAME || 'nexora')
  const email = ADMIN_EMAIL.trim().toLowerCase()
  if (await db.collection('users').findOne({ email })) throw new Error('An account already exists with that email. No role or password was changed.')
  await db.collection('users').insertOne({ id: `NX-ADM-${randomUUID()}`, name: ADMIN_NAME.trim(), email, role: 'admin', passwordHash: await hashPassword(ADMIN_PASSWORD), profileEncrypted: vault(ENCRYPTION_KEY).encrypt({}), createdAt: new Date() })
  console.log('Administrator created. Sign in with your configured email/password. Remove ADMIN_PASSWORD from .env afterward.')
} catch (e) { console.error(e.code ? `Administrator setup failed (${e.code}). Check database access and duplicate accounts.` : e.message); process.exitCode = 1 } finally { await client.close() }
