import 'dotenv/config'
import { MongoClient } from 'mongodb'
const uri = process.env.MONGODB_URI
if (!uri || /<[^>]+>/.test(uri)) { console.error('Set MONGODB_URI in .env using the Atlas Drivers connection string.'); process.exit(1) }
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000 })
const deadline = setTimeout(() => { console.error('MongoDB connection timed out. Check DNS/network access, Atlas IP allowlist and cluster availability.'); process.exit(1) }, 20000)
try {
  await client.connect()
  const db = client.db(process.env.MONGODB_DB_NAME || 'nexora')
  await db.command({ ping: 1 })
  console.log(`MongoDB connected successfully. Database: ${db.databaseName}`)
  console.log(`Collections: ${(await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name).join(', ') || '(none yet; created on application startup)'}`)
} catch (error) {
  console.error(`MongoDB connection failed (${error.code || error.name}).`)
  console.error(error.code === 18 || (error.code === 8000 && /auth/i.test(error.message)) ? 'Authentication failed. Check Atlas Database Access user/password (not your Atlas website login) and URL-encode special password characters.' : 'Check the Atlas Drivers hostname, IP access list, credentials, and network/DNS access.')
  process.exitCode = 1
} finally { clearTimeout(deadline); await client.close() }
