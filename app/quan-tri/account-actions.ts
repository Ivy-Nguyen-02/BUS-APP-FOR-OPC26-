'use server'

import { and, eq, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { createAdminSession, getAdminSession } from '@/lib/admin-auth'
import { generateSecret, generateTempPassword, hashPassword, sha256, verifyPassword } from '@/lib/auth/password'
import { getDb } from '@/lib/db'
import { admins, cameras, drivers, routes, vehicles } from '@/lib/db/schema'

/** Result of an admin form. `secret` (a temporary password or camera key) is shown once and never stored in clear. */
export type AdminFormState = { ok?: boolean; error?: string; message?: string; secret?: { label: string; value: string } }
export type RowResult = { ok: true; message?: string; secret?: { label: string; value: string } } | { ok: false; error: string }

const USERNAME = /^[a-z0-9][a-z0-9._-]{2,31}$/
const EXPIRED = 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'

function text(formData: FormData, name: string, max = 100) {
  return String(formData.get(name) ?? '').trim().slice(0, max)
}

function intIn(formData: FormData, name: string, min: number, max: number) {
  const value = Number(formData.get(name))
  return Number.isInteger(value) && value >= min && value <= max ? value : null
}

/** Use the typed password, or make one up and hand it back once. */
async function passwordFrom(formData: FormData): Promise<{ hash: string; generated?: string } | { error: string }> {
  const typed = String(formData.get('password') ?? '')
  if (!typed) {
    const generated = generateTempPassword()
    return { hash: await hashPassword(generated), generated }
  }
  if (typed.length < 8 || typed.length > 128) return { error: 'Mật khẩu cần từ 8 đến 128 ký tự (hoặc để trống để tạo tự động).' }
  return { hash: await hashPassword(typed) }
}

// ---------------------------------------------------------------- Drivers

export async function createDriver(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  if (!(await getAdminSession())) return { error: EXPIRED }
  const username = text(formData, 'username', 32).toLowerCase()
  const displayName = text(formData, 'displayName')
  const vehicleId = text(formData, 'vehicleId', 40)
  if (!USERNAME.test(username)) return { error: 'Tên đăng nhập 3–32 ký tự: chữ thường không dấu, số, dấu . _ -' }
  if (displayName.length < 2) return { error: 'Vui lòng nhập họ tên tài xế.' }
  const db = getDb()
  const [vehicle] = await db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, vehicleId)).limit(1)
  if (!vehicle) return { error: 'Chọn xe cho tài xế.' }
  const password = await passwordFrom(formData)
  if ('error' in password) return { error: password.error }

  const [created] = await db
    .insert(drivers)
    .values({ username, displayName, vehicleId, passwordHash: password.hash })
    .onConflictDoNothing()
    .returning({ id: drivers.id })
  if (!created) return { error: `Tên đăng nhập "${username}" đã có người dùng.` }
  revalidatePath('/quan-tri/tai-xe')
  return {
    ok: true,
    message: `Đã tạo tài khoản tài xế ${username}.`,
    ...(password.generated ? { secret: { label: `Mật khẩu của ${username}`, value: password.generated } } : {}),
  }
}

export async function setDriverActive(driverId: number, active: boolean): Promise<RowResult> {
  if (!(await getAdminSession())) return { ok: false, error: EXPIRED }
  await getDb()
    .update(drivers)
    .set({ active, ...(active ? {} : { sessionVersion: sql`${drivers.sessionVersion} + 1` }) })
    .where(eq(drivers.id, Number(driverId)))
  revalidatePath('/quan-tri/tai-xe')
  return { ok: true }
}

export async function resetDriverPassword(driverId: number): Promise<RowResult> {
  if (!(await getAdminSession())) return { ok: false, error: EXPIRED }
  const password = generateTempPassword()
  const [row] = await getDb()
    .update(drivers)
    .set({ passwordHash: await hashPassword(password), sessionVersion: sql`${drivers.sessionVersion} + 1` })
    .where(eq(drivers.id, Number(driverId)))
    .returning({ username: drivers.username })
  if (!row) return { ok: false, error: 'Không tìm thấy tài xế.' }
  return { ok: true, secret: { label: `Mật khẩu mới của ${row.username}`, value: password } }
}

