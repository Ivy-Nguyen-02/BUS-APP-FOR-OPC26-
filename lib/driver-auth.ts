import 'server-only'

import { createHmac } from 'node:crypto'
import { and, eq, type SQL } from 'drizzle-orm'
import { cookies } from 'next/headers'
import { safeEqual, verifyPassword } from '@/lib/auth/password'
import { getDb } from '@/lib/db'
import { drivers, vehicles } from '@/lib/db/schema'

export type DriverProfile = {
  id: number
  username: string
  displayName: string
  route: string
  /** License plate, shown in the UI. */
  vehicle: string
  vehicleId: string
}

const COOKIE_NAME = 'smartbus_driver'
const SESSION_SECONDS = 60 * 60 * 12
const DEV_SECRET = 'smartbus-oisp-2026-dev-only-secret'

function secret() {
  const value = process.env.DRIVER_SESSION_SECRET
  if (value) return value
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set DRIVER_SESSION_SECRET to a long random string in production.')
  }
  return DEV_SECRET
}

function sign(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('base64url')
}

// --- Login attempt limit (per username, in memory: resets when the server restarts) ---
const MAX_FAILURES = 5
const LOCK_MS = 15 * 60 * 1000
const failures = new Map<string, { count: number; firstAt: number }>()

/** Minutes until this username may try again, or 0. */
export function loginLockedMinutes(username: string) {
  const entry = failures.get(username.toLowerCase())
  if (!entry || entry.count < MAX_FAILURES) return 0
  const left = entry.firstAt + LOCK_MS - Date.now()
  if (left <= 0) {
    failures.delete(username.toLowerCase())
    return 0
  }
  return Math.ceil(left / 60000)
}

function recordFailure(username: string) {
  const key = username.toLowerCase()
  const entry = failures.get(key)
  if (!entry || Date.now() - entry.firstAt > LOCK_MS) failures.set(key, { count: 1, firstAt: Date.now() })
  else entry.count += 1
}

async function loadProfile(where: SQL): Promise<(DriverProfile & { passwordHash: string }) | null> {
  const [row] = await getDb()
    .select({
      id: drivers.id,
      username: drivers.username,
      displayName: drivers.displayName,
      passwordHash: drivers.passwordHash,
      route: vehicles.routeNumber,
      vehicle: vehicles.plate,
      vehicleId: vehicles.id,
    })
    .from(drivers)
    .innerJoin(vehicles, eq(vehicles.id, drivers.vehicleId))
    .where(and(where, eq(drivers.active, true)))
    .limit(1)
  return row ?? null
}

/** Returns the driver on success, null on a wrong username or password. */
export async function verifyCredentials(username: string, password: string): Promise<DriverProfile | null> {
  const row = await loadProfile(eq(drivers.username, username.trim().toLowerCase()))
  if (!row || !(await verifyPassword(password, row.passwordHash))) {
    recordFailure(username.trim())
    return null
  }
  failures.delete(username.trim().toLowerCase())
  const { passwordHash: _hash, ...profile } = row
  return profile
}

export async function createDriverSession(driverId: number) {
  const expires = Date.now() + SESSION_SECONDS * 1000
  const payload = `${driverId}.${expires}`
  const store = await cookies()
  store.set(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
    maxAge: SESSION_SECONDS,
  })
}

export async function clearDriverSession() {
  const store = await cookies()
  store.set(COOKIE_NAME, '', { httpOnly: true, secure: true, sameSite: 'none', path: '/', maxAge: 0 })
}

export async function getDriverSession(): Promise<DriverProfile | null> {
  const store = await cookies()
  const raw = store.get(COOKIE_NAME)?.value
  if (!raw) return null
  const lastDot = raw.lastIndexOf('.')
  const payload = raw.slice(0, lastDot)
  const signature = raw.slice(lastDot + 1)
  if (!safeEqual(signature, sign(payload))) return null
  const [id, expires] = payload.split('.').map(Number)
  if (!Number.isInteger(id) || !(expires > Date.now())) return null
  const row = await loadProfile(eq(drivers.id, id))
  if (!row) return null
  const { passwordHash: _hash, ...profile } = row
  return profile
}
