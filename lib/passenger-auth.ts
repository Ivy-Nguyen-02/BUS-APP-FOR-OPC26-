import 'server-only'

import { eq } from 'drizzle-orm'
import { createLoginLimiter } from '@/lib/auth/login-limiter'
import { verifyPassword } from '@/lib/auth/password'
import { createSessionCookie } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { passengers } from '@/lib/db/schema'

export type PassengerProfile = {
  id: number
  phone: string
  fullName: string
  cccdLinked: boolean
  cccdLast4: string | null
  dateOfBirth: string | null
  studentStatus: 'none' | 'pending' | 'verified'
  studentSchool: string | null
}

const session = createSessionCookie('smartbus_passenger', 60 * 60 * 24 * 30)
export const passengerLoginLimiter = createLoginLimiter()

/** Vietnamese mobile numbers: 10 digits starting with 0 (spaces, dots and +84 accepted). */
export function normalizePhone(input: string) {
  const digits = input.replace(/[\s.\-()]/g, '').replace(/^\+84/, '0')
  return /^0\d{9}$/.test(digits) ? digits : null
}

function toProfile(row: typeof passengers.$inferSelect): PassengerProfile {
  return {
    id: row.id,
    phone: row.phone,
    fullName: row.fullName,
    cccdLinked: Boolean(row.cccdHash),
    cccdLast4: row.cccdLast4,
    dateOfBirth: row.dateOfBirth,
    studentStatus: row.studentStatus,
    studentSchool: row.studentSchool,
  }
}

export async function verifyPassengerCredentials(phone: string, password: string): Promise<(PassengerProfile & { sessionVersion: number }) | null> {
  const [row] = await getDb().select().from(passengers).where(eq(passengers.phone, phone)).limit(1)
  if (!row || !row.active || !(await verifyPassword(password, row.passwordHash))) {
    passengerLoginLimiter.fail(phone)
    return null
  }
  passengerLoginLimiter.succeed(phone)
  return { ...toProfile(row), sessionVersion: row.sessionVersion }
}

export const createPassengerSession = (id: number, sessionVersion: number) => session.create(id, sessionVersion)
export const clearPassengerSession = () => session.clear()

export async function getPassengerSession(): Promise<PassengerProfile | null> {
  const cookie = await session.read()
  if (!cookie) return null
  const [row] = await getDb().select().from(passengers).where(eq(passengers.id, cookie.id)).limit(1)
  return row && row.active && row.sessionVersion === cookie.version ? toProfile(row) : null
}
