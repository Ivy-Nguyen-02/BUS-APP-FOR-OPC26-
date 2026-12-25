'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, BellRing, BusFront, Check, MapPin, Satellite, UsersRound, Volume2, VolumeX, X } from 'lucide-react'
import { BusMap, type MapSegment, type MapStop } from '@/components/map'
import { MAP_COLORS } from '@/lib/bus-data'
import {
  TIME_SCALE,
  arrivalAnnouncement,
  etaLabel,
  liveBuses,
  prepareLine,
  stationArrivals,
  type Arrival,
  type StationData,
} from '@/lib/live-arrivals'
import type { BoardingEntry } from '@/lib/live-types'
import { useBoarding } from '@/lib/use-boarding'
import { useCityLines } from '@/lib/use-city-feeds'
import { speak, stopSpeaking } from '@/lib/speech'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'

const MAX_ROWS = 3

function Clock({ now }: { now: number | null }) {
  const text = now
    ? new Date(now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
    : '--:--'
  return <span className="font-mono text-3xl font-bold tabular-nums sm:text-4xl">{text}</span>
}

export function StationBoard({ station }: { station: StationData }) {
  const now = useNow(250)
  const boarding = useBoarding(station.id)
  const prepared = useMemo(() => station.lines.map(prepareLine), [station])
  const { lines, real } = useCityLines(station.id, prepared)
  const [sound, setSound] = useState(false)
  const announced = useRef(new Set<string>())

  // With few routes at the stop, show more than one upcoming bus of each.
  const perLine = Math.max(1, Math.ceil(MAX_ROWS / Math.max(1, lines.length)))
  const arrivals = now === null ? [] : stationArrivals(lines, station.id, now, perLine).slice(0, MAX_ROWS)
  const buses = now === null ? [] : lines.flatMap((p) => liveBuses(p, now))
  const alert = arrivals.find((a) => a.status !== 'scheduled')
  const alertKey = alert ? `${alert.tripKey}:${alert.status}` : ''

  useEffect(() => {
    if (!alert || announced.current.has(alertKey)) return
    announced.current.add(alertKey)
    const message = arrivalAnnouncement(alert, station.name)
    if (sound && message) speak(message, { remember: false })
    // The key captures everything that should trigger a new announcement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertKey, sound])

  const mapStops: MapStop[] = useMemo(
    () => [{ id: station.id, name: `${station.name} · bạn đang ở đây`, position: station.position, tone: 'driver', highlight: true }],
    [station],
  )
  const routeLines: MapSegment[] = useMemo(
    () => lines.map((p) => ({ positions: p.points, color: p.line.color ?? MAP_COLORS.passenger, weight: 5, opacity: 0.8 })),
    [lines],
  )

  function toggleSound() {
    if (sound) {
      stopSpeaking()
      setSound(false)
    } else {
      setSound(true)
      speak(`Đã bật loa thông báo tại trạm ${station.name}.`, { remember: false })
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-950 text-white lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-slate-950 sm:size-14">
            <MapPin className="size-7" aria-hidden="true" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Trạm xe buýt</p>
            <h1 className="truncate text-2xl font-extrabold sm:text-4xl">{station.name}</h1>
          </div>
        </div>
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={sound}
            className={cn(
              'flex h-12 items-center gap-2 rounded-full border px-4 text-sm font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/50',
              sound ? 'border-amber-400 bg-amber-400 text-slate-950' : 'border-white/30 text-white hover:bg-white/10',
            )}
          >
            {sound ? <Volume2 className="size-5" aria-hidden="true" /> : <VolumeX className="size-5" aria-hidden="true" />}
            {sound ? 'Loa đang bật' : 'Bật loa thông báo'}
          </button>
          <Clock now={now} />
          <Link
            href="/trang-chu"
            aria-label="Thoát bảng điện tử – về trang chủ"
            className="flex size-12 items-center justify-center rounded-full border border-white/30 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
          >
            <ArrowLeftRight className="size-5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div aria-live="assertive">
        {alert && (
          <p
            className={cn(
              'flex items-center justify-center gap-3 px-4 py-3 text-center text-xl font-extrabold uppercase tracking-wide sm:text-3xl',
              alert.status === 'at-stop' ? 'bg-emerald-500 text-slate-950' : 'animate-pulse bg-amber-400 text-slate-950',
            )}
          >
            <BellRing className="size-7 shrink-0 sm:size-9" aria-hidden="true" />
            {alert.status === 'at-stop'
              ? `Xe ${alert.route} đã đến trạm – mời lên xe`
              : `Xe ${alert.route} sắp vào trạm`}
          </p>
        )}
      </div>

      <main className="flex flex-1 flex-col gap-4 p-4 sm:p-6 lg:min-h-0 lg:flex-row">
        <section aria-labelledby="arrivals-title" className="flex flex-col gap-3 lg:w-[46%] lg:overflow-y-auto">
          <h2 id="arrivals-title" className="text-sm font-bold uppercase tracking-widest text-slate-300">
            Xe sắp đến
          </h2>
          {now === null ? (
            <p className="rounded-3xl border border-white/10 p-6 text-lg text-slate-300">Đang kết nối dữ liệu xe…</p>
          ) : arrivals.length === 0 ? (
            <p className="rounded-3xl border border-white/10 p-6 text-lg text-slate-300">Chưa có tuyến nào đón khách tại trạm này.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {arrivals.map((a, i) => (
                <ArrivalCard
                  key={a.tripKey}
                  arrival={a}
                  lead={i === 0}
                  entry={boarding.get(a.tripKey)}
                  onBoard={() => boarding.send(a.route, a.tripKey, 'board')}
                  onSkip={() => boarding.send(a.route, a.tripKey, 'none')}
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Bản đồ vị trí xe buýt" className="relative h-[45dvh] overflow-hidden rounded-3xl border border-white/10 lg:h-auto lg:flex-1">
          <BusMap center={station.position} zoom={15} segments={routeLines} stops={mapStops} buses={buses} />
          <p className="pointer-events-none absolute left-3 top-3 z-[400] flex items-center gap-2 rounded-full bg-slate-950/90 px-3 py-1.5 text-sm font-semibold">
            <Satellite className="size-4 text-emerald-400" aria-hidden="true" />
            {real ? 'Xe thật · vị trí ước tính' : 'Vị trí xe · mô phỏng theo lộ trình thật'}
          </p>
        </section>
      </main>

      <footer className="border-t border-white/10 px-4 py-2.5 text-center text-sm text-slate-300 sm:px-6">
        Nhấn <span className="font-bold text-emerald-400">Lên xe</span> để báo có khách đón ·{' '}
        <span className="font-bold text-white">Không lên</span> nếu không ai đi chuyến này ·{' '}
        {real
          ? 'Giờ đến theo hệ thống xe buýt thành phố, có thể trễ 1–2 phút'
          : `Vị trí xe là mô phỏng, thời gian chạy nhanh ×${TIME_SCALE}`}
      </footer>
    </div>
  )
}

type CardProps = {
  arrival: Arrival
  lead: boolean
  entry: BoardingEntry
  onBoard: () => void
  onSkip: () => void
}

function ArrivalCard({ arrival, lead, entry, onBoard, onSkip }: CardProps) {
  const live = arrival.status !== 'scheduled'
  return (
    <li
      className={cn(
        'rounded-3xl border bg-slate-900',
        lead ? 'p-4 sm:p-5' : 'p-3 sm:p-4',
        arrival.status === 'at-stop' ? 'border-emerald-400' : live ? 'border-amber-400' : 'border-white/10',
      )}
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <span
          className={cn(
            'flex shrink-0 items-center justify-center rounded-2xl bg-amber-400 font-extrabold text-slate-950 tabular-nums',
            lead ? 'h-16 min-w-20 px-3 text-4xl sm:h-20 sm:min-w-24 sm:text-5xl' : 'h-12 min-w-16 px-2 text-2xl',
          )}
        >
          {arrival.route}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className={cn('line-clamp-2 font-bold', lead ? 'text-xl sm:text-2xl' : 'text-lg')}>Đi {arrival.headsign}</p>
          <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-slate-300">
            <BusFront className="size-4 shrink-0" aria-hidden="true" />
            Xe {arrival.plate}
          </p>
        </div>
        <p
          className={cn(
            'shrink-0 text-right font-extrabold tabular-nums',
            lead ? 'text-3xl sm:text-5xl' : 'text-2xl',
            arrival.status === 'at-stop' ? 'text-emerald-400' : live ? 'text-amber-300' : 'text-white',
          )}
        >
          {etaLabel(arrival)}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onBoard}
          aria-label={`Lên xe ${arrival.route}`}
          className={cn(
            'flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-500 font-extrabold text-slate-950 transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300/60',
            lead ? 'h-16 text-2xl' : 'h-12 text-lg',
          )}
        >
          <Check className={lead ? 'size-7' : 'size-5'} strokeWidth={3} aria-hidden="true" />
          Lên xe
        </button>
        <button
          type="button"
          onClick={onSkip}
          aria-pressed={entry.noRiders}
          aria-label={`Không lên xe ${arrival.route}`}
          className={cn(
            'flex flex-1 items-center justify-center gap-2 rounded-2xl border-2 font-extrabold transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40',
            lead ? 'h-16 text-2xl' : 'h-12 text-lg',
            entry.noRiders ? 'border-red-400 bg-red-500/25 text-red-100' : 'border-white/40 text-white hover:bg-white/10',
          )}
        >
          <X className={lead ? 'size-7' : 'size-5'} strokeWidth={3} aria-hidden="true" />
          Không lên
        </button>
      </div>

      <p role="status" className={cn('flex items-center gap-2 font-semibold empty:hidden', lead ? 'mt-2 text-base' : 'mt-2 text-sm')}>
        {entry.riders > 0 ? (
          <>
            <UsersRound className="size-5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span className="text-emerald-300">Đã báo tài xế: {entry.riders} khách lên xe {arrival.route}</span>
          </>
        ) : entry.noRiders ? (
          <span className="text-red-200">Đã báo tài xế: không có khách lên chuyến này</span>
        ) : lead ? (
          <span className="text-slate-400">Bạn có lên xe này không? Mỗi khách nhấn một lần.</span>
        ) : null}
      </p>
    </li>
  )
}
