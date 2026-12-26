'use server'

import { and, eq, inArray } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect, RedirectType } from 'next/navigation'
import { adminLoginLimiter, clearAdminSession, createAdminSession, getAdminSession, verifyAdminCredentials } from '@/lib/admin-auth'
import { getDb } from '@/lib/db'
import { passengers, studentVerifications } from '@/lib/db/schema'

export type AdminLoginState = { error?: string; username?: string }

export async function loginAdmin(_prev: AdminLoginState, formData: FormData): Promise<AdminLoginState> {
  const username = String(formData.get('username') ?? '').slice(0, 64)
  const password = String(formData.get('password') ?? '').slice(0, 128)
  if (!username || !password) return { error: 'Vui lòng nhập tên đăng nhập và mật khẩu.', username }
  const locked = adminLoginLimiter.lockedMinutes(username)
  if (locked > 0) return { error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${locked} phút.`, username }
  const admin = await verifyAdminCredentials(username, password)
  if (!admin) return { error: 'Tên đăng nhập hoặc mật khẩu không đúng.', username }
  await createAdminSession(admin.id, admin.sessionVersion)
  redirect('/admin', RedirectType.replace)
}

export async function logoutAdmin() {
  await clearAdminSession()
  redirect('/admin/dang-nhap')
}

/** Approve or reject a student-card request (photo or card code). */
export async function reviewStudentRequest(requestId: number, decision: 'approved' | 'rejected') {
  const admin = await getAdminSession()
  if (!admin) return { ok: false as const, error: 'Phiên đăng nhập đã hết hạn.' }
  if (decision !== 'approved' && decision !== 'rejected') return { ok: false as const, error: 'Quyết định không hợp lệ.' }

  const db = getDb()
  const now = new Date()
  const [request] = await db
    .update(studentVerifications)
    .set({ status: decision, reviewedBy: admin.id, reviewedAt: now })
    .where(
      and(
        eq(studentVerifications.id, Number(requestId)),
        eq(studentVerifications.status, 'pending'),
        inArray(studentVerifications.method, ['photo', 'card_code']),
      ),
    )
    .returning({ passengerId: studentVerifications.passengerId, school: studentVerifications.school })
  if (!request) return { ok: false as const, error: 'Yêu cầu đã được xử lý.' }

  if (decision === 'approved') {
    await db
      .update(passengers)
      .set({ studentStatus: 'verified', studentSchool: request.school, studentVerifiedAt: now })
      .where(eq(passengers.id, request.passengerId))
  } else {
    // Back to "none" unless the rider is already verified or has another request waiting.
    const [other] = await db
      .select({ id: studentVerifications.id })
      .from(studentVerifications)
      .where(
        and(
          eq(studentVerifications.passengerId, request.passengerId),
          eq(studentVerifications.status, 'pending'),
          inArray(studentVerifications.method, ['photo', 'card_code']),
        ),
      )
      .limit(1)
    if (!other) {
      await db
        .update(passengers)
        .set({ studentStatus: 'none' })
        .where(and(eq(passengers.id, request.passengerId), eq(passengers.studentStatus, 'pending')))
    }
  }
  revalidatePath('/admin')
  return { ok: true as const }
}
