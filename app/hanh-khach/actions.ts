'use server'

import { randomInt } from 'node:crypto'
import { and, desc, eq, gt, ne } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { hashPassword, safeEqual } from '@/lib/auth/password'
import { encrypt, hmac } from '@/lib/auth/secret'
import { parseCccdQr } from '@/lib/cccd'
import { getDb } from '@/lib/db'
import { passengers, studentVerifications } from '@/lib/db/schema'
import {
  clearPassengerSession,
  createPassengerSession,
  getPassengerSession,
  normalizePhone,
  passengerLoginLimiter,
  verifyPassengerCredentials,
} from '@/lib/passenger-auth'
import { sendEmail } from '@/lib/server/email'

export type FormState = { error?: string; phone?: string; fullName?: string }

/** Only redirect back into the passenger area after signing in. */
function safeNext(value: FormDataEntryValue | null) {
  const next = String(value ?? '')
  return next.startsWith('/hanh-khach') && !next.startsWith('//') ? next : '/hanh-khach/tai-khoan'
}

export async function registerPassenger(_prev: FormState, formData: FormData): Promise<FormState> {
  const rawPhone = String(formData.get('phone') ?? '').slice(0, 20)
  const fullName = String(formData.get('fullName') ?? '').trim().slice(0, 100)
  const password = String(formData.get('password') ?? '').slice(0, 128)
  const confirm = String(formData.get('confirm') ?? '').slice(0, 128)
  const phone = normalizePhone(rawPhone)

  if (!phone) return { error: 'Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0.', phone: rawPhone, fullName }
  if (fullName.length < 2) return { error: 'Vui lòng nhập họ tên.', phone: rawPhone, fullName }
  if (password.length < 8) return { error: 'Mật khẩu cần ít nhất 8 ký tự.', phone: rawPhone, fullName }
  if (password !== confirm) return { error: 'Hai lần nhập mật khẩu không khớp.', phone: rawPhone, fullName }

  const [created] = await getDb()
    .insert(passengers)
    .values({ phone, fullName, passwordHash: await hashPassword(password) })
    .onConflictDoNothing()
    .returning({ id: passengers.id })
  if (!created) return { error: 'Số điện thoại này đã có tài khoản. Hãy đăng nhập.', phone: rawPhone, fullName }

  await createPassengerSession(created.id, 0)
  redirect('/hanh-khach/tai-khoan')
}

export async function loginPassenger(_prev: FormState, formData: FormData): Promise<FormState> {
  const rawPhone = String(formData.get('phone') ?? '').slice(0, 20)
  const password = String(formData.get('password') ?? '').slice(0, 128)
  const phone = normalizePhone(rawPhone)
  if (!phone || !password) return { error: 'Vui lòng nhập số điện thoại và mật khẩu.', phone: rawPhone }

  const locked = passengerLoginLimiter.lockedMinutes(phone)
  if (locked > 0) return { error: `Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${locked} phút.`, phone: rawPhone }

  const passenger = await verifyPassengerCredentials(phone, password)
  if (!passenger) return { error: 'Số điện thoại hoặc mật khẩu không đúng.', phone: rawPhone }

  await createPassengerSession(passenger.id, passenger.sessionVersion)
  redirect(safeNext(formData.get('next')))
}

export async function logoutPassenger() {
  await clearPassengerSession()
  redirect('/hanh-khach')
}

// ---------------------------------------------------------------- CCCD

export type ActionResult = { ok: true; message?: string; devCode?: string; id?: number } | { ok: false; error: string }

/** Link the CCCD whose card QR was scanned. Name and date of birth are taken from the card. */
export async function linkCccd(qrText: string): Promise<ActionResult> {
  const passenger = await getPassengerSession()
  if (!passenger) return { ok: false, error: 'Phiên đăng nhập đã hết hạn.' }
  const text = String(qrText ?? '').trim().slice(0, 500)
  const card = parseCccdQr(text)
  if (!card) return { ok: false, error: 'Đây không phải mã QR trên thẻ CCCD gắn chip. Hãy quét mã QR ở mặt trước thẻ.' }

  const cccdHash = hmac('cccd', card.number)
  const db = getDb()
  const [owner] = await db
    .select({ id: passengers.id })
    .from(passengers)
    .where(and(eq(passengers.cccdHash, cccdHash), ne(passengers.id, passenger.id)))
    .limit(1)
  if (owner) return { ok: false, error: 'Thẻ CCCD này đã được liên kết với một tài khoản khác.' }

  await db
    .update(passengers)
    .set({
      cccdHash,
      cccdLast4: card.number.slice(-4),
      fullName: card.fullName,
      dateOfBirth: card.dateOfBirth,
      cccdQrEncrypted: encrypt('cccd-qr', text),
      cccdLinkedAt: new Date(),
    })
    .where(eq(passengers.id, passenger.id))
  revalidatePath('/hanh-khach', 'layout')
  return { ok: true, message: `Đã liên kết CCCD của ${card.fullName}.` }
}

