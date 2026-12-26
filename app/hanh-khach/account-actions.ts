'use server'

import { randomInt } from 'node:crypto'
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect, RedirectType } from 'next/navigation'
import { hashPassword, safeEqual, verifyPassword } from '@/lib/auth/password'
import { hmac } from '@/lib/auth/secret'
import { getDb } from '@/lib/db'
import { passengers, passwordResets } from '@/lib/db/schema'
import { clearPassengerSession, createPassengerSession, getPassengerSession, normalizePhone } from '@/lib/passenger-auth'
import { canSendSms, sendSms } from '@/lib/server/sms'

export type AccountFormState = { ok?: boolean; error?: string; message?: string }

const RESET_TTL_MS = 10 * 60 * 1000
const MAX_RESET_ATTEMPTS = 5
const MAX_RESETS_PER_HOUR = 3

function checkNewPassword(password: string, confirm: string) {
  if (password.length < 8) return 'Mật khẩu mới cần ít nhất 8 ký tự.'
  if (password.length > 128) return 'Mật khẩu quá dài.'
  if (password !== confirm) return 'Hai lần nhập mật khẩu mới không khớp.'
  return null
}

async function loadSelf() {
  const me = await getPassengerSession()
  if (!me) return null
  const [row] = await getDb().select().from(passengers).where(eq(passengers.id, me.id)).limit(1)
  return row ?? null
}

/** Name can be edited until a CCCD is linked; after that it comes from the card. */
export async function updateProfile(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await loadSelf()
  if (!me) return { error: 'Phiên đăng nhập đã hết hạn.' }
  if (me.cccdHash) return { error: 'Họ tên lấy theo CCCD đã liên kết nên không sửa được.' }
  const fullName = String(formData.get('fullName') ?? '').trim().slice(0, 100)
  if (fullName.length < 2) return { error: 'Vui lòng nhập họ tên.' }
  await getDb().update(passengers).set({ fullName }).where(eq(passengers.id, me.id))
  revalidatePath('/hanh-khach', 'layout')
  return { ok: true, message: 'Đã lưu họ tên.' }
}

/** Change password; every other device is signed out, this one stays signed in. */
export async function changePassword(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await loadSelf()
  if (!me) return { error: 'Phiên đăng nhập đã hết hạn.' }
  const current = String(formData.get('current') ?? '').slice(0, 128)
  const next = String(formData.get('next') ?? '')
  const problem = checkNewPassword(next, String(formData.get('confirm') ?? ''))
  if (problem) return { error: problem }
  if (!(await verifyPassword(current, me.passwordHash))) return { error: 'Mật khẩu hiện tại không đúng.' }

  const version = me.sessionVersion + 1
  await getDb()
    .update(passengers)
    .set({ passwordHash: await hashPassword(next), sessionVersion: version })
    .where(eq(passengers.id, me.id))
  await createPassengerSession(me.id, version)
  return { ok: true, message: 'Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.' }
}

/** Delete the account and everything linked to it (CCCD data, student requests). */
export async function deleteAccount(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await loadSelf()
  if (!me) return { error: 'Phiên đăng nhập đã hết hạn.' }
  if (String(formData.get('confirmText') ?? '').trim().toUpperCase() !== 'XOA') return { error: 'Gõ XOA để xác nhận.' }
  if (!(await verifyPassword(String(formData.get('password') ?? '').slice(0, 128), me.passwordHash))) {
    return { error: 'Mật khẩu không đúng.' }
  }
  await getDb().delete(passengers).where(eq(passengers.id, me.id))
  await clearPassengerSession()
  redirect('/hanh-khach?da-xoa-tai-khoan=1')
}

// ---------------------------------------------------------------- Forgotten password

export type ResetState = { step: 'phone' | 'code' | 'done'; phone?: string; error?: string; message?: string; devCode?: string }

