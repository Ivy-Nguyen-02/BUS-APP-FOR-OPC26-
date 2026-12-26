'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BellRing, BusFront, ChevronRight, Loader2, MapPin, Volume2, VolumeX } from 'lucide-react'
import { atStop } from '@/lib/guide-script'
import { etaLabel, isCityTrip, lineArrivals, type Arrival } from '@/lib/live-arrivals'
import { speak, stopSpeaking } from '@/lib/speech'
import type { LoadedStation } from '@/lib/use-stations'
import { cn } from '@/lib/utils'
import type { WalkTo } from '@/lib/use-walk-route'
import { RouteBadge } from './route-badge'
import { WalkPanel } from './walk-panel'

const BUSES_PER_ROUTE = 3

type Props = {
  /** Absent while the stop is loading. */
  loaded: LoadedStation | undefined
  /** It could not be loaded; it is being tried again. */
  failed: boolean
  now: number | null
  walk: WalkTo | null
  onWalk: () => void
  onClose: () => void
  onTrack: (stationId: string, lineKey: string) => void
}

function distanceLabel(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(meters / 10) * 10} m`
}

/** One stop: every route calling there, with the buses on their way under each, and an alert when one is close. */
export function StopPanel({ loaded, failed, now, walk, onWalk, onClose, onTrack }: Props) {
  const [sound, setSound] = useState(true)
  const alerted = useRef(new Set<string>())

  const groups = useMemo(() => {
    if (!loaded || now === null) return []
    const list = loaded.lines.map((p) => ({ line: p.line, key: p.key, arrivals: lineArrivals(p, loaded.station.id, now).slice(0, BUSES_PER_ROUTE) }))
    // Routes with a bus on its way first, soonest on top.
    return list.sort((a, b) => (a.arrivals[0]?.etaSec ?? Infinity) - (b.arrivals[0]?.etaSec ?? Infinity))
  }, [loaded, now])

  const close: Arrival[] = groups.flatMap((g) => g.arrivals.filter((a) => a.status !== 'scheduled'))
  // A bus is announced once, whether it is first seen approaching or already at the stop.
  const alertKey = close.map((a) => a.tripKey).join()
  const name = loaded?.station.name ?? ''
  useEffect(() => {
    const fresh = close.filter((a) => !alerted.current.has(a.tripKey))
    if (fresh.length === 0) return
    for (const a of fresh) alerted.current.add(a.tripKey)
    navigator.vibrate?.([200, 100, 200])
    if (sound) speak(`${fresh.every((a) => isCityTrip(a.tripKey)) ? 'Xe' : 'Theo mô phỏng, xe'} số ${[...new Set(fresh.map((a) => a.route))].join(', số ')} sắp tới ${atStop(name)}.`, { remember: false })
    // The key holds every bus close to the stop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertKey])

  return (
    <section aria-label={name ? `Trạm ${name}` : 'Trạm xe buýt'} className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onClose}
          aria-label="Quay lại"
          className="flex size-11 shrink-0 items-center justify-center rounded-full border bg-white hover:border-passenger hover:text-passenger"
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-bold leading-snug">{name || 'Trạm xe buýt'}</h2>
          {loaded && (
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
              {[loaded.station.street, `${loaded.lines.length} tuyến`].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            if (sound) stopSpeaking()
            setSound(!sound)
          }}
          aria-pressed={sound}
          aria-label="Đọc loa khi xe sắp đến"
          className={cn(
            'flex size-11 shrink-0 items-center justify-center rounded-full border',
            sound ? 'border-passenger bg-passenger-soft text-passenger' : 'bg-white text-muted-foreground',
          )}
        >
          {sound ? <Volume2 className="size-5" aria-hidden="true" /> : <VolumeX className="size-5" aria-hidden="true" />}
        </button>
      </div>

      {loaded && <WalkPanel walk={walk} stopName={name} onToggle={onWalk} />}

      <div role="status">
        {close.length > 0 && (
          <p className="flex items-center gap-2 rounded-2xl bg-amber-400 px-4 py-3 font-bold text-amber-950">
            <BellRing className="size-5 shrink-0" aria-hidden="true" />
            Xe {[...new Set(close.map((a) => a.route))].join(', ')} sắp đến trạm
          </p>
        )}
      </div>

      {!loaded ? (
        <p className="flex items-center justify-center gap-2 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {failed ? 'Chưa tải được trạm này. Đang thử lại…' : 'Đang tải các tuyến…'}
        </p>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Chưa có tuyến nào đón khách tại trạm này.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {groups.map((g) => (
            <li key={g.key} className="rounded-2xl border bg-white p-4 shadow-sm">
              <button
                type="button"
                onClick={() => onTrack(loaded.station.id, g.key)}
                aria-label={`Theo dõi tuyến ${g.line.route} đi ${g.line.headsign}`}
                className="flex min-h-11 w-full items-center gap-3 text-left hover:text-passenger"
              >
                <RouteBadge number={g.line.route} />
                <span className="min-w-0 flex-1 truncate font-semibold">Đi {g.line.headsign}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
              {g.arrivals.length === 0 ? (
                <p className="mt-2 rounded-xl bg-muted/60 px-3 py-2.5 text-sm text-muted-foreground">Chưa có xe nào đang đến.</p>
              ) : (
                <ul className="mt-2 divide-y rounded-xl bg-muted/60">
                  {g.arrivals.map((a) => (
                    <li key={a.tripKey} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <span className="flex min-w-0 items-center gap-2 text-sm">
                        <BusFront className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="font-medium">{a.plate}</span>
                        {a.meters !== null && <span className="text-muted-foreground">còn {distanceLabel(a.meters)}</span>}
                      </span>
                      <span className={cn('shrink-0 text-lg font-bold tabular-nums', a.status === 'scheduled' ? 'text-passenger' : 'text-amber-600')}>
                        {etaLabel(a)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

      {loaded && (
        <p className="text-xs text-muted-foreground">
          {loaded.real
            ? 'Giờ đến theo hệ thống xe buýt thành phố, có thể trễ 1–2 phút.'
            : 'Chưa có dữ liệu xe thật tại trạm này: xe và giờ đến là mô phỏng.'}{' '}
          Báo khi xe còn 1 phút hoặc 500 m.
        </p>
      )}
    </section>
  )
}