export async function changeDriverVehicle(driverId: number, vehicleId: string): Promise<RowResult> {
  if (!(await getAdminSession())) return { ok: false, error: EXPIRED }
  const db = getDb()
  const [vehicle] = await db.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, String(vehicleId))).limit(1)
  if (!vehicle) return { ok: false, error: 'Xe không tồn tại.' }
  await db.update(drivers).set({ vehicleId: vehicle.id }).where(eq(drivers.id, Number(driverId)))
  revalidatePath('/quan-tri/tai-xe')
  return { ok: true, message: 'Đã đổi xe. Tài xế thấy xe mới ở lần tải trang tiếp theo.' }
}

// ---------------------------------------------------------------- Vehicles

async function issueCameraKey(vehicleId: string) {
  const key = generateSecret()
  await getDb()
    .insert(cameras)
    .values({ id: vehicleId, kind: 'bus', vehicleId, keyHash: sha256(key) })
    .onConflictDoUpdate({ target: cameras.id, set: { keyHash: sha256(key) } })
  return key
}

export async function createVehicle(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  if (!(await getAdminSession())) return { error: EXPIRED }
  const id = text(formData, 'id', 20).toUpperCase()
  const plate = text(formData, 'plate', 20).toUpperCase().replace(/\s+/g, '')
  const routeNumber = text(formData, 'routeNumber', 10)
  const seats = intIn(formData, 'seats', 1, 120)
  const standing = intIn(formData, 'standing', 0, 150)
  if (!/^[A-Z0-9_]{2,20}$/.test(id)) return { error: 'Mã xe 2–20 ký tự: chữ in hoa, số, dấu _ (ví dụ BUS_03). Camera AI trên xe gửi mã này.' }
  if (!/^\d{2}[A-Z]{1,2}\d?-?[\d.]{4,6}$/.test(plate)) return { error: 'Biển số không hợp lệ (ví dụ 51B-123.45).' }
  if (seats === null || standing === null) return { error: 'Số chỗ ngồi 1–120, chỗ đứng 0–150.' }
  const db = getDb()
  const [route] = await db.select({ number: routes.number }).from(routes).where(and(eq(routes.number, routeNumber), eq(routes.active, true))).limit(1)
  if (!route) return { error: 'Chọn tuyến cho xe.' }

  const [taken] = await db.select({ id: vehicles.id, plate: vehicles.plate }).from(vehicles).where(sql`${vehicles.id} = ${id} or ${vehicles.plate} = ${plate}`).limit(1)
  if (taken) return { error: taken.id === id ? `Mã xe ${id} đã tồn tại.` : `Biển số ${plate} đã có.` }
  await db.insert(vehicles).values({ id, plate, routeNumber, seats, standing })

  const withCamera = formData.get('withCamera') === 'on'
  const key = withCamera ? await issueCameraKey(id) : null
  revalidatePath('/quan-tri/xe')
  return {
    ok: true,
    message: `Đã thêm xe ${plate} (${id}) vào tuyến ${routeNumber}.`,
    ...(key ? { secret: { label: `Khoá API camera ${id} — dán vào cấu hình camera trên xe`, value: key } } : {}),
  }
}

export async function updateVehicle(vehicleId: string, routeNumber: string, seats: number, standing: number): Promise<RowResult> {
  if (!(await getAdminSession())) return { ok: false, error: EXPIRED }
  if (!Number.isInteger(seats) || seats < 1 || seats > 120 || !Number.isInteger(standing) || standing < 0 || standing > 150) {
    return { ok: false, error: 'Số chỗ ngồi 1–120, chỗ đứng 0–150.' }
  }
  const db = getDb()
  const [route] = await db.select({ number: routes.number }).from(routes).where(eq(routes.number, String(routeNumber))).limit(1)
  if (!route) return { ok: false, error: 'Tuyến không tồn tại.' }
  await db.update(vehicles).set({ routeNumber: route.number, seats, standing }).where(eq(vehicles.id, String(vehicleId)))
  revalidatePath('/quan-tri/xe')
  return { ok: true, message: 'Đã lưu.' }
}

