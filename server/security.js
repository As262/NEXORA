import { randomBytes, scrypt as derive, timingSafeEqual, createCipheriv, createDecipheriv, createHash } from 'node:crypto'
import { promisify } from 'node:util'
const scrypt = promisify(derive)
export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${(await scrypt(password, salt, 64)).toString('hex')}`
}
export async function verifyPassword(password, hash = '') {
  const [salt, value] = hash.split(':')
  if (!salt || !value) return false
  const actual = await scrypt(password, salt, 64)
  const expected = Buffer.from(value, 'hex')
  return expected.length === actual.length && timingSafeEqual(actual, expected)
}
export function vault(secret) {
  const key = createHash('sha256').update(secret).digest()
  return {
    encrypt(value) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()])
      return [iv, cipher.getAuthTag(), encrypted].map(b => b.toString('base64')).join('.')
    },
    decrypt(value) {
      const [iv, tag, data] = value.split('.').map(v => Buffer.from(v, 'base64'))
      const cipher = createDecipheriv('aes-256-gcm', key, iv)
      cipher.setAuthTag(tag)
      return JSON.parse(Buffer.concat([cipher.update(data), cipher.final()]).toString())
    },
  }
}
export const digest = value => createHash('sha256').update(value).digest('hex')
