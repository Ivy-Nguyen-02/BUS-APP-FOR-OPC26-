'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, BellRing, BusFront, Check, MapPin, Mic, MicOff, Satellite, UsersRound, Volume2, VolumeX, X } from 'lucide-react'
import { BusMap, type MapSegment, type MapStop } from '@/components/map'
import { BackLink } from '@/components/back-link'
import { directionColor } from '@/lib/bus-data'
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
import { minutesLabel } from '@/lib/plan-format'
import { useBoarding } from '@/lib/use-boarding'
import { useCityLines } from '@/lib/use-city-feeds'
import { canListen, prepareMicrophone, speak, stopSpeaking, useVoiceControl, useVoiceReady, type VoiceControlState } from '@/lib/speech'
import { interpretStationCommand } from '@/lib/station-voice'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'

const MAX_ROWS = 3
/** After a tap the button rests this long, so that a double tap counts one rider. */
const REST_MS = 1000
/** Longer for a sentence, which people repeat while they wait for the answer. */
const VOICE_REST_MS = 3000
/** How long a number alone answers "Bạn lên xe số mấy?". */
const ANSWER_MS = 15_000

type Sent = 'sending' | 'sent' | 'failed' | 'cancel-failed'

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
  const { lines, real, waiting } = useCityLines(station.id, prepared)
  const [sound, setSound] = useState(false)
  // The microphone is on from the start; the button turns it off.
  const [voice, setVoice] = useState(true)
  const announced = useRef(new Set<string>())
  /** What became of the last press for each bus. */
  const [sent, setSent] = useState<Record<string, Sent>>({})
  const resting = useRef(new Set<string>())
  /** Riders counted on this board for each bus: only these can be cancelled here, not those from a phone. */
  const [counted, setCounted] = useState<Record<string, number>>({})
  const lastBoarded = useRef<string | null>(null)
  const askedAt = useRef(0)
  useEffect(() => {
    if (!canListen()) setVoice(false)
  }, [])
  useVoiceReady()

  // With few routes at the stop, show more than one upcoming bus of each.
  const perLine = Math.max(1, Math.ceil(MAX_ROWS / Math.max(1, lines.length)))
  const arrivals = now === null || waiting ? [] : stationArrivals(lines, station.id, now, perLine).slice(0, MAX_ROWS)
  const buses = now === null || waiting ? [] : lines.flatMap((p) => liveBuses(p, now))
  const alert = arrivals.find((a) => a.status !== 'scheduled')
  const alertKey = alert ? `${alert.tripKey}:${alert.status}` : ''

  useEffect(() => {
    if (!alert || announced.current.has(alertKey)) return
    announced.current.add(alertKey)
    const message = arrivalAnnouncement(alert, station.name)
    const how = voice && alert.status === 'approaching' ? ` Muốn lên, bạn nói: lên xe ${alert.route}.` : ''
    if (sound && message) speak(message + how, { remember: false })
    // The key captures everything that should trigger a new announcement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertKey, sound])

  const mapStops: MapStop[] = useMemo(
    () => [{ id: station.id, name: `${station.name} · bạn đang ở đây`, position: station.position, tone: 'driver', highlight: true }],
    [station],
  )
  const nextLine = arrivals[0]?.lineKey
  const routeLines: MapSegment[] = useMemo(
    // The line of the next bus is wider, on top of the others.
    () =>
      [...lines]
        .sort((a, b) => Number(a.key === nextLine) - Number(b.key === nextLine))
        .map((p) => ({ positions: p.points, color: directionColor(p.line.direction), weight: p.key === nextLine ? 7 : 4 })),
    [lines, nextLine],
  )

  function setSpeaker(on: boolean) {
    setSound(on)
    if (on) speak('Loa bật rồi. Xe sắp tới là mình báo.', { remember: false })
    else stopSpeaking()
  }

  /** One more rider for this bus. Null when the same press or sentence was just counted. */
  async function board(a: Arrival, rest = REST_MS): Promise<boolean | null> {
    if (resting.current.has(a.tripKey)) return null
    resting.current.add(a.tripKey)
    setSent((all) => ({ ...all, [a.tripKey]: 'sending' }))
    const ok = await boarding.send(a.route, a.tripKey, 'board')
    setSent((all) => ({ ...all, [a.tripKey]: ok ? 'sent' : 'failed' }))
    if (!ok) resting.current.delete(a.tripKey)
    else {
      lastBoarded.current = a.tripKey
      setCounted((all) => ({ ...all, [a.tripKey]: (all[a.tripKey] ?? 0) + 1 }))
      setTimeout(() => {
        resting.current.delete(a.tripKey)
        setSent(({ [a.tripKey]: _, ...others }) => others)
      }, rest)
    }
    return ok
  }

  /** One rider counted here changed their mind. Null when nobody is counted, or a press is still being handled. */
  async function cancel(a: Arrival): Promise<boolean | null> {
    if (!counted[a.tripKey] || resting.current.has(a.tripKey)) return null
    resting.current.add(a.tripKey)
    const ok = await boarding.send(a.route, a.tripKey, 'unboard')
    if (ok) setCounted((all) => ({ ...all, [a.tripKey]: Math.max(0, (all[a.tripKey] ?? 0) - 1) }))
    setSent(({ [a.tripKey]: _, ...others }) => (ok ? others : { ...others, [a.tripKey]: 'cancel-failed' }))
    resting.current.delete(a.tripKey)
    return ok
  }

  const answer = (text: string) => speak(text, { remember: false })

  const when = (a: Arrival) => (a.status === 'at-stop' ? 'đang ở trạm' : `còn khoảng ${minutesLabel(a.minutes)}`)

  async function obey(text: string) {
    if (now === null || waiting) return
    // Every route of the stop can be asked for, also those that do not fit on the board.
    const all = stationArrivals(lines, station.id, now)
    const command = interpretStationCommand(text, lines.map((p) => p.line.route), Date.now() - askedAt.current < ANSWER_MS)
    if (!command) return
    askedAt.current = 0
    const source = real ? 'Có ' : 'Theo mô phỏng, có '
    switch (command.kind) {
      case 'which':
        askedAt.current = Date.now()
        return answer('Bạn lên xe số mấy?')
      case 'not-here':
        return answer(`Xe số ${command.said} không ghé trạm này.`)
      case 'sound':
        return setSpeaker(command.on)
      case 'cancel': {
        const a = all.find((x) => (command.route ? x.route === command.route && counted[x.tripKey] : x.tripKey === lastBoarded.current && counted[x.tripKey]))
        if (!a) return command.route ? answer(`Chưa có ai báo lên xe số ${command.route} ở đây.`) : undefined
        const ok = await cancel(a)
        if (ok === null) return
        return answer(ok ? `Mình huỷ rồi, xe số ${a.route} không chờ bạn nữa.` : 'Mình chưa huỷ được, bạn nói lại nhé.')
      }
      case 'next':
        if (all.length === 0) return answer('Hiện chưa có xe nào sắp tới.')
        return answer(source + all.slice(0, 2).map((a) => `xe số ${a.route} đi ${a.headsign} ${when(a)}`).join(', rồi tới ') + '.')
      case 'eta':
      case 'board': {
        const a = all.find((x) => x.route === command.route)
        if (!a) return answer(`Hiện chưa có xe số ${command.route} nào đang tới.`)
        if (command.kind === 'eta') return answer(`${source}xe số ${a.route} đi ${a.headsign} ${when(a)}.`)
        const ok = await board(a, VOICE_REST_MS)
        if (ok === null) return
        return answer(ok ? `Mình báo tài xế xe số ${a.route} đi ${a.headsign} đón bạn rồi.` : 'Mình chưa báo được cho tài xế, bạn nói lại nhé.')
      }
    }
  }
  const hearing = useVoiceControl(voice, (text) => void obey(text))

  async function toggleVoice() {
    setVoice(!voice)
    askedAt.current = 0
    if (voice) stopSpeaking()
    else if (await prepareMicrophone()) speak('Muốn lên xe nào, bạn nói: lên xe, rồi nói số xe.', { remember: false })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-slate-950 text-white lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-[min(100%,22rem)] flex-1 items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-slate-950 sm:size-14">
            <MapPin className="size-7" aria-hidden="true" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">Trạm xe buýt</p>
            <h1 className="line-clamp-2 pb-1 text-2xl font-extrabold sm:text-4xl">{station.name}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => void toggleVoice()}
            aria-pressed={voice}
            className={cn(
              'flex h-12 items-center gap-2 rounded-full border px-4 text-sm font-bold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300/50',
              voice ? 'border-amber-400 bg-amber-400 text-slate-950' : 'border-white/30 text-white hover:bg-white/10',
            )}
          >
            {voice ? <Mic className="size-5" aria-hidden="true" /> : <MicOff className="size-5" aria-hidden="true" />}
            {voice ? 'Giọng nói đang bật' : 'Bật giọng nói'}
          </button>
          <button
            type="button"
            onClick={() => setSpeaker(!sound)}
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
          <BackLink
            fallback="/hanh-khach"
            aria-label="Thoát bảng điện tử"
            className="flex size-12 items-center justify-center rounded-full border border-white/30 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"
          >
            <ArrowLeftRight className="size-5" aria-hidden="true" />
          </BackLink>
        </div>
      </header>

      {/* Always there, so that the cards do not move when a bus comes in. */}
      <div aria-live="assertive" className={cn('min-h-13 sm:min-h-15', !alert && 'flex items-center justify-center border-b border-white/10 px-4 text-center text-lg font-bold text-slate-300 sm:text-2xl')}>
        {!alert && arrivals[0] && <span aria-hidden="true">{`Xe kế tiếp: ${arrivals[0].route} · ${etaLabel(arrivals[0])}`}</span>}
        {alert && (
          <p
            className={cn(
              'flex min-h-[inherit] items-center justify-center gap-3 px-4 py-3 text-center text-xl font-extrabold uppercase tracking-wide sm:text-3xl',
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
          {voice && <VoicePanel state={hearing} example={(alert ?? arrivals[0])?.route} />}
          {now === null || waiting ? (
            <>
              <p className="sr-only">Đang kết nối dữ liệu xe…</p>
              {/* As tall as the cards to come, so that nothing moves under a finger when they arrive. */}
              <ul aria-hidden="true" className="flex flex-col gap-3">
                {['h-[14.25rem] sm:h-[15.25rem]', 'h-[8.75rem] sm:h-28', 'h-[8.75rem] sm:h-28'].map((height, i) => (
                  <li key={i} className={cn('animate-pulse rounded-3xl border border-white/10 bg-slate-900', height)} />
                ))}
              </ul>
            </>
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
                  sent={sent[a.tripKey]}
                  counted={counted[a.tripKey] ?? 0}
                  onBoard={() => void board(a)}
                  onCancel={() => void cancel(a)}
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Bản đồ vị trí xe buýt" className="relative h-[45dvh] overflow-hidden rounded-3xl border border-white/10 lg:h-auto lg:flex-1">
          <BusMap zoomPosition="bottomright" center={station.position} zoom={15} segments={routeLines} stops={mapStops} buses={buses} />
          <p className="pointer-events-none absolute left-3 top-3 z-[400] flex items-center gap-2 rounded-full bg-slate-950/90 px-3 py-1.5 text-sm font-semibold">
            <Satellite className="size-4 text-emerald-400" aria-hidden="true" />
            {waiting ? 'Đang kết nối dữ liệu xe…' : real ? 'Xe thật · vị trí ước tính' : 'Vị trí xe · mô phỏng theo lộ trình thật'}
          </p>
        </section>
      </main>

      <footer className="border-t border-white/10 px-4 py-2.5 text-center text-sm text-slate-300 sm:px-6">
        Nhấn <span className="font-bold text-emerald-400">Lên xe</span> {voice && 'hoặc nói “Lên xe” kèm số xe '}để báo tài xế đón bạn ·{' '}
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
  sent?: Sent
  /** Riders counted on this board. */
  counted: number
  onBoard: () => void
  onCancel: () => void
}

const HEARING: Record<VoiceControlState, string> = {
  off: 'Đang bật micro…',
  listening: 'Đang nghe',
  speaking: 'Đang trả lời',
  unsupported: 'Trình duyệt này không nhận được giọng nói. Hãy dùng Chrome, hoặc nhấn nút Lên xe.',
  denied: 'Chưa được phép dùng micro. Hãy cho phép micro trong trình duyệt rồi bật lại.',
  offline: 'Mất mạng nên chưa nghe được. Bạn nhấn nút Lên xe nhé.',
}

/** Shows that the board is listening, and what to say. Its answers are only spoken. */
function VoicePanel({ state, example }: { state: VoiceControlState; example?: string }) {
  const working = state === 'listening' || state === 'speaking' || state === 'off'
  return (
    <div className={cn('flex items-center gap-4 rounded-3xl border bg-slate-900 p-4', working ? 'border-emerald-400' : 'border-red-400')}>
      <span className={cn('flex size-14 shrink-0 items-center justify-center rounded-2xl text-slate-950', working ? 'bg-emerald-500' : 'bg-red-400', state === 'listening' && 'animate-pulse')}>
        {working ? <Mic className="size-7" aria-hidden="true" /> : <MicOff className="size-7" aria-hidden="true" />}
      </span>
      <div className="min-w-0 leading-tight">
        <p className={working ? 'text-sm font-semibold text-emerald-300' : 'text-lg font-bold text-red-200'}>{HEARING[state]}</p>
        {working && <p className="mt-1 text-xl font-extrabold sm:text-2xl">Nói “Lên xe {example ?? 'số mấy'}”</p>}
        {working && <p className="mt-1 text-sm text-slate-300">Hoặc hỏi “Bao lâu nữa có xe?”</p>}
      </div>
    </div>
  )
}

function ArrivalCard({ arrival, lead, entry, sent, counted, onBoard, onCancel }: CardProps) {
  const live = arrival.status !== 'scheduled'
  const boardButton = useRef<HTMLButtonElement>(null)
  return (
    <li
      className={cn(
        'rounded-3xl border bg-slate-900',
        // The buses after the first take one row each, so that all of them fit on the board.
        lead ? 'p-4 sm:p-5' : 'p-3 sm:flex sm:flex-wrap sm:items-center sm:gap-x-4 sm:p-4',
        arrival.status === 'at-stop' ? 'border-emerald-400' : live ? 'border-amber-400' : 'border-white/10',
      )}
    >
      <div className={cn('flex items-center gap-3 max-[389px]:flex-wrap sm:gap-4', !lead && 'min-w-0 sm:flex-1')}>
        <span
          className={cn(
            'flex shrink-0 items-center justify-center rounded-2xl bg-amber-400 font-extrabold text-slate-950 tabular-nums',
            lead ? 'h-16 min-w-20 px-3 text-4xl sm:h-20 sm:min-w-24 sm:text-5xl lg:h-16 lg:min-w-20 lg:text-4xl xl:h-20 xl:min-w-24 xl:text-5xl' : 'h-12 min-w-16 px-2 text-2xl',
          )}
        >
          {arrival.route}
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className={cn('line-clamp-2 font-bold', lead ? 'text-xl sm:text-2xl' : 'text-lg')}>Đi {arrival.headsign}</p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-300">
            <BusFront className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">Xe {arrival.plate}</span>
          </p>
        </div>
        <p
          className={cn(
            'shrink-0 text-right font-extrabold tabular-nums max-[389px]:w-full max-[389px]:text-left',
            lead ? 'text-2xl sm:text-5xl lg:text-3xl xl:text-5xl' : 'text-2xl lg:text-xl xl:text-2xl',
            arrival.status === 'at-stop' ? 'text-emerald-400' : live ? 'text-amber-300' : 'text-white',
          )}
        >
          {etaLabel(arrival)}
        </p>
      </div>

      <div className={cn('mt-3 flex gap-2', !lead && 'sm:mt-0')}>
        <button
          ref={boardButton}
          type="button"
          onClick={onBoard}
          // Not `disabled`: that would drop the focus of a keyboard or screen reader.
          aria-disabled={sent === 'sending' || sent === 'sent'}
          aria-label={sent === 'sent' ? `Đã báo tài xế xe ${arrival.route}` : `Lên xe ${arrival.route}`}
          className={cn(
            'flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-2xl font-extrabold transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300/60',
            lead ? 'h-16 text-lg sm:text-2xl' : 'h-12 text-lg sm:px-5',
            sent === 'sent' ? 'border-2 border-emerald-400 text-emerald-300' : 'bg-emerald-500 text-slate-950',
          )}
        >
          {sent === 'sent' ? <Check className={lead ? 'size-7' : 'size-5'} strokeWidth={3} aria-hidden="true" /> : <BusFront className={lead ? 'size-7' : 'size-5'} strokeWidth={2.4} aria-hidden="true" />}
          {sent === 'sent' ? (lead ? 'Đã báo tài xế' : 'Đã báo') : sent === 'sending' ? 'Đang báo…' : 'Lên xe'}
        </button>
        {counted > 0 && (
          <button
            type="button"
            onClick={() => {
              // With the last rider gone this button goes too.
              if (counted === 1) boardButton.current?.focus()
              onCancel()
            }}
            aria-label={`Huỷ một khách lên xe ${arrival.route}`}
            className={cn(
              'flex items-center justify-center gap-2 rounded-2xl border-2 border-white/30 font-extrabold text-white transition-transform hover:bg-white/10 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40',
              lead ? 'h-16 px-4 text-lg sm:px-6 sm:text-2xl' : 'h-12 px-4 text-lg',
            )}
          >
            <X className={lead ? 'size-7' : 'size-5'} strokeWidth={3} aria-hidden="true" />
            Huỷ
          </button>
        )}
      </div>

      <p role="status" className={cn('mt-2 flex w-full items-center gap-2 font-semibold empty:hidden', lead ? 'text-base' : 'text-sm')}>
        {sent === 'failed' ? (
          <span className="text-red-200">Chưa báo được cho tài xế. Bạn nhấn lại nhé.</span>
        ) : sent === 'cancel-failed' ? (
          <span className="text-red-200">Chưa huỷ được. Bạn nhấn lại nhé.</span>
        ) : entry.riders > 0 ? (
          <>
            <UsersRound className="size-5 shrink-0 text-emerald-400" aria-hidden="true" />
            <span className="text-emerald-300">
              <span className={cn('font-extrabold tabular-nums', lead ? 'text-2xl' : 'text-lg')}>{entry.riders}</span> khách sẽ lên xe {arrival.route}
            </span>
          </>
        ) : lead ? (
          <span className="text-slate-300">Mỗi khách nhấn một lần để tài xế biết mà đón.</span>
        ) : null}
      </p>
    </li>
  )
}
