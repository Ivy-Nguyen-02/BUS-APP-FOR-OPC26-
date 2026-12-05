import 'server-only'

import { eq } from 'drizzle-orm'
import { createLoginLimiter } from '@/lib/auth/login-limiter'
import { verifyPassword } from '@/lib/auth/password'
import { createSessionCookie } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { admins } from '@/lib/db/schema'

export type AdminProfile = { id: number; username: string; displayName: string }

const session = createSessionCookie('smartbus_admin', 60 * 60 * 8)
export const adminLoginLimiter = createLoginLimiter()

export async function verifyAdminCredentials(username: string, password: string): Promise<AdminProfile | null> {
  const name = username.trim().toLowerCase()
  const [row] = await getDb().select().from(admins).where(eq(admins.username, name)).limit(1)
  if (!row || !(await verifyPassword(password, row.passwordHash))) {
    adminLoginLimiter.fail(name)
    return null
  }
  adminLoginLimiter.succeed(name)
  return { id: row.id, username: row.username, displayName: row.displayName }
}

export const createAdminSession = (id: number) => session.create(id)
export const clearAdminSession = () => session.clear()

export async function getAdminSession(): Promise<AdminProfile | null> {
  const id = await session.read()
  if (id === null) return null
  const [row] = await getDb()
    .select({ id: admins.id, username: admins.username, displayName: admins.displayName })
    .from(admins)
    .where(eq(admins.id, id))
    .limit(1)
  return row ?? null
}