export async function unlinkCccd(): Promise<ActionResult> {
  const passenger = await getPassengerSession()
  if (!passenger) return { ok: false, error: 'Phiên đăng nhập đã hết hạn.' }
  await getDb()
    .update(passengers)
    .set({ cccdHash: null, cccdLast4: null, dateOfBirth: null, cccdQrEncrypted: null, cccdLinkedAt: null })
    .where(eq(passengers.id, passenger.id))
  revalidatePath('/hanh-khach', 'layout')
  return { ok: true, message: 'Đã huỷ liên kết CCCD và xoá dữ liệu thẻ khỏi máy chủ.' }
}

// ---------------------------------------------------------------- Student status

const CODE_TTL_MS = 10 * 60 * 1000
const MAX_CODE_ATTEMPTS = 5
const MAX_PHOTO_CHARS = 2_000_000 // ~1.5 MB JPEG as a data URL

function cleanSchool(value: string) {
  return String(value ?? '').trim().slice(0, 120)
}

async function markPending(passengerId: number, school: string) {
  // A verified student stays verified while a new request is reviewed.
  await getDb()
    .update(passengers)
    .set({ studentStatus: 'pending', studentSchool: school })
    .where(and(eq(passengers.id, passengerId), ne(passengers.studentStatus, 'verified')))
}

