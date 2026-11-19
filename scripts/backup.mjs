import 'dotenv/config'
import { MongoClient } from 'mongodb'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { exportBackup, restoreBackup } from '../server/backup.js'

const [command, file, target] = process.argv.slice(2)
if (!['export', 'restore'].includes(command) || !file || (command === 'restore' && !target)) {
  console.error('Usage: node scripts/backup.mjs export <file> | restore <file> <new_database_restore_suffix>')
  process.exit(1)
}
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 })
try {
  await client.connect()
  if (command === 'export') {
    const encrypted = await exportBackup(client.db(process.env.MONGODB_DB_NAME || 'nexora'), process.env.BACKUP_KEY)
    const output = path.resolve(file)
    await mkdir(path.dirname(output), { recursive: true })
    await writeFile(output, encrypted, { flag: 'wx', mode: 0o600 })
    console.log('Encrypted backup created. Keep BACKUP_KEY, ENCRYPTION_KEY and PRESCRIPTION_SIGNING_KEY backed up separately.')
  } else {
    const result = await restoreBackup(client.db(target), await readFile(path.resolve(file), 'utf8'), process.env.BACKUP_KEY)
    console.log(`Restored ${result.collections} collections and ${result.documents} documents into the separate target. Sessions were excluded. Verify before any application cutover.`)
  }
} catch (error) { console.error(error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[database URI hidden]')); process.exitCode = 1 }
finally { await client.close() }
