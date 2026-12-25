'use client'

import { Armchair, PersonStanding, Users } from 'lucide-react'
import { simulatedBusLoad, type BusLoad } from '@/lib/crowd-sim'
import type { LiveVehicle } from '@/lib/live-types'
import { cn } from '@/lib/utils'

const STATUS: Record<BusLoad['level'], { text: string; tone: string; bar: string }> = {
  seats: { text: 'Còn chỗ ngồi', tone: 'bg-passenger-soft text-passenger', bar: 'bg-passenger' },
  standing: { text: 'Hết ghế, còn chỗ đứng', tone: 'bg-amber-50 text-amber-700', bar: 'bg-amber-500' },
  full: { text: 'Xe đã đầy', tone: 'bg-red-50 text-red-700', bar: 'bg-red-500' },
}

type Props = {
  routeRef: string
  routeDisplay: string
  directionKey: string
  stopId: number | string
  /** A bus of this route whose onboard camera is reporting; replaces the simulated count. */
  vehicle?: LiveVehicle
  /** Simulated camera clock from useCrowdClock. */
  now: number
}

function cameraLoad({ passengers, seats, capacity }: LiveVehicle): BusLoad {
  const seatsFree = Math.max(0, seats - passengers)
  const standingFree = Math.max(0, capacity - Math.max(passengers, seats))
  return {
    onboard: passengers,
    seats,
    standing: Math.max(0, capacity - seats),
    seatsFree,
    standingFree,
    level: seatsFree > 0 ? 'seats' : standingFree > 0 ? 'standing' : 'full',
  }
}

/** Onboard people count and free seats / standing places of the next bus (AI Cam; simulated when no bus of the route reports). */
export function BusLoadPanel({ routeRef, routeDisplay, directionKey, stopId, vehicle, now }: Props) {
  const load = vehicle ? cameraLoad(vehicle) : simulatedBusLoad(routeRef, directionKey, stopId, now)
  const capacity = load.seats + load.standing
  const status = STATUS[load.level]
  const time = new Date(vehicle?.updatedAt ?? now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })

  return (
    <section
      aria-label={`Tình trạng xe ${routeDisplay}`}
      className="mt-2 rounded-xl border bg-white p-3 text-foreground"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground">{vehicle ? `Xe ${routeDisplay} · ${vehicle.plate}` : `Xe ${routeDisplay} sắp tới`}</p>
        <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-bold', status.tone)} role="status">
          {status.text}
        </span>
      </div>

      <p className="mt-2 flex items-baseline gap-1.5">
        <Users className="size-4 self-center text-muted-foreground" aria-hidden="true" />
        <span className="text-2xl font-extrabold tabular-nums">{load.onboard}</span>
        <span className="text-sm text-muted-foreground">/ {capacity} người trên xe</span>
      </p>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label="Mức đầy của xe"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={load.onboard}
      >
        <div className={cn('h-full rounded-full transition-all', status.bar)} style={{ width: `${Math.min(100, (load.onboard / capacity) * 100)}%` }} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <PlaceTile
          icon={<Armchair className="size-4" aria-hidden="true" />}
          free={load.seatsFree}
          total={load.seats}
          label="ghế ngồi"
          emptyText="Hết ghế ngồi"
        />
        <PlaceTile
          icon={<PersonStanding className="size-4" aria-hidden="true" />}
          free={load.standingFree}
          total={load.standing}
          label="chỗ đứng"
          emptyText="Hết chỗ đứng"
        />
      </div>

      <p className="mt-2 text-[11px] text-muted-foreground">
        Camera AI trên xe · cập nhật lúc {time}{vehicle ? '' : ' (dữ liệu giả lập)'}
      </p>
    </section>
  )
}

function PlaceTile({
  icon,
  free,
  total,
  label,
  emptyText,
}: {
  icon: React.ReactNode
  free: number
  total: number
  label: string
  emptyText: string
}) {
  const none = free === 0
  return (
    <div className={cn('rounded-lg px-3 py-2', none ? 'bg-muted text-muted-foreground' : 'bg-passenger-soft text-passenger')}>
      <p className="flex items-center gap-1.5 text-xs font-medium">
        {icon}
        {none ? emptyText : `Còn ${label}`}
      </p>
      <p className="mt-0.5 text-lg font-bold tabular-nums">
        {free}
        <span className="text-xs font-medium opacity-70"> / {total}</span>
      </p>
    </div>
  )
}
