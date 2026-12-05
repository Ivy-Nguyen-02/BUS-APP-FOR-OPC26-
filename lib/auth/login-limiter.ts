import 'server-only'

const MAX_FAILURES = 5
const LOCK_MS = 15 * 60 * 1000

/** Locks an account name for 15 minutes after 5 wrong passwords. In memory: resets when the server restarts. */
export function createLoginLimiter() {
  const failures = new Map<string, { count: number; firstAt: number }>()
  return {
    /** Minutes until this account may try again, or 0. */
    lockedMinutes(account: string) {
      const key = account.trim().toLowerCase()
      const entry = failures.get(key)
      if (!entry || entry.count < MAX_FAILURES) return 0
      const left = entry.firstAt + LOCK_MS - Date.now()
      if (left <= 0) {
        failures.delete(key)
        return 0
      }
      return Math.ceil(left / 60000)
    },
    fail(account: string) {
      const key = account.trim().toLowerCase()
      const entry = failures.get(key)
      if (!entry || Date.now() - entry.firstAt > LOCK_MS) failures.set(key, { count: 1, firstAt: Date.now() })
      else entry.count += 1
    },
    succeed(account: string) {
      failures.delete(account.trim().toLowerCase())
    },
  }
}
