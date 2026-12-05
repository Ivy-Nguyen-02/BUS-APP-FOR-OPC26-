import 'server-only'

import { cookies } from 'next/headers'
import { safeEqual } from './password'
import { hmac } from './secret'

/** Signed cookie holding `<numeric id>.<expiry ms>.<signature>`; one cookie name per kind of account. */
export function createSessionCookie(name: string, maxAgeSeconds: number) {
  const purpose = `session:${name}`
  const options = { httpOnly: true, secure: true, sameSite: 'none' as const, path: '/' }

  return {
    async create(id: number) {
      const payload = `${id}.${Date.now() + maxAgeSeconds * 1000}`
      const store = await cookies()
      store.set(name, `${payload}.${hmac(purpose, payload)}`, { ...options, maxAge: maxAgeSeconds })
    },
    async clear() {
      const store = await cookies()
      store.set(name, '', { ...options, maxAge: 0 })
    },
    /** The id in a valid, unexpired cookie, or null. */
    async read(): Promise<number | null> {
      const store = await cookies()
      const raw = store.get(name)?.value
      if (!raw) return null
      const lastDot = raw.lastIndexOf('.')
      const payload = raw.slice(0, lastDot)
      if (!safeEqual(raw.slice(lastDot + 1), hmac(purpose, payload))) return null
      const [id, expires] = payload.split('.').map(Number)
      return Number.isInteger(id) && expires > Date.now() ? id : null
    },
  }
}