/** Create the vehicle's onboard camera, or replace its key (the old key stops working). */
export async function rotateVehicleCameraKey(vehicleId: string): Promise<RowResult> {
  if (!(await getAdminSession())) return { ok: false, error: EXPIRED }
  const [vehicle] = await getDb().select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, String(vehicleId))).limit(1)
  if (!vehicle) return { ok: false, error: 'Xe không tồn tại.' }
  const key = await issueCameraKey(vehicle.id)
  revalidatePath('/quan-tri/xe')
  return { ok: true, secret: { label: `Khoá API mới của camera ${vehicle.id} (khoá cũ đã ngừng hoạt động)`, value: key } }
}

// ---------------------------------------------------------------- Admins

export async function createAdmin(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  if (!(await getAdminSession())) return { error: EXPIRED }
  const username = text(formData, 'username', 32).toLowerCase()
  const displayName = text(formData, 'displayName')
  if (!USERNAME.test(username)) return { error: 'Tên đăng nhập 3–32 ký tự: chữ thường không dấu, số, dấu . _ -' }
  if (displayName.length < 2) return { error: 'Vui lòng nhập tên hiển thị.' }
  const password = await passwordFrom(formData)
  if ('error' in password) return { error: password.error }
  const [created] = await getDb()
    .insert(admins)
    .values({ username, displayName, passwordHash: password.hash })
    .onConflictDoNothing()
    .returning({ id: admins.id })
  if (!created) return { error: `Tên đăng nhập "${username}" đã có người dùng.` }
  revalidatePath('/quan-tri/quan-tri-vien')
  return {
    ok: true,
    message: `Đã tạo quản trị viên ${username}.`,
    ...(password.generated ? { secret: { label: `Mật khẩu của ${username}`, value: password.generated } } : {}),
  }
}

export async function setAdminActive(adminId: number, active: boolean): Promise<RowResult> {
  const me = await getAdminSession()
  if (!me) return { ok: false, error: EXPIRED }
  if (Number(adminId) === me.id) return { ok: false, error: 'Không thể tự khoá tài khoản của mình.' }
  await getDb()
    .update(admins)
    .set({ active, ...(active ? {} : { sessionVersion: sql`${admins.sessionVersion} + 1` }) })
    .where(eq(admins.id, Number(adminId)))
  revalidatePath('/quan-tri/quan-tri-vien')
  return { ok: true }
}

export async function resetAdminPassword(adminId: number): Promise<RowResult> {
  const me = await getAdminSession()
  if (!me) return { ok: false, error: EXPIRED }
  if (Number(adminId) === me.id) return { ok: false, error: 'Dùng mục "Đổi mật khẩu của tôi".' }
  const password = generateTempPassword()
  const [row] = await getDb()
    .update(admins)
    .set({ passwordHash: await hashPassword(password), sessionVersion: sql`${admins.sessionVersion} + 1` })
    .where(eq(admins.id, Number(adminId)))
    .returning({ username: admins.username })
  if (!row) return { ok: false, error: 'Không tìm thấy quản trị viên.' }
  return { ok: true, secret: { label: `Mật khẩu mới của ${row.username}`, value: password } }
}

export async function changeOwnAdminPassword(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const me = await getAdminSession()
  if (!me) return { error: EXPIRED }
  const next = String(formData.get('next') ?? '')
  if (next.length < 8 || next.length > 128) return { error: 'Mật khẩu mới cần từ 8 đến 128 ký tự.' }
  if (next !== String(formData.get('confirm') ?? '')) return { error: 'Hai lần nhập mật khẩu mới không khớp.' }
  const db = getDb()
  const [row] = await db.select().from(admins).where(eq(admins.id, me.id)).limit(1)
  if (!row || !(await verifyPassword(String(formData.get('current') ?? '').slice(0, 128), row.passwordHash))) {
    return { error: 'Mật khẩu hiện tại không đúng.' }
  }
  const version = row.sessionVersion + 1
  await db.update(admins).set({ passwordHash: await hashPassword(next), sessionVersion: version }).where(eq(admins.id, me.id))
  await createAdminSession(me.id, version)
  return { ok: true, message: 'Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.' }
}