/** Step 1: send a 6-digit code by SMS. The answer is the same whether or not the number has an account. */
export async function requestPasswordReset(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const rawPhone = String(formData.get('phone') ?? '').slice(0, 20)
  const phone = normalizePhone(rawPhone)
  if (!phone) return { step: 'phone', phone: rawPhone, error: 'Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0.' }
  // The same answer for every number, so that it does not tell who has an account.
  if (!canSendSms) return { step: 'phone', phone: rawPhone, error: 'SmartBus chưa gửi được SMS nên chưa đặt lại mật khẩu tại đây được. Bạn liên hệ người quản lý hệ thống nhé.' }
  const generic: ResetState = { step: 'code', phone, message: 'Nếu số này có tài khoản, mã 6 số đã được gửi qua SMS. Mã có hiệu lực 10 phút.' }

  const db = getDb()
  const [account] = await db.select({ id: passengers.id, active: passengers.active }).from(passengers).where(eq(passengers.phone, phone)).limit(1)
  if (!account || !account.active) return generic

  const [{ recent }] = await db
    .select({ recent: sql<number>`count(*)::int` })
    .from(passwordResets)
    .where(and(eq(passwordResets.passengerId, account.id), gt(passwordResets.createdAt, new Date(Date.now() - 60 * 60 * 1000))))
  if (recent >= MAX_RESETS_PER_HOUR) return { step: 'phone', phone: rawPhone, error: 'Bạn đã yêu cầu quá nhiều mã. Vui lòng thử lại sau 1 giờ.' }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const [row] = await db
    .insert(passwordResets)
    .values({ passengerId: account.id, codeHash: 'pending', expiresAt: new Date(Date.now() + RESET_TTL_MS) })
    .returning({ id: passwordResets.id })
  await db.update(passwordResets).set({ codeHash: hmac('password-reset', `${row.id}:${code}`) }).where(eq(passwordResets.id, row.id))

  try {
    const { delivered } = await sendSms(phone, `SmartBus: ma dat lai mat khau cua ban la ${code}. Hieu luc 10 phut.`)
    return delivered ? generic : { ...generic, message: 'Đang chạy local nên không gửi SMS thật: mã hiện bên dưới.', devCode: code }
  } catch (error) {
    return { step: 'phone', phone: rawPhone, error: (error as Error).message }
  }
}

/** Step 2: check the code, set the new password, sign out everywhere else and sign in here. */
export async function resetPassword(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const phone = normalizePhone(String(formData.get('phone') ?? ''))
  const code = String(formData.get('code') ?? '').replace(/\D/g, '')
  const next = String(formData.get('next') ?? '')
  const keep = { step: 'code' as const, phone: phone ?? undefined, devCode: String(formData.get('devCode') ?? '') || undefined }
  const problem = checkNewPassword(next, String(formData.get('confirm') ?? ''))
  if (problem) return { ...keep, error: problem }
  if (!phone) return { step: 'phone', error: 'Vui lòng nhập lại số điện thoại.' }

  const db = getDb()
  const [account] = await db.select().from(passengers).where(eq(passengers.phone, phone)).limit(1)
  const [request] = account
    ? await db
        .select()
        .from(passwordResets)
        .where(and(eq(passwordResets.passengerId, account.id), isNull(passwordResets.usedAt)))
        .orderBy(desc(passwordResets.createdAt))
        .limit(1)
    : []
  if (!account || !request || request.expiresAt < new Date()) return { ...keep, error: 'Mã không đúng hoặc đã hết hạn. Hãy gửi lại mã mới.' }
  if (request.attempts >= MAX_RESET_ATTEMPTS) return { ...keep, error: 'Nhập sai quá nhiều lần. Hãy gửi lại mã mới.' }
  if (!safeEqual(request.codeHash, hmac('password-reset', `${request.id}:${code}`))) {
    await db.update(passwordResets).set({ attempts: request.attempts + 1 }).where(eq(passwordResets.id, request.id))
    return { ...keep, error: 'Mã không đúng.' }
  }

  const version = account.sessionVersion + 1
  await db.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, request.id))
  await db.update(passengers).set({ passwordHash: await hashPassword(next), sessionVersion: version }).where(eq(passengers.id, account.id))
  await createPassengerSession(account.id, version)
  redirect('/hanh-khach/tai-khoan', RedirectType.replace)
}
