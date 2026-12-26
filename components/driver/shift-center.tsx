'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  BusFront,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FlaskConical,
  History,
  Play,
  Search,
  Square,
  Timer,
  UserRound,
  X,
} from 'lucide-react'
import { BackLink } from '@/components/back-link'
import { PassengerAppLink } from './passenger-app-link'
import type { DriverProfile } from '@/lib/driver-auth'
import { formatDuration, shiftDurationMs, useDriverShifts, type Shift } from '@/lib/driver-shift'
import {
  getRosterSlots,
  ROSTER_ROUTES,
  rosterRoute,
  searchRoutes,
  type RosterRoute,
  type RosterSlot,
} from '@/lib/shift-roster'
import { useBack } from '@/lib/use-back'
import { cn } from '@/lib/utils'

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

const timeFmt = (iso: string | number) =>
  new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false })
const dateFmt = (iso: string) =>
  new Date(iso).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('vi-VN')

type Step = 'idle' | 'route' | 'slot' | 'review'

function RouteBadge({ route, className }: { route: string; className?: string }) {
  return (
    <span
      className={cn(
        'flex h-12 min-w-12 flex-col items-center justify-center rounded-xl bg-driver px-2 text-driver-foreground',
        className,
      )}
    >
      <span className="text-[10px] font-semibold uppercase leading-none opacity-80">Tuyến</span>
      <span className="text-lg font-extrabold leading-tight">{route}</span>
    </span>
  )
}

function InfoRow({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('text-right tabular-nums', strong ? 'text-lg font-extrabold' : 'font-semibold')}>{value}</dd>
    </div>
  )
}

function SimulatedNote() {
  return (
    <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
      <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      Ca chạy, số xe và giờ dự kiến sẽ do trang quản lý cung cấp. Hiện đang dùng dữ liệu giả lập.
    </p>
  )
}

