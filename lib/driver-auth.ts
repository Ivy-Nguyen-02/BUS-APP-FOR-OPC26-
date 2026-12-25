import 'server-only'

import { and, eq, type SQL } from 'drizzle-orm'
import { createLoginLimiter } from '@/lib/auth/login-limiter'
import { verifyPassword } from '@/lib/auth/password'
import { createSessionCookie } from '@/lib/auth/session'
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

const session = createSessionCookie('smartbus_driver', 60 * 60 * 12)
const limiter = createLoginLimiter()

/** Minutes until this username may try again, or 0. */
export function loginLockedMinutes(username: string) {
  return limiter.lockedMinutes(username)
}

async function loadProfile(where: SQL): Promise<(DriverProfile & { passwordHash: string; sessionVersion: number }) | null> {
  const [row] = await getDb()
    .select({
      id: drivers.id,
      username: drivers.username,
      displayName: drivers.displayName,
      passwordHash: drivers.passwordHash,
      sessionVersion: drivers.sessionVersion,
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
export async function verifyCredentials(username: string, password: string): Promise<(DriverProfile & { sessionVersion: number }) | null> {
  const row = await loadProfile(eq(drivers.username, username.trim().toLowerCase()))
  if (!row || !(await verifyPassword(password, row.passwordHash))) {
    limiter.fail(username)
    return null
  }
  limiter.succeed(username)
  const { passwordHash: _hash, ...profile } = row
  return profile
}

export async function createDriverSession(driverId: number, sessionVersion: number) {
  await session.create(driverId, sessionVersion)
}

export async function clearDriverSession() {
  await session.clear()
}

export async function getDriverSession(): Promise<DriverProfile | null> {
  const cookie = await session.read()
  if (!cookie) return null
  const row = await loadProfile(eq(drivers.id, cookie.id))
  if (!row || row.sessionVersion !== cookie.version) return null
  const { passwordHash: _hash, sessionVersion: _version, ...profile } = row
  return profile
}
