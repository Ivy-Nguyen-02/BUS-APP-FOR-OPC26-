'use client'

import { Eye, MapPin } from 'lucide-react'
import type { StationWaiting } from '@/lib/live-types'
import { useWaitingStations } from '@/lib/use-waiting-stations'
import { cn } from '@/lib/utils'

export function WaitingStations({ initial }: { initial: StationWaiting[] }) {
  const { stations, live } = useWaitingStations(initial)
  const total = stations.reduce((sum, s) => sum + s.waiting, 0)
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-bold">
          <Eye className="size-6" aria-hidden="true" />
          Khách khiếm thị đang chờ xe ({total})
        </h1>
        <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn('size-2 rounded-full', live ? 'bg-emerald-500' : 'bg-gray-400')} aria-hidden="true" />
          {live ? 'Cập nhật trực tiếp' : 'Cập nhật mỗi 3 giây'}
        </p>
      </div>
      {stations.length === 0 && <p className="rounded-2xl border bg-white p-6 text-center text-muted-foreground">Chưa có khách nào xác nhận lên xe.</p>}
      <ul className="grid gap-4 md:grid-cols-2">
        {stations.map((s) => (
          <li key={s.station_id} className="flex flex-col gap-3 rounded-2xl border bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-center gap-2 font-bold">
                <MapPin className="size-5 shrink-0" aria-hidden="true" />
                {s.name}
              </p>
              <span className="shrink-0 rounded-full bg-orange-100 px-2.5 py-1 text-sm font-bold text-orange-900">{s.waiting} khách</span>
            </div>
            <ul className="flex flex-wrap gap-2 text-sm">
              {s.buses.map((b) => (
                <li key={b.bus_id} className="rounded-lg bg-muted px-2.5 py-1.5 font-semibold">
                  Tuyến {b.route_id}: {b.riders} khách
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted-foreground">Tính các khách đã xác nhận lên xe trong chế độ hỗ trợ khiếm thị; tự trừ khi xe rời trạm.</p>
    </>
  )
}
