import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { AuthShell } from '@/components/passenger/account/auth-shell'
import { RegisterForm } from '@/components/passenger/account/register-form'
import { getPassengerSession } from '@/lib/passenger-auth'

export const metadata: Metadata = { title: 'Tạo tài khoản hành khách – SmartBus' }

export default async function PassengerRegisterPage() {
  if (await getPassengerSession()) redirect('/hanh-khach/tai-khoan')
  return (
    <AuthShell title="Tạo tài khoản" subtitle="Sau khi tạo, liên kết CCCD để có mã QR đi xe buýt.">
      <RegisterForm />
    </AuthShell>
  )
}
