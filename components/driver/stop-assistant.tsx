'use client'

import { ArrowDownToLine, CameraOff, Eye, MapPin, TicketCheck, UsersRound, type LucideIcon } from 'lucide-react'
import type { BoardingEntry } from '@/lib/live-types'
import { cn } from '@/lib/utils'

export type DriverStop = {
  id: string
  name: string
  order: number
  passed: boolean
  /** Distance along the route; null until the first GPS fix. */
  meters: number | null
  etaMin: number | null
  waiting: number
  /** True when `waiting` comes from a live station camera, false when simulated. */
  fromCamera: boolean
  cameraBlocked: boolean
  /** From riders' confirmations and help requests at the stop; simulated while there are none. */
  pickupRequested: boolean
  /** Stop-request button inside the bus; simulated until it is connected. */
  alightRequested: boolean
  assisted: boolean
  /** What riders at the stop confirmed in the last few minutes, if anything. */
  boarding?: BoardingEntry
}

/** From here on the driver is told to slow down and pull in. */
const PULL_IN_M = 300

function formatDistance(m: number | null) {
  if (m === null) return '--'
  return m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 10) * 10} m`
}

function crowdTone(n: number) {
  if (n >= 10) return 'bg-red-600 text-white'
  if (n >= 5) return 'bg-amber-400 text-amber-950'
  return 'bg-emerald-600 text-white'
}

// Read-only indicator fed by an external button system; it is deliberately not a control.
function StopSignal({
  active,
  icon: Icon,
  on,
  off,
  source,
}: {
  active: boolean
  icon: LucideIcon
  on: string
  off: string
  source: string
}) {
  return (
    <div
      className={cn(
        'flex select-none items-center gap-2 rounded-xl bg-white px-3 py-3 leading-tight',
        active ? 'text-foreground' : 'text-muted-foreground',
      )}
    >
      <Icon className={cn('size-6 shrink-0', active ? 'text-driver' : 'text-muted-foreground')} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-base font-semibold">{active ? on : off}</p>
        <p className="text-xs font-normal text-muted-foreground">{source}</p>
      </div>
    </div>
  )
}

export function StopAssistant({ nextStop, stops, atStop = false }: { nextStop: DriverStop; stops: DriverStop[]; atStop?: boolean }) {
  const upcoming = stops.filter((s) => !s.passed && s.id !== nextStop.id).slice(0, 4)
  // Only the two button systems decide whether to stop; visually impaired passengers press them too.
  const mustStop = nextStop.pickupRequested || nextStop.alightRequested
  const near = atStop || (nextStop.meters !== null && nextStop.meters <= PULL_IN_M)

  return (
    <section aria-labelledby="stop-assistant-title" className="flex flex-col gap-3">
      <div
        className={cn(
          'rounded-2xl border-2 p-4 shadow-sm',
          mustStop ? 'border-emerald-600 bg-emerald-50' : 'border-slate-300 bg-slate-50',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="stop-assistant-title" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {atStop ? 'Đang dừng tại trạm' : 'Trạm kế tiếp'}
            </h2>
            <p className="mt-1 flex items-start gap-2 text-2xl font-extrabold leading-tight text-balance">
              <MapPin className="mt-1 size-6 shrink-0 text-driver" aria-hidden="true" />
              {nextStop.name}
            </p>
          </div>
          <span
            className="shrink-0 rounded-full bg-white px-3 py-1 text-base font-bold tabular-nums shadow-sm"
            aria-label={nextStop.meters === null ? 'Chưa có vị trí GPS' : `Còn ${formatDistance(nextStop.meters)}, khoảng ${nextStop.etaMin} phút`}
          >
            {formatDistance(nextStop.meters)}
          </span>
        </div>

        <div
          aria-live="polite"
          className={cn(
            'mt-4 rounded-2xl px-4 py-4 text-center text-white',
            mustStop ? 'bg-emerald-600' : 'bg-slate-500',
          )}
        >
          <p className="text-2xl font-extrabold uppercase leading-tight tracking-wide sm:text-3xl">
            {!mustStop ? 'Đi tiếp' : near ? 'Dừng đón / trả khách' : 'Trạm tới có khách'}
          </p>
          <p className="mt-1 text-sm font-semibold opacity-95">
            {!mustStop ? 'Không có khách đón hoặc xuống tại trạm này' : near ? 'Chuẩn bị giảm tốc và tấp vào trạm' : 'Sẽ cần dừng đón / trả khách'}
          </p>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3" aria-live="polite">
          <StopSignal
            active={nextStop.pickupRequested}
            icon={UsersRound}
            on="Có khách đón"
            off="Không có khách đón"
            source={nextStop.assisted || nextStop.boarding ? 'Khách đã báo từ trạm' : 'Nút bấm tại trạm (mô phỏng)'}
          />
          <StopSignal
            active={nextStop.alightRequested}
            icon={ArrowDownToLine}
            on="Có khách xuống"
            off="Không có khách xuống"
            source="Nút báo xuống trên xe (mô phỏng)"
          />
        </div>

        {nextStop.assisted && (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl bg-orange-100 px-4 py-3 text-sm font-bold text-orange-900"
          >
            <Eye className="size-5 shrink-0" aria-hidden="true" />
            Có hành khách khiếm thị cần hỗ trợ lên xe
          </p>
        )}
        {nextStop.boarding && (nextStop.boarding.riders > 0 || nextStop.boarding.noRiders) && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-driver-soft px-4 py-3 text-sm font-bold text-driver">
            <TicketCheck className="size-5 shrink-0" aria-hidden="true" />
            {nextStop.boarding.riders > 0
              ? `${nextStop.boarding.riders} khách đã xác nhận lên xe tại trạm`
              : 'Trạm báo không có khách lên chuyến này'}
          </p>
        )}
        {nextStop.cameraBlocked && (
          <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-900">
            <CameraOff className="size-5 shrink-0" aria-hidden="true" />
            Camera tại trạm đang bị che, số người chờ có thể sai
          </p>
        )}
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className={cn('size-2 shrink-0 rounded-full', nextStop.fromCamera ? 'bg-emerald-500' : 'bg-gray-400')} aria-hidden="true" />
          <span>
            <b className="text-foreground">{nextStop.waiting} người đang chờ</b> ·{' '}
            {nextStop.fromCamera ? 'Camera AI, cập nhật trực tiếp' : 'trạm chưa có camera, số liệu mô phỏng'}
          </span>
        </p>
      </div>

      <div className="rounded-2xl border bg-white">
        <h3 className="border-b px-4 py-2.5 text-sm font-bold">Các trạm tiếp theo</h3>
        <ul className="divide-y">
          {upcoming.map((stop) => (
            <li key={stop.order} className="flex items-center gap-3 px-4 py-2.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-driver/10 text-xs font-bold text-driver">
                {stop.order + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{stop.name}</p>
                <p className="text-xs text-muted-foreground">
                  {stop.meters === null ? 'Chờ GPS' : `${formatDistance(stop.meters)} · ${stop.etaMin} phút`}
                </p>
              </div>
              {stop.assisted && (
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-900">
                  <Eye className="size-4" aria-hidden="true" />
                  <span className="sr-only">Có hành khách khiếm thị cần hỗ trợ</span>
                </span>
              )}
              <span
                className={cn('flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-bold tabular-nums', crowdTone(stop.waiting))}
                aria-label={`${stop.waiting} người đang chờ`}
              >
                <UsersRound className="size-4" aria-hidden="true" />
                {stop.waiting}
              </span>
            </li>
          ))}
          {upcoming.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">Đây là trạm cuối.</li>}
        </ul>
      </div>
    </section>
  )
}