export function ShiftCenter({ driver }: { driver: DriverProfile }) {
  const { current, history, startShift, endShift } = useDriverShifts()
  const now = useNow()
  const [step, setStep] = useState<Step>('idle')
  const [route, setRoute] = useState<RosterRoute | null>(null)
  const [slot, setSlot] = useState<RosterSlot | null>(null)
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(id)
  }, [notice])

  function resetPicker() {
    setStep('idle')
    setRoute(null)
    setSlot(null)
  }

  // The phone's Back button goes one step back instead of leaving the page and losing the choices.
  useBack(step === 'idle' ? null : step, () => setStep(step === 'review' ? 'slot' : step === 'slot' ? 'route' : 'idle'), '/tai-xe/ca-lam-viec')

  function confirmStart() {
    if (!slot) return
    startShift(slot)
    setNotice(`Đã bắt đầu ${slot.label.toLowerCase()} tuyến ${slot.route} lúc ${timeFmt(Date.now())}`)
    resetPicker()
  }

  function confirmFinish() {
    if (!current) return
    setNotice(`Đã kết thúc ca · ${formatDuration(shiftDurationMs(current))}`)
    endShift()
    setConfirmEnd(false)
  }

  const slots = route && now ? getRosterSlots(route.ref, new Date(now)) : []

  const today = now ? new Date(now).toLocaleDateString('vi-VN') : null
  const todayShifts = today ? history.filter((s) => dayKey(s.startedAt) === today) : []
  const currentToday = Boolean(current && today && dayKey(current.startedAt) === today)
  const todayMs =
    todayShifts.reduce((sum, s) => sum + shiftDurationMs(s), 0) + (current && now && currentToday ? shiftDurationMs(current, now) : 0)

  return (
    <div className="flex min-h-dvh flex-col bg-muted/40">
      <header className="flex items-center gap-3 border-b bg-white px-3 py-2.5 sm:px-4">
        <BackLink
          fallback="/tai-xe"
          className="flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold hover:bg-muted"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Quay lại
        </BackLink>
        <h1 className="flex items-center gap-2 text-lg font-extrabold">
          <CalendarClock className="size-5 text-driver" aria-hidden="true" />
          Ca làm việc
        </h1>
        <p className="ml-auto hidden items-center gap-1.5 text-sm font-semibold sm:flex">
          <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
          {driver.displayName}
        </p>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-3 sm:p-4">
        {notice && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white">
            <CheckCircle2 className="size-5 shrink-0" aria-hidden="true" />
            {notice}
          </p>
        )}

        {current ? (
          <CurrentShiftCard
            shift={current}
            driverName={driver.displayName}
            now={now}
            confirmEnd={confirmEnd}
            onAskEnd={() => setConfirmEnd(true)}
            onCancelEnd={() => setConfirmEnd(false)}
            onConfirmEnd={confirmFinish}
          />
        ) : (
          <section aria-labelledby="start-shift-title" className="rounded-2xl border-2 border-slate-300 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="start-shift-title" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Ca hiện tại
                </h2>
                <p className="mt-1 text-2xl font-extrabold">
                  {step === 'idle' && 'Chưa bắt đầu ca'}
                  {step === 'route' && 'Bước 1/3 · Chọn tuyến'}
                  {step === 'slot' && 'Bước 2/3 · Chọn ca chạy'}
                  {step === 'review' && 'Bước 3/3 · Xác nhận ca'}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-slate-200 px-3 py-1 text-sm font-bold text-slate-700">
                <span className="size-2 rounded-full bg-slate-500" aria-hidden="true" />
                Ngoài ca
              </span>
            </div>

            {step === 'idle' && (
              <button
                type="button"
                onClick={() => setStep('route')}
                className="mt-4 flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-emerald-600 text-xl font-extrabold uppercase text-white shadow-md transition hover:bg-emerald-700 active:scale-[0.99]"
              >
                <Play className="size-6" aria-hidden="true" />
                Bắt đầu ca
              </button>
            )}

            {step === 'route' && (
              <div className="mt-4 flex flex-col gap-3">
                <RoutePicker
                  recentRefs={recentRouteRefs(history, current)}
                  onPick={(r) => {
                    setRoute(r)
                    setStep('slot')
                  }}
                />
                <PickerFooter onBack={resetPicker} backLabel="Hủy" />
              </div>
            )}

            {step === 'slot' && route && (
              <div className="mt-4 flex flex-col gap-3">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <RouteBadge route={route.ref} className="h-9 min-w-9" />
                  {route.name}
                </p>
                <ul className="flex flex-col gap-2">
                  {slots.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSlot(s)
                          setStep('review')
                        }}
                        className="flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition hover:border-driver hover:bg-driver-soft"
                      >
                        <Clock3 className="size-6 shrink-0 text-driver" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold">
                            {s.label}
                            {s.tomorrow && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">Ngày mai</span>}
                          </span>
                          <span className="block text-sm tabular-nums text-muted-foreground">
                            {timeFmt(s.plannedStart)} – {timeFmt(s.plannedEnd)} · Xe {s.vehicle}
                          </span>
                        </span>
                        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
                <PickerFooter onBack={() => setStep('route')} backLabel="Chọn tuyến khác" />
              </div>
            )}

            {step === 'review' && slot && (
              <div className="mt-4 flex flex-col gap-3">
                <dl className="divide-y rounded-xl border bg-driver-soft/50 px-4">
                  <InfoRow label="Tài xế" value={driver.displayName} />
                  <InfoRow label="Tuyến" value={`${slot.route} · ${rosterRoute(slot.route)?.name ?? ''}`} />
                  <InfoRow label="Số xe" value={slot.vehicle} strong />
                  <InfoRow label="Ca chạy" value={`${slot.label}${slot.tomorrow ? ' (ngày mai)' : ''}`} />
                  <InfoRow label="Giờ chạy dự kiến" value={timeFmt(slot.plannedStart)} strong />
                  <InfoRow label="Kết thúc dự kiến" value={timeFmt(slot.plannedEnd)} strong />
                  <InfoRow
                    label="Thời lượng"
                    value={formatDuration(new Date(slot.plannedEnd).getTime() - new Date(slot.plannedStart).getTime())}
                  />
                </dl>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('slot')}
                    className="h-14 rounded-xl border-2 text-base font-bold hover:bg-muted"
                  >
                    Chọn lại
                  </button>
                  <button
                    type="button"
                    onClick={confirmStart}
                    className="flex h-14 items-center justify-center gap-2 rounded-xl bg-emerald-600 text-base font-extrabold text-white hover:bg-emerald-700"
                  >
                    <Play className="size-5" aria-hidden="true" />
                    Xác nhận bắt đầu
                  </button>
                </div>
                <SimulatedNote />
              </div>
            )}
          </section>
        )}

        <section aria-label="Tổng kết hôm nay" className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl border bg-white px-4 py-3">
            <p className="text-xs font-semibold text-muted-foreground">Thời gian chạy hôm nay</p>
            <p className="text-xl font-extrabold tabular-nums">{now ? formatDuration(todayMs) : '--'}</p>
          </div>
          <div className="rounded-2xl border bg-white px-4 py-3">
            <p className="text-xs font-semibold text-muted-foreground">Số ca hôm nay</p>
            <p className="text-xl font-extrabold tabular-nums">{todayShifts.length + (currentToday ? 1 : 0)}</p>
          </div>
        </section>

        <section aria-labelledby="history-title" className="rounded-2xl border bg-white">
          <h2 id="history-title" className="flex items-center gap-2 border-b px-4 py-3 text-base font-bold">
            <History className="size-5 text-driver" aria-hidden="true" />
            Lịch sử chạy
          </h2>
          {history.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">Chưa có ca nào. Ca đã kết thúc sẽ hiện ở đây.</p>
          ) : (
            <ul className="divide-y">
              {history.map((shift) => (
                <HistoryRow key={shift.id} shift={shift} />
              ))}
            </ul>
          )}
        </section>
        <PassengerAppLink />
      </main>
    </div>
  )
}

