import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { LoginForm } from '@/components/account/login-form'
import { AuthShell } from '@/components/passenger/account/auth-shell'
import { getDriverSession } from '@/lib/driver-auth'
import { driverNext, passengerNext } from '@/lib/login-target'
import { getPassengerSession } from '@/lib/passenger-auth'

export const metadata: Metadata = { title: 'Đăng nhập – SmartBus', description: 'Một trang đăng nhập cho cả hành khách và tài xế.' }

export default async function LoginPage({ searchParams }: PageProps<'/dang-nhap'>) {
  const { next } = await searchParams
  const forPassenger = passengerNext(next)
  const forDriver = driverNext(next)
  const [passenger, driver] = await Promise.all([getPassengerSession(), getDriverSession()])
  // Someone may be signed in to one app and come here for the other: only skip the form for the app they are heading to.
  if (forPassenger && passenger) redirect(forPassenger)
  if (forDriver && driver) redirect(forDriver)
  return (
    <AuthShell title="Đăng nhập" subtitle="Chọn loại tài khoản của bạn.">
      <LoginForm next={forPassenger ?? forDriver} startAs={forDriver ? 'driver' : 'passenger'} signedIn={{ passenger: passenger !== null, driver: driver !== null }} />
    </AuthShell>
  )
}
