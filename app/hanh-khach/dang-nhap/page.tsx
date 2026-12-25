import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthShell } from '@/components/passenger/account/auth-shell'
import { PassengerAuthForm } from '@/components/passenger/account/passenger-auth-form'
import { getPassengerSession } from '@/lib/passenger-auth'

export const metadata: Metadata = { title: 'Đăng nhập hành khách – SmartBus' }

export default async function PassengerLoginPage({ searchParams }: PageProps<'/hanh-khach/dang-nhap'>) {
  const { next } = await searchParams
  const target = typeof next === 'string' && next.startsWith('/hanh-khach') ? next : undefined
  if (await getPassengerSession()) redirect(target ?? '/hanh-khach/tai-khoan')
  return (
    <AuthShell title="Đăng nhập" subtitle="Đăng nhập để liên kết CCCD, xác thực sinh viên và dùng mã QR đi xe.">
      <PassengerAuthForm mode="login" next={target} />
    </AuthShell>
  )
}
