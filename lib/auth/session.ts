import 'server-only'

import { cookies } from 'next/headers'
import { safeEqual } from './password'
import { hmac } from './secret'

/**
 * Signed cookie holding `<numeric id>.<session version>.<expiry ms>.<signature>`; one cookie name per
 * kind of account. Callers compare the version with the account's `sessionVersion`, so bumping it
 * (password change, lock, reset) signs out every device.
 */
export function createSessionCookie(name: string, maxAgeSeconds: number) {
  const purpose = `session:${name}`
  const options = { httpOnly: true, secure: true, sameSite: 'none' as const, path: '/' }

  return {
    async create(id: number, version: number) {
      const payload = `${id}.${version}.${Date.now() + maxAgeSeconds * 1000}`
      const store = await cookies()
      store.set(name, `${payload}.${hmac(purpose, payload)}`, { ...options, maxAge: maxAgeSeconds })
    },
    async clear() {
      const store = await cookies()
      store.set(name, '', { ...options, maxAge: 0 })
    },
    /** The account id and session version in a valid, unexpired cookie, or null. */
    async read(): Promise<{ id: number; version: number } | null> {
      const store = await cookies()
      const raw = store.get(name)?.value
      if (!raw) return null
      const lastDot = raw.lastIndexOf('.')
      const payload = raw.slice(0, lastDot)
      if (!safeEqual(raw.slice(lastDot + 1), hmac(purpose, payload))) return null
      const parts = payload.split('.').map(Number)
      if (parts.length !== 3) return null
      const [id, version, expires] = parts
      return Number.isInteger(id) && Number.isInteger(version) && expires > Date.now() ? { id, version } : null
    },
  }
}
