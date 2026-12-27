'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { BellRing, BusFront, Check, MapPin, QrCode, X } from 'lucide-react'
import { arrivalAnnouncement, etaLabel, hasArrived, lineArrivals } from '@/lib/live-arrivals'
import { useBoarding } from '@/lib/use-boarding'
import { useBoardingPass } from '@/lib/use-boarding-pass'
import type { LoadedStation } from '@/lib/use-stations'
import { speak } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { BoardingPassDialog } from '../boarding-pass-dialog'
import type { WalkTo } from '@/lib/use-walk-route'
import { RouteBadge } from './route-badge'
import { WalkPanel } from './walk-panel'

export type Tracking = { stationId: string; lineKey: string }

type Props = {
  loaded: LoadedStation
  lineKey: string
  now: number
  walk: WalkTo | null
  onWalk: () => void
  onStop: () => void
  onViewRoute: (route: string) => void
}

type Boarding = 'idle' | 'sending' | 'boarding' | 'cancelling' | 'failed' | 'cancel-failed'

/** Buses this rider said they board. Kept while the panel is closed, so that opening it again does not count them twice. */
const boarded = new Set<string>()

export function TrackingPanel({ loaded, lineKey, now, walk, onWalk, onStop, onViewRoute }: Props) {
  const { station } = loaded
  const line = loaded.lines.find((p) => p.key === lineKey)
  const arrival = line ? lineArrivals(line, station.id, now)[0] : undefined
  const boarding = useBoarding(station.id)
  const [saved, setSaved] = useState<{ tripKey: string; state: Boarding } | null>(null)
  const boardButton = useRef<HTMLButtonElement>(null)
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

  // The answer belongs to one bus; once that bus leaves, the next one starts afresh.
  const route = arrival?.route ?? ''
  const tripKey = arrival?.tripKey ?? ''
  const key = `${station.id}:${tripKey}`
  const state: Boarding = saved?.tripKey === tripKey ? saved.state : boarded.has(key) ? 'boarding' : 'idle'
  const going = state === 'boarding' || state === 'cancelling' || state === 'cancel-failed'
  const qr = useBoardingPass(arrival && going ? { tripKey: key, route, etaSec: arrival.etaSec, here: hasArrived(arrival), simulated: !loaded.real } : null)
  const qrDialog = qr.pass && qr.open !== null && <BoardingPassDialog pass={qr.pass} route={qr.open} onClose={qr.close} />

  if (!arrival) {
    return (
      <section className="rounded-2xl border bg-white p-4 shadow-sm">
        {qrDialog}
        <p className="text-sm text-muted-foreground">
          Hiện chưa có xe {line?.line.route} đón khách tại trạm {station.name}.
        </p>
        <button type="button" onClick={onStop} className="mt-3 h-11 w-full rounded-xl border font-semibold">
          Đóng
        </button>
      </section>
    )
  }

  const live = arrival.status !== 'scheduled'

  async function board() {
    if (state !== 'idle' && state !== 'failed') return
    setSaved({ tripKey, state: 'sending' })
    const ok = await boarding.send(route, tripKey, 'board')
    if (ok) boarded.add(key)
    setSaved({ tripKey, state: ok ? 'boarding' : 'failed' })
  }

  async function cancel() {
    if (state === 'cancelling') return
    setSaved({ tripKey, state: 'cancelling' })
    const ok = await boarding.send(route, tripKey, 'unboard')
    if (ok) boarded.delete(key)
    setSaved({ tripKey, state: ok ? 'idle' : 'cancel-failed' })
    // The cancel button is about to go away.
    if (ok) boardButton.current?.focus()
  }

  return (
    <section
      aria-labelledby="tracking-title"
      className={cn(
        'overflow-hidden rounded-2xl border-2 bg-white shadow-sm',
        arrival.status === 'at-stop' ? 'border-passenger' : live ? 'border-amber-400' : 'border-passenger/30',
      )}
    >
      {qrDialog}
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

        <div className="mt-4 flex gap-2">
          <button
            ref={boardButton}
            type="button"
            onClick={board}
            // Not `disabled`: that would drop the focus of a keyboard or screen reader.
            aria-disabled={going || state === 'sending'}
            className={cn(
              'flex h-14 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-passenger text-base font-bold transition-transform active:scale-[0.97]',
              going ? 'bg-passenger-soft text-passenger' : 'bg-passenger text-passenger-foreground hover:bg-passenger/90',
            )}
          >
            {going ? <Check className="size-5" strokeWidth={3} aria-hidden="true" /> : <BusFront className="size-5" aria-hidden="true" />}
            {going ? 'Đã báo tài xế' : state === 'sending' ? 'Đang báo…' : 'Lên xe'}
          </button>
          {going && (
            <button
              type="button"
              onClick={cancel}
              aria-label={`Huỷ lên xe ${route}`}
              aria-disabled={state === 'cancelling'}
              className="flex h-14 items-center justify-center gap-2 rounded-xl border-2 border-border px-5 text-base font-bold transition-transform hover:bg-muted active:scale-[0.97]"
            >
              <X className="size-5" strokeWidth={3} aria-hidden="true" />
              Huỷ
            </button>
          )}
        </div>
        <p role="status" className="mt-2 min-h-5 text-sm text-muted-foreground">
          {going && state !== 'cancel-failed' && 'Tài xế biết bạn sẽ lên xe này.'}
          {state === 'failed' && 'Chưa báo được cho tài xế. Bạn nhấn lại nhé.'}
          {state === 'cancel-failed' && 'Chưa huỷ được. Bạn nhấn lại nhé.'}
        </p>

        {going && qr.pass && (
          <button
            type="button"
            onClick={() => qr.show(route)}
            className="mt-1 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-passenger-soft text-sm font-bold text-passenger hover:bg-passenger-soft/70"
          >
            <QrCode className="size-5" aria-hidden="true" />
            {hasArrived(arrival) ? 'Mở mã QR' : 'Mã QR sẽ tự mở khi xe đến'}
          </button>
        )}
        {going && (qr.status === 'signed-out' || qr.status === 'no-cccd') && (
          <Link
            href={qr.status === 'signed-out' ? `/dang-nhap?next=${encodeURIComponent(`/hanh-khach?tram=${station.id}&xe=${lineKey}`)}` : '/hanh-khach/tai-khoan'}
            className="mt-1 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-passenger-soft px-3 text-center text-sm font-bold text-passenger hover:bg-passenger-soft/70"
          >
            <QrCode className="size-5 shrink-0" aria-hidden="true" />
            {qr.status === 'signed-out' ? 'Đăng nhập để có mã QR của bạn' : 'Liên kết CCCD để có mã QR của bạn'}
          </Link>
        )}

        <div className="mt-2">
          <WalkPanel walk={walk} stopName={station.name} onToggle={onWalk} />
        </div>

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
