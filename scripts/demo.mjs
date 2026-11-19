// Explicit, disposable local demo using a real MongoDB process. Never used in deployment.
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import { spawn } from 'node:child_process'
const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
const child = spawn(process.execPath, ['scripts/dev.mjs'], { stdio: 'inherit', env: { ...process.env, MONGODB_URI: mongo.getUri(), SEED_DEMO: 'true', PAYMENT_MODE: 'demo' } })
const stop = async () => { child.kill(); await mongo.stop(); process.exit() }
child.on('exit', stop)
process.on('SIGINT', stop)
