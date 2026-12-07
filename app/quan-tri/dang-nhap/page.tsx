import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { AdminLoginForm } from '@/components/admin/admin-login-form'
import { getAdminSession } from '@/lib/admin-auth'

export const metadata: Metadata = { title: 'Đăng nhập quản trị – SmartBus' }

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect('/quan-tri')
  return (
    <main className="flex min-h-dvh items-center justify-center bg-white px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-foreground text-background">
            <ShieldCheck className="size-9" aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight">Quản trị SmartBus</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Duyệt yêu cầu xác thực sinh viên.</p>
        </div>
        <AdminLoginForm />
      </div>
    </main>
  )
}
