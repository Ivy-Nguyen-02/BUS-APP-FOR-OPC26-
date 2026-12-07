import type { Metadata } from 'next'
import { asc, eq } from 'drizzle-orm'
import { UserRound } from 'lucide-react'
import { CreateDriverForm, DriverRowActions } from '@/components/admin/driver-admin'
import { requireAdmin } from '@/lib/admin-auth'
import { getDb } from '@/lib/db'
import { drivers, vehicles } from '@/lib/db/schema'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Tài xế – Quản trị SmartBus' }

export default async function DriversAdminPage() {
  await requireAdmin()
  const db = getDb()
  const [rows, vehicleList] = await Promise.all([
    db
      .select({
        id: drivers.id,
        username: drivers.username,
        displayName: drivers.displayName,
        vehicleId: drivers.vehicleId,
        active: drivers.active,
        plate: vehicles.plate,
        routeNumber: vehicles.routeNumber,
        createdAt: drivers.createdAt,
      })
      .from(drivers)
      .innerJoin(vehicles, eq(vehicles.id, drivers.vehicleId))
      .orderBy(asc(drivers.username)),
    db.select({ id: vehicles.id, plate: vehicles.plate, routeNumber: vehicles.routeNumber }).from(vehicles).orderBy(asc(vehicles.id)),
  ])

  return (
    <div className="flex flex-col gap-4">
      <h1 className="flex items-center gap-2 text-xl font-bold">
        <UserRound className="size-6" aria-hidden="true" />
        Tài xế ({rows.length})
      </h1>
      <CreateDriverForm vehicles={vehicleList} />
      <ul className="flex flex-col gap-3">
        {rows.map((d) => (
          <li key={d.id} className={cn('flex flex-col gap-3 rounded-2xl border bg-white p-4', !d.active && 'opacity-70')}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-bold">
                  {d.displayName} <span className="font-mono text-sm font-normal text-muted-foreground">@{d.username}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  Xe {d.plate} · tuyến {d.routeNumber}
                </p>
              </div>
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', d.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800')}>
                {d.active ? 'Đang hoạt động' : 'Đã khoá'}
              </span>
            </div>
            <DriverRowActions driver={d} vehicles={vehicleList} />
          </li>
        ))}
      </ul>
    </div>
  )
}
