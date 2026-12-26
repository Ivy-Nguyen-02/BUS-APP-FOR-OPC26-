import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { AdminLoginForm } from '@/components/admin/admin-login-form'
import { getAdminSession } from '@/lib/admin-auth'

export const metadata: Metadata = { title: 'Đăng nhập quản trị – SmartBus' }

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect('/admin')
  return (
    <main className="flex min-h-dvh items-center justify-center bg-white px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-foreground text-background">
            <ShieldCheck className="size-9" aria-hidden="true" />
          </span>
          <h1 className="text-2xl font-extrabold tracking-tight">Quản trị SmartBus</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Dành cho người quản lý hệ thống.</p>
        </div>
        <AdminLoginForm />
        <Link href="/dang-nhap" className="mt-4 block py-2 text-center text-sm font-semibold text-muted-foreground hover:underline">
          Bạn là hành khách hoặc tài xế? Đăng nhập tại đây
        </Link>
      </div>
    </main>
  )
}
