import 'server-only'

import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto'

const DEV_SECRET = 'smartbus-oisp-2026-dev-only-secret'

function rootSecret() {
  const value = process.env.SMARTBUS_SECRET ?? process.env.DRIVER_SESSION_SECRET
  if (value) return value
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set SMARTBUS_SECRET to a long random string in production.')
  }
  return DEV_SECRET
}

/**
 * HMAC with a key derived for one purpose ("driver-session", "boarding", "cccd"…),
 * so a value signed for one use can never be accepted for another.
 */
export function hmac(purpose: string, value: string) {
  const key = createHmac('sha256', rootSecret()).update(`smartbus:${purpose}`).digest()
  return createHmac('sha256', key).update(value).digest('base64url')
}

function encryptionKey(purpose: string) {
  return createHmac('sha256', rootSecret()).update(`smartbus:encrypt:${purpose}`).digest()
}

/** AES-256-GCM, output `<iv>.<tag>.<ciphertext>` in base64url. */
export function encrypt(purpose: string, plaintext: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(purpose), iv)
  const data = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.')
}

export function decrypt(purpose: string, sealed: string) {
  const [iv, tag, data] = sealed.split('.').map((part) => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(purpose), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}
