import { LogOut } from 'lucide-react'
import { logoutAdmin } from '@/app/quan-tri/actions'
import { AdminNav } from '@/components/admin/admin-nav'
import { requireAdmin } from '@/lib/admin-auth'

export default async function AdminLayout({ children }: LayoutProps<'/quan-tri'>) {
  const admin = await requireAdmin()
  return (
    <div className="min-h-dvh bg-muted/40">
      <header className="flex items-center justify-between bg-white px-4 py-3">
        <div>
          <p className="font-extrabold">Quản trị SmartBus</p>
          <p className="text-xs text-muted-foreground">{admin.displayName}</p>
        </div>
        <form action={logoutAdmin}>
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted">
            <LogOut className="size-4" aria-hidden="true" />
            Đăng xuất
          </button>
        </form>
      </header>
      <AdminNav />
      <div className="mx-auto max-w-5xl p-4">{children}</div>
    </div>
  )
}
