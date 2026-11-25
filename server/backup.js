import { BSON } from 'mongodb'
import { vault } from './security.js'

const excluded = new Set(['sessions', 'resetTokens', 'scheduleLocks'])
const validName = name => /^[a-zA-Z][a-zA-Z0-9_]{0,100}$/.test(name)
function backupVault(key) {
  if (typeof key !== 'string' || key.length < 32) throw new Error('BACKUP_KEY must contain at least 32 characters.')
  return vault(key)
}

// Snapshot reads keep related collections consistent while appointments change.
// Backups are deliberately bounded for this educational Atlas Free installation.
export async function exportBackup(db, key) {
  const cipher = backupVault(key)
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name).filter(n => !excluded.has(n) && validName(n))
  const indexes = Object.fromEntries(await Promise.all(names.map(async name => [name, await db.collection(name).indexes()])))
  const session = db.client.startSession()
  const snapshotDeadline = AbortSignal.timeout(60000)
  let collections
  try {
    await session.withTransaction(async () => {
      collections = []
      let bytes = 0
      for (const name of names) {
        const documents = await db.collection(name).find({}, { session, signal: snapshotDeadline }).toArray()
        const data = BSON.EJSON.stringify(documents, { relaxed: false })
        bytes += Buffer.byteLength(data)
        if (bytes > 100 * 1024 * 1024) throw new Error('Backup exceeds 100 MB; use MongoDB Database Tools for larger installations.')
        collections.push({ name, data, indexes: indexes[name] })
      }
    // The transaction timeout propagates maxTimeMS to getMore, which Atlas
    // rejects for ordinary cursors. Bound the cursor reads with a signal.
    }, { readConcern: { level: 'snapshot' }, maxCommitTimeMS: 5000 })
  } finally { await session.endSession() }
  return cipher.encrypt({ format: 'nexora-backup-v1', createdAt: new Date().toISOString(), source: db.databaseName, collections })
}

export async function restoreBackup(db, encrypted, key) {
  const archive = backupVault(key).decrypt(encrypted)
  if (archive.format !== 'nexora-backup-v1' || !Array.isArray(archive.collections)) throw new Error('Unsupported backup format.')
  if (!/_restore_[a-zA-Z0-9]+$/.test(db.databaseName) || db.databaseName === archive.source) throw new Error('Restore requires a separate database named <name>_restore_<suffix>.')
  if ((await db.listCollections({}, { nameOnly: true }).toArray()).length) throw new Error('Restore target must be empty; existing data will not be overwritten.')
  // Validate the entire authenticated archive before the first write.
  const collections = archive.collections.map(c => {
    if (!validName(c.name) || excluded.has(c.name)) throw new Error('Invalid backup collection.')
    const documents = BSON.EJSON.parse(c.data, { relaxed: false })
    if (!Array.isArray(documents) || !Array.isArray(c.indexes)) throw new Error('Invalid backup contents.')
    return { ...c, documents }
  })
  if (new Set(collections.map(c => c.name)).size !== collections.length) throw new Error('Duplicate backup collection.')
  for (const { name, documents, indexes } of collections) {
    await db.createCollection(name)
    if (documents.length) await db.collection(name).insertMany(documents)
    for (const { key: indexKey, name: indexName, unique, sparse, partialFilterExpression, expireAfterSeconds } of indexes) {
      if (indexName === '_id_') continue
      await db.collection(name).createIndex(indexKey, { name: indexName, ...(unique ? { unique } : {}), ...(sparse ? { sparse } : {}), ...(partialFilterExpression ? { partialFilterExpression } : {}), ...(expireAfterSeconds !== undefined ? { expireAfterSeconds } : {}) })
    }
  }
  return { collections: collections.length, documents: collections.reduce((sum, c) => sum + c.documents.length, 0) }
}
