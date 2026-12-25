import type { Metadata } from 'next'
import { AuthShell } from '@/components/passenger/account/auth-shell'
import { ForgotPasswordForm } from '@/components/passenger/account/forgot-password-form'

export const metadata: Metadata = { title: 'Quên mật khẩu – SmartBus' }

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Quên mật khẩu" subtitle="Nhận mã qua SMS để đặt mật khẩu mới. Mọi thiết bị khác sẽ bị đăng xuất.">
      <ForgotPasswordForm />
    </AuthShell>
  )
}
