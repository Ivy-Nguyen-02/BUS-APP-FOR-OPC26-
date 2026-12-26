'use server'

import { redirect, RedirectType } from 'next/navigation'
import { createDriverSession, loginLockedMinutes, verifyCredentials } from '@/lib/driver-auth'
import { driverNext, passengerNext } from '@/lib/login-target'
import { createPassengerSession, normalizePhone, passengerLoginLimiter, verifyPassengerCredentials } from '@/lib/passenger-auth'

export type LoginRole = 'passenger' | 'driver'
export type LoginState = { error?: string; account?: string; role?: LoginRole }

/** One sign-in page for riders and drivers. Only the kind of account chosen there is checked. */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const role: LoginRole = formData.get('role') === 'driver' ? 'driver' : 'passenger'
  const account = String(formData.get('account') ?? '').trim().slice(0, 64)
  const password = String(formData.get('password') ?? '').slice(0, 128)
  const next = String(formData.get('next') ?? '')
  const fail = (error: string): LoginState => ({ error, account, role })
  const tooMany = (minutes: number) => fail(`Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.`)

  if (role === 'driver') {
    if (!account || !password) return fail('Vui lòng nhập tên đăng nhập và mật khẩu.')
    const locked = loginLockedMinutes(account)
    if (locked > 0) return tooMany(locked)
    const driver = await verifyCredentials(account, password)
    if (!driver) return fail('Tên đăng nhập hoặc mật khẩu tài xế không đúng.')
    await createDriverSession(driver.id, driver.sessionVersion)
    redirect(driverNext(next) ?? '/tai-xe', RedirectType.replace)
  }

  if (!account || !password) return fail('Vui lòng nhập số điện thoại và mật khẩu.')
  const phone = normalizePhone(account)
  if (!phone) return fail('Số điện thoại không hợp lệ.')
  const locked = passengerLoginLimiter.lockedMinutes(phone)
  if (locked > 0) return tooMany(locked)
  const passenger = await verifyPassengerCredentials(phone, password)
  if (!passenger) return fail('Số điện thoại hoặc mật khẩu không đúng.')
  await createPassengerSession(passenger.id, passenger.sessionVersion)
  // In place of the sign-in page, so that the phone's Back button does not show it again.
  redirect(passengerNext(next) ?? '/hanh-khach', RedirectType.replace)
}
