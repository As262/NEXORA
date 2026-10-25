import 'dotenv/config'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import express from 'express'
import jwt from 'jsonwebtoken'
import { OAuth2Client } from 'google-auth-library'
import { MongoClient } from 'mongodb'

const app = express()
const port = Number(process.env.PORT || 5000)
const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
const googleClientId = process.env.GOOGLE_CLIENT_ID
const jwtSecret = process.env.JWT_SECRET
const users = new Map()
const googleClient = googleClientId ? new OAuth2Client(googleClientId) : null
let mongoUsers

if (!googleClientId) {
  throw new Error('GOOGLE_CLIENT_ID must be configured before starting the authentication server.')
}
if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters.')
}

app.use(cors({ origin: frontendOrigin, credentials: true }))
app.use(express.json({ limit: '16kb' }))
app.use(cookieParser())

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    picture: user.picture,
    role: user.role,
  }
}

async function findUserByGoogleId(googleId) {
  return mongoUsers ? mongoUsers.findOne({ googleId }) : users.get(`google:${googleId}`)
}

async function findUserByEmail(email) {
  return mongoUsers ? mongoUsers.findOne({ email }) : users.get(`email:${email}`)
}

async function saveUser(user) {
  if (mongoUsers) {
    await mongoUsers.updateOne(
      { googleId: user.googleId },
      { $setOnInsert: user },
      { upsert: true },
    )
    return mongoUsers.findOne({ googleId: user.googleId })
  }
  users.set(`google:${user.googleId}`, user)
  users.set(`email:${user.email}`, user)
  return user
}

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.post('/api/v1/auth/google', async (request, response) => {
  try {
    const credential = typeof request.body?.credential === 'string' ? request.body.credential : ''
    if (!credential) {
      return response.status(400).json({ error: 'Invalid authentication request.' })
    }

    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: googleClientId })
    const payload = ticket.getPayload()
    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      return response.status(401).json({ error: 'Google authentication could not be verified.' })
    }

    let user = await findUserByGoogleId(payload.sub)
    if (!user) {
      const existingEmailUser = await findUserByEmail(payload.email.toLowerCase())
      if (existingEmailUser && existingEmailUser.googleId !== payload.sub) {
        return response.status(409).json({ error: 'An account already exists for this email. Sign in with its existing provider before linking Google.' })
      }
      user = await saveUser({
        id: `google-${payload.sub}`,
        googleId: payload.sub,
        email: payload.email.toLowerCase(),
        name: payload.name || payload.email.split('@')[0],
        picture: payload.picture || '',
        role: 'patient',
        createdAt: new Date(),
      })
    }

    const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: '1h', issuer: 'nexora-auth' })
    response.cookie('nexora_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 1000,
    })
    return response.json({ user: publicUser(user) })
  } catch (error) {
    console.error('Google authentication failed:', error.message)
    return response.status(401).json({ error: 'Google authentication could not be completed.' })
  }
})

async function start() {
  if (process.env.MONGODB_URI) {
    const mongoClient = new MongoClient(process.env.MONGODB_URI)
    await mongoClient.connect()
    const database = mongoClient.db(process.env.MONGODB_DB_NAME || 'nexora')
    mongoUsers = database.collection('users')
    await mongoUsers.createIndex({ googleId: 1 }, { unique: true, sparse: true })
    await mongoUsers.createIndex({ email: 1 }, { unique: true })
  } else {
    console.warn('MONGODB_URI is not configured; using an in-memory user store for local development.')
  }

  app.listen(port, () => {
    console.log(`NEXORA auth server listening on http://localhost:${port}`)
  })
}

start().catch((error) => {
  console.error('Unable to start NEXORA auth server:', error.message)
  process.exitCode = 1
})