/** Routes this driver ran most recently, newest first. */
function recentRouteRefs(history: Shift[], current: Shift | null) {
  const refs: string[] = []
  for (const s of current ? [current, ...history] : history) if (!refs.includes(s.route)) refs.push(s.route)
  return refs
}

function RoutePicker({ recentRefs, onPick }: { recentRefs: string[]; onPick: (route: RosterRoute) => void }) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Recently driven routes first, then the rest in roster order.
  const ordered = [...ROSTER_ROUTES].sort((a, b) => {
    const ra = recentRefs.indexOf(a.ref)
    const rb = recentRefs.indexOf(b.ref)
    return (ra === -1 ? Infinity : ra) - (rb === -1 ? Infinity : rb)
  })
  const results = searchRoutes(ordered, query)

  return (
    <div className="flex flex-col gap-3">
      <div role="search" className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results.length === 1) onPick(results[0])
          }}
          placeholder="Tìm số tuyến, tên trạm, địa điểm…"
          aria-label="Tìm tuyến theo số tuyến, tên trạm hoặc địa điểm"
          enterKeyHint="search"
          autoComplete="off"
          className="h-14 w-full rounded-xl border-2 bg-white pl-11 pr-12 text-base font-semibold outline-none placeholder:font-normal focus:border-driver [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            aria-label="Xóa tìm kiếm"
            className="absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <p className="text-xs font-semibold text-muted-foreground" aria-live="polite">
        {query ? `${results.length} tuyến phù hợp` : `${ROSTER_ROUTES.length} tuyến · gõ để tìm nhanh`}
      </p>

      {results.length === 0 ? (
        <p className="rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
          Không tìm thấy tuyến nào khớp với “{query}”.
          <br />
          Thử gõ số tuyến (ví dụ 8, 50) hoặc tên một trạm trên tuyến.
        </p>
      ) : (
        <ul className="flex max-h-[50dvh] flex-col gap-2 overflow-y-auto">
          {results.map((r) => (
            <li key={r.ref}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="flex w-full items-center gap-3 rounded-xl border-2 p-3 text-left transition hover:border-driver hover:bg-driver-soft"
              >
                <RouteBadge route={r.ref} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-bold">
                    {r.name}
                    {recentRefs.includes(r.ref) && (
                      <span className="rounded bg-driver-soft px-1.5 py-0.5 text-xs font-semibold text-driver">Gần đây</span>
                    )}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {r.operator} · {r.hours}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PickerFooter({ onBack, backLabel }: { onBack: () => void; backLabel: string }) {
  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={onBack} className="h-12 rounded-xl border-2 text-base font-bold hover:bg-muted">
        {backLabel}
      </button>
      <SimulatedNote />
    </div>
  )
}

function CurrentShiftCard({
  shift,
  driverName,
  now,
  confirmEnd,
  onAskEnd,
  onCancelEnd,
  onConfirmEnd,
}: {
  shift: Shift
  driverName: string
  now: number | null
  confirmEnd: boolean
  onAskEnd: () => void
  onCancelEnd: () => void
  onConfirmEnd: () => void
}) {
  const plannedEndMs = shift.plannedEnd ? new Date(shift.plannedEnd).getTime() : null
  const remainingMs = plannedEndMs && now ? plannedEndMs - now : null

  return (
    <section aria-labelledby="current-shift-title" className="rounded-2xl border-2 border-emerald-600 bg-emerald-50 p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <RouteBadge route={shift.route} />
          <div>
            <h2 id="current-shift-title" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Ca hiện tại
            </h2>
            <p className="text-2xl font-extrabold">{shift.slotLabel ?? 'Đang trong ca'}</p>
            <p className="text-sm text-muted-foreground">{rosterRoute(shift.route)?.name}</p>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-sm font-bold text-white">
          <span className="size-2 rounded-full bg-white" aria-hidden="true" />
          Đang chạy
        </span>
      </div>

      <dl className="mt-4 divide-y rounded-xl bg-white px-4">
        <InfoRow
          label="Tài xế"
          value={
            <span className="flex items-center justify-end gap-1.5">
              <UserRound className="size-4 text-muted-foreground" aria-hidden="true" />
              {driverName}
            </span>
          }
        />
        <InfoRow
          label="Số xe"
          value={
            <span className="flex items-center justify-end gap-1.5">
              <BusFront className="size-4 text-driver" aria-hidden="true" />
              {shift.vehicle}
            </span>
          }
          strong
        />
        {shift.plannedStart && shift.plannedEnd && (
          <InfoRow label="Giờ chạy dự kiến" value={`${timeFmt(shift.plannedStart)} – ${timeFmt(shift.plannedEnd)}`} strong />
        )}
        <InfoRow label="Bắt đầu thực tế" value={timeFmt(shift.startedAt)} />
        <InfoRow
          label={
            <span className="flex items-center gap-1">
              <Timer className="size-3.5" aria-hidden="true" />
              Đã chạy
            </span>
          }
          value={now ? formatDuration(shiftDurationMs(shift, now)) : '--'}
        />
        {remainingMs !== null && (
          <InfoRow
            label="Đến giờ kết thúc dự kiến"
            value={
              remainingMs >= 0 ? (
                `còn ${formatDuration(remainingMs)}`
              ) : (
                <span className="text-red-700">quá {formatDuration(-remainingMs)}</span>
              )
            }
          />
        )}
      </dl>

      {confirmEnd ? (
        <div role="alertdialog" aria-labelledby="confirm-end-title" className="mt-4 rounded-xl border-2 border-red-600 bg-white p-4">
          <p id="confirm-end-title" className="text-lg font-extrabold">
            Xác nhận kết thúc ca?
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Ca sẽ được ghi nhận kết thúc lúc {now ? timeFmt(now) : '--:--'} và lưu vào lịch sử chạy.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button type="button" onClick={onCancelEnd} className="h-12 rounded-xl border-2 text-base font-bold hover:bg-muted">
              Hủy
            </button>
            <button
              type="button"
              onClick={onConfirmEnd}
              autoFocus
              className="h-12 rounded-xl bg-red-600 text-base font-bold text-white hover:bg-red-700"
            >
              Xác nhận
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onAskEnd}
          className="mt-4 flex h-16 w-full items-center justify-center gap-3 rounded-2xl bg-red-600 text-xl font-extrabold uppercase text-white shadow-md transition hover:bg-red-700 active:scale-[0.99]"
        >
          <Square className="size-6" aria-hidden="true" />
          Kết thúc ca
        </button>
      )}
    </section>
  )
}

function HistoryRow({ shift }: { shift: Shift }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <RouteBadge route={shift.route} className="bg-driver/10 text-driver" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold capitalize">{dateFmt(shift.startedAt)}</p>
        <p className="text-sm tabular-nums text-muted-foreground">
          {shift.slotLabel ? `${shift.slotLabel} · ` : ''}
          {timeFmt(shift.startedAt)} – {shift.endedAt ? timeFmt(shift.endedAt) : '--:--'} · Xe {shift.vehicle}
        </p>
        {shift.plannedStart && shift.plannedEnd && (
          <p className="text-xs tabular-nums text-muted-foreground">
            Dự kiến {timeFmt(shift.plannedStart)} – {timeFmt(shift.plannedEnd)}
          </p>
        )}
      </div>
      <span className="shrink-0 rounded-lg bg-muted px-2.5 py-1 text-sm font-bold tabular-nums">
        {formatDuration(shiftDurationMs(shift))}
      </span>
    </li>
  )
}
