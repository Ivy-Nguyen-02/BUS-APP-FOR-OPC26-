'use client'

import { useEffect, useRef, useState } from 'react'
import { BellRing, BusFront, Check, MapPin, X } from 'lucide-react'
import { arrivalAnnouncement, etaLabel, lineArrivals } from '@/lib/live-arrivals'
import { useBoarding } from '@/lib/use-boarding'
import type { LoadedStation } from '@/lib/use-stations'
import { speak } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { RouteBadge } from './route-badge'

export type Tracking = { stationId: string; lineKey: string }

type Props = {
  loaded: LoadedStation
  lineKey: string
  now: number
  onStop: () => void
  onViewRoute: (route: string) => void
}

type Choice = { tripKey: string; value: 'board' | 'skip' }

export function TrackingPanel({ loaded, lineKey, now, onStop, onViewRoute }: Props) {
  const { station } = loaded
  const line = loaded.lines.find((p) => p.key === lineKey)
  const arrival = line ? lineArrivals(line, station.id, now)[0] : undefined
  const boarding = useBoarding(station.id)
  const [saved, setSaved] = useState<Choice | null>(null)
  const alerted = useRef(new Set<string>())

  const alertKey = arrival && arrival.status !== 'scheduled' ? `${arrival.tripKey}:${arrival.status}` : ''
  useEffect(() => {
    if (!arrival || !alertKey || alerted.current.has(alertKey)) return
    alerted.current.add(alertKey)
    navigator.vibrate?.(arrival.status === 'at-stop' ? [300, 120, 300] : 200)
    const message = arrivalAnnouncement(arrival, station.name)
    if (message) speak(message, { remember: false })
    // The key captures everything that should trigger a new alert.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertKey])

  if (!arrival) {
    return (
      <section className="rounded-2xl border bg-white p-4 shadow-sm">
        <p className="text-sm text-muted-foreground">
          Hiện chưa có xe {line?.line.route} đón khách tại trạm {station.name}.
        </p>
        <button type="button" onClick={onStop} className="mt-3 h-11 w-full rounded-xl border font-semibold">
          Đóng
        </button>
      </section>
    )
  }

  // A choice belongs to one bus; once that bus leaves, the next one starts unanswered.
  const choice = saved?.tripKey === arrival.tripKey ? saved.value : null
  const live = arrival.status !== 'scheduled'

  function choose(value: 'board' | 'skip') {
    if (!arrival || choice === value) return
    if (value === 'board') boarding.send(arrival.route, arrival.tripKey, 'board')
    else if (choice === 'board') boarding.send(arrival.route, arrival.tripKey, 'unboard')
    setSaved({ tripKey: arrival.tripKey, value })
  }

  return (
    <section
      aria-labelledby="tracking-title"
      className={cn(
        'overflow-hidden rounded-2xl border-2 bg-white shadow-sm',
        arrival.status === 'at-stop' ? 'border-passenger' : live ? 'border-amber-400' : 'border-passenger/30',
      )}
    >
      <div aria-live="assertive">
        {live && (
          <p
            className={cn(
              'flex items-center gap-2 px-4 py-2.5 text-base font-bold',
              arrival.status === 'at-stop' ? 'bg-passenger text-passenger-foreground' : 'animate-pulse bg-amber-400 text-amber-950',
            )}
          >
            <BellRing className="size-5 shrink-0" aria-hidden="true" />
            {arrival.status === 'at-stop' ? 'Xe đã đến trạm – mời bạn lên xe' : 'Xe sắp vào trạm – hãy chuẩn bị'}
          </p>
        )}
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="tracking-title" className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <RouteBadge number={arrival.route} />
              Đang theo dõi xe
            </h2>
            <p className="mt-2 flex items-start gap-1.5 font-semibold">
              <MapPin className="mt-1 size-4 shrink-0 text-passenger" aria-hidden="true" />
              <span>Trạm {station.name}</span>
            </p>
            <p className="mt-1 flex items-start gap-1.5 text-sm text-muted-foreground">
              <BusFront className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                Xe {arrival.plate} · đi {arrival.headsign}
              </span>
            </p>
          </div>
          <p className="shrink-0 text-right text-3xl font-extrabold text-passenger tabular-nums">{etaLabel(arrival)}</p>
        </div>

        <p className="mt-2 text-xs text-muted-foreground">
          {loaded.real
            ? 'Theo hệ thống xe buýt thành phố, có thể trễ 1–2 phút. Vị trí trên bản đồ là ước tính.'
            : 'Vị trí và giờ đến là mô phỏng.'}
        </p>

        <p className="mt-4 text-sm font-semibold">Bạn có lên xe này không?</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => choose('board')}
            aria-pressed={choice === 'board'}
            className={cn(
              'flex h-14 items-center justify-center gap-2 rounded-xl border-2 text-base font-bold transition-transform active:scale-[0.97]',
              choice === 'board'
                ? 'border-passenger bg-passenger text-passenger-foreground'
                : 'border-passenger/40 text-passenger hover:bg-passenger-soft',
            )}
          >
            <Check className="size-5" strokeWidth={3} aria-hidden="true" />
            Lên xe
          </button>
          <button
            type="button"
            onClick={() => choose('skip')}
            aria-pressed={choice === 'skip'}
            className={cn(
              'flex h-14 items-center justify-center gap-2 rounded-xl border-2 text-base font-bold transition-transform active:scale-[0.97]',
              choice === 'skip' ? 'border-foreground bg-foreground text-white' : 'border-border hover:bg-muted',
            )}
          >
            <X className="size-5" strokeWidth={3} aria-hidden="true" />
            Không lên
          </button>
        </div>
        <p role="status" className="mt-2 min-h-5 text-sm text-muted-foreground">
          {choice === 'board' && 'Đã báo tài xế: bạn sẽ lên xe này.'}
          {choice === 'skip' && 'Đã xác nhận: bạn không lên xe này.'}
        </p>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onViewRoute(arrival.route)}
            className="h-11 rounded-xl bg-muted text-sm font-semibold hover:bg-muted/70"
          >
            Xem tuyến {arrival.route}
          </button>
          <button type="button" onClick={onStop} className="h-11 rounded-xl bg-muted text-sm font-semibold hover:bg-muted/70">
            Dừng theo dõi
          </button>
        </div>
      </div>
    </section>
  )
}
