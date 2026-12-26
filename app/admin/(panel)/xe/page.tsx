import type { Metadata } from 'next'
import { asc, eq, sql } from 'drizzle-orm'
import { BusFront } from 'lucide-react'
import { CreateVehicleForm, VehicleEditor } from '@/components/admin/vehicle-admin'
import { requireAdmin } from '@/lib/admin-auth'
import { getDb } from '@/lib/db'
import { cameras, drivers, routes, vehicles } from '@/lib/db/schema'

export const metadata: Metadata = { title: 'Xe buýt – Quản trị SmartBus' }

export default async function VehiclesAdminPage() {
  await requireAdmin()
  const db = getDb()
  const [rows, routeList] = await Promise.all([
    db
      .select({
        id: vehicles.id,
        plate: vehicles.plate,
        routeNumber: vehicles.routeNumber,
        seats: vehicles.seats,
        standing: vehicles.standing,
        drivers: sql<number>`(select count(*)::int from ${drivers} where ${drivers.vehicleId} = ${vehicles.id})`,
        cameraId: cameras.id,
        lastSeenAt: cameras.lastSeenAt,
      })
      .from(vehicles)
      .leftJoin(cameras, eq(cameras.vehicleId, vehicles.id))
      .orderBy(asc(vehicles.id)),
    db.select({ number: routes.number, name: routes.name }).from(routes).where(eq(routes.active, true)),
  ])
  routeList.sort((a, b) => a.number.localeCompare(b.number, 'vi', { numeric: true }))

  return (
    <div className="flex flex-col gap-4">
      <h1 className="flex items-center gap-2 text-xl font-bold">
        <BusFront className="size-6" aria-hidden="true" />
        Xe buýt ({rows.length})
      </h1>
      <CreateVehicleForm routes={routeList} />
      <ul className="flex flex-col gap-3">
        {rows.map((v) => (
          <li key={v.id} className="flex flex-col gap-3 rounded-2xl border bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-bold">
                {v.plate} <span className="font-mono text-sm font-normal text-muted-foreground">{v.id}</span>
              </p>
              <p className="text-xs text-muted-foreground">
                {v.drivers} tài xế · {v.seats + v.standing} chỗ ·{' '}
                {v.cameraId
                  ? v.lastSeenAt
                    ? `camera gửi lần cuối ${v.lastSeenAt.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`
                    : 'camera chưa gửi dữ liệu'
                  : 'chưa có camera'}
              </p>
            </div>
            <VehicleEditor
              vehicle={{ id: v.id, plate: v.plate, routeNumber: v.routeNumber, seats: v.seats, standing: v.standing, drivers: v.drivers, hasCamera: Boolean(v.cameraId) }}
              routes={routeList}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
