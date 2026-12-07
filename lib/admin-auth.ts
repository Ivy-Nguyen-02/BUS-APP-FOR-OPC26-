import 'server-only'

import { eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { createLoginLimiter } from '@/lib/auth/login-limiter'
import { verifyPassword } from '@/lib/auth/password'
import { createSessionCookie } from '@/lib/auth/session'
import { getDb } from '@/lib/db'
import { admins } from '@/lib/db/schema'

export type AdminProfile = { id: number; username: string; displayName: string }

const session = createSessionCookie('smartbus_admin', 60 * 60 * 8)
export const adminLoginLimiter = createLoginLimiter()

export async function verifyAdminCredentials(username: string, password: string): Promise<(AdminProfile & { sessionVersion: number }) | null> {
  const name = username.trim().toLowerCase()
  const [row] = await getDb().select().from(admins).where(eq(admins.username, name)).limit(1)
  if (!row || !row.active || !(await verifyPassword(password, row.passwordHash))) {
    adminLoginLimiter.fail(name)
    return null
  }
  adminLoginLimiter.succeed(name)
  return { id: row.id, username: row.username, displayName: row.displayName, sessionVersion: row.sessionVersion }
}

export const createAdminSession = (id: number, sessionVersion: number) => session.create(id, sessionVersion)
export const clearAdminSession = () => session.clear()

export async function getAdminSession(): Promise<AdminProfile | null> {
  const cookie = await session.read()
  if (!cookie) return null
  const [row] = await getDb()
    .select({ id: admins.id, username: admins.username, displayName: admins.displayName, active: admins.active, sessionVersion: admins.sessionVersion })
    .from(admins)
    .where(eq(admins.id, cookie.id))
    .limit(1)
  if (!row || !row.active || row.sessionVersion !== cookie.version) return null
  return { id: row.id, username: row.username, displayName: row.displayName }
}

/** For admin pages: the signed-in admin, or a redirect to the login page. */
export async function requireAdmin(): Promise<AdminProfile> {
  const admin = await getAdminSession()
  if (!admin) redirect('/quan-tri/dang-nhap')
  return admin
}