/** Method 1: send a 6-digit code to a school address (.edu.vn). */
export async function startStudentEmail(schoolInput: string, emailInput: string): Promise<ActionResult> {
  const passenger = await getPassengerSession()
  if (!passenger) return { ok: false, error: 'Phiên đăng nhập đã hết hạn.' }
  const school = cleanSchool(schoolInput)
  const email = String(emailInput ?? '').trim().toLowerCase().slice(0, 120)
  if (!school) return { ok: false, error: 'Vui lòng nhập tên trường.' }
  if (!/^[^\s@]+@[a-z0-9.-]+\.edu\.vn$/.test(email)) {
    return { ok: false, error: 'Hãy dùng email do trường cấp, có đuôi .edu.vn (ví dụ an.nguyen@hcmut.edu.vn).' }
  }

  const db = getDb()
  const recent = await db
    .select({ id: studentVerifications.id })
    .from(studentVerifications)
    .where(
      and(
        eq(studentVerifications.passengerId, passenger.id),
        eq(studentVerifications.method, 'email'),
        gt(studentVerifications.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    )
  if (recent.length >= 5) return { ok: false, error: 'Bạn đã yêu cầu quá nhiều mã. Vui lòng thử lại sau 1 giờ.' }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const [row] = await db
    .insert(studentVerifications)
    .values({ passengerId: passenger.id, method: 'email', school, email, codeExpiresAt: new Date(Date.now() + CODE_TTL_MS) })
    .returning({ id: studentVerifications.id })
  await db
    .update(studentVerifications)
    .set({ codeHash: hmac('student-email-code', `${row.id}:${code}`) })
    .where(eq(studentVerifications.id, row.id))

  try {
    const { delivered } = await sendEmail(
      email,
      'Mã xác thực sinh viên SmartBus',
      `Mã xác thực của bạn là ${code}. Mã có hiệu lực trong 10 phút.`,
    )
    return delivered
      ? { ok: true, id: row.id, message: `Đã gửi mã đến ${email}.` }
      : { ok: true, id: row.id, devCode: code, message: 'Đang chạy local nên không gửi email thật: mã hiện bên dưới.' }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

export async function confirmStudentEmail(verificationId: number, codeInput: string): Promise<ActionResult> {
  const passenger = await getPassengerSession()
  if (!passenger) return { ok: false, error: 'Phiên đăng nhập đã hết hạn.' }
  const code = String(codeInput ?? '').replace(/\D/g, '')
  const db = getDb()
  const [row] = await db
    .select()
    .from(studentVerifications)
    .where(
      and(
        eq(studentVerifications.id, Number(verificationId)),
        eq(studentVerifications.passengerId, passenger.id),
        eq(studentVerifications.method, 'email'),
        eq(studentVerifications.status, 'pending'),
      ),
    )
    .limit(1)
  if (!row || !row.codeHash || !row.codeExpiresAt || row.codeExpiresAt < new Date()) {
    return { ok: false, error: 'Mã đã hết hạn. Hãy gửi lại mã mới.' }
  }
  if (row.attempts >= MAX_CODE_ATTEMPTS) return { ok: false, error: 'Nhập sai quá nhiều lần. Hãy gửi lại mã mới.' }

  if (!safeEqual(row.codeHash, hmac('student-email-code', `${row.id}:${code}`))) {
    await db.update(studentVerifications).set({ attempts: row.attempts + 1 }).where(eq(studentVerifications.id, row.id))
    return { ok: false, error: 'Mã không đúng.' }
  }

  const now = new Date()
  await db.update(studentVerifications).set({ status: 'approved', reviewedAt: now }).where(eq(studentVerifications.id, row.id))
  await db
    .update(passengers)
    .set({ studentStatus: 'verified', studentSchool: row.school, studentVerifiedAt: now })
    .where(eq(passengers.id, passenger.id))
  revalidatePath('/hanh-khach', 'layout')
  return { ok: true, message: 'Đã xác thực sinh viên.' }
}

/** Method 2: a photo of the student card, reviewed by an admin. */
export async function submitStudentPhoto(schoolInput: string, studentCodeInput: string, photo: string): Promise<ActionResult> {
  const passenger = await getPassengerSession()
  if (!passenger) return { ok: false, error: 'Phiên đăng nhập đã hết hạn.' }
  const school = cleanSchool(schoolInput)
  const studentCode = String(studentCodeInput ?? '').trim().slice(0, 40) || null
  if (!school) return { ok: false, error: 'Vui lòng nhập tên trường.' }
  if (typeof photo !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(photo)) {
    return { ok: false, error: 'Ảnh không hợp lệ. Hãy chụp lại thẻ sinh viên.' }
  }
  if (photo.length > MAX_PHOTO_CHARS) return { ok: false, error: 'Ảnh quá lớn.' }

  await getDb().insert(studentVerifications).values({ passengerId: passenger.id, method: 'photo', school, studentCode, photo })
  await markPending(passenger.id, school)
  revalidatePath('/hanh-khach', 'layout')
  return { ok: true, message: 'Đã gửi ảnh thẻ. Quản trị viên sẽ duyệt trong thời gian sớm nhất.' }
}

/** Method 3: the QR code or barcode printed on the student card, reviewed by an admin. */
export async function submitStudentCardCode(schoolInput: string, cardCode: string): Promise<ActionResult> {
  const passenger = await getPassengerSession()
  if (!passenger) return { ok: false, error: 'Phiên đăng nhập đã hết hạn.' }
  const school = cleanSchool(schoolInput)
  const code = String(cardCode ?? '').trim().slice(0, 300)
  if (!school) return { ok: false, error: 'Vui lòng nhập tên trường.' }
  if (!code) return { ok: false, error: 'Chưa đọc được mã trên thẻ.' }

  await getDb()
    .insert(studentVerifications)
    .values({ passengerId: passenger.id, method: 'card_code', school, studentCode: code })
  await markPending(passenger.id, school)
  revalidatePath('/hanh-khach', 'layout')
  return { ok: true, message: 'Đã gửi mã thẻ sinh viên. Quản trị viên sẽ duyệt trong thời gian sớm nhất.' }
}

/** The rider's latest request of each kind, for the account page. */
export async function latestStudentRequests() {
  const passenger = await getPassengerSession()
  if (!passenger) return []
  return getDb()
    .select({
      id: studentVerifications.id,
      method: studentVerifications.method,
      school: studentVerifications.school,
      status: studentVerifications.status,
      createdAt: studentVerifications.createdAt,
    })
    .from(studentVerifications)
    .where(eq(studentVerifications.passengerId, passenger.id))
    .orderBy(desc(studentVerifications.createdAt))
    .limit(5)
}
