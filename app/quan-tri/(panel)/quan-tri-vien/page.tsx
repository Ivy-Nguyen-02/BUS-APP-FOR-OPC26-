import type { Metadata } from 'next'
import { asc } from 'drizzle-orm'
import { ShieldCheck } from 'lucide-react'
import { AdminRowActions, ChangeOwnPasswordForm, CreateAdminForm } from '@/components/admin/admin-accounts'
import { requireAdmin } from '@/lib/admin-auth'
import { getDb } from '@/lib/db'
import { admins } from '@/lib/db/schema'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Quản trị viên – Quản trị SmartBus' }

export default async function AdminsPage() {
  const me = await requireAdmin()
  const rows = await getDb()
    .select({ id: admins.id, username: admins.username, displayName: admins.displayName, active: admins.active, createdAt: admins.createdAt })
    .from(admins)
    .orderBy(asc(admins.username))

  return (
    <div className="flex flex-col gap-4">
      <h1 className="flex items-center gap-2 text-xl font-bold">
        <ShieldCheck className="size-6" aria-hidden="true" />
        Quản trị viên ({rows.length})
      </h1>
      <CreateAdminForm />
      <ul className="flex flex-col gap-3">
        {rows.map((a) => (
          <li key={a.id} className={cn('flex flex-col gap-3 rounded-2xl border bg-white p-4', !a.active && 'opacity-70')}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-bold">
                {a.displayName} <span className="font-mono text-sm font-normal text-muted-foreground">@{a.username}</span>
                {a.id === me.id && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">Bạn</span>}
              </p>
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', a.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800')}>
                {a.active ? 'Đang hoạt động' : 'Đã khoá'}
              </span>
            </div>
            {a.id !== me.id && <AdminRowActions admin={a} />}
          </li>
        ))}
      </ul>
      <ChangeOwnPasswordForm />
    </div>
  )
}
