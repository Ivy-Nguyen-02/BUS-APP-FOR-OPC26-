'use client'

import { useState } from 'react'
import {
  AlertTriangle,
  BusFront,
  CameraOff,
  CheckCircle2,
  ChevronRight,
  Gauge,
  LocateOff,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Search,
  Siren,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { crowdLevel, CROWD_LABEL } from '@/lib/crowd-sim'
import { ALERT_GROUP, nextBusFor, type Alert, type AlertKind, type BusState, type Selection, type Snapshot, type SosCall, type StopState } from '@/lib/dispatch-sim'
import { displayRef, formatHeadway, type RouteNetwork } from '@/lib/hcmc-routes'
import type { SosRecord, SosStatus } from '@/lib/sos-inbox'
import { cn, normalizeSearch } from '@/lib/utils'
import { LOAD_COLORS, ROUTE_COLORS } from './colors'

/* ------------------------------ helpers ------------------------------ */

export function timeAgo(since: number, now: number) {
  const s = Math.max(0, Math.round((now - since) / 1000))
  if (s < 10) return 'vừa xong'
  if (s < 60) return `${s} giây trước`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} phút trước`
  return `${Math.floor(m / 60)} giờ ${m % 60} phút trước`
}

const clock = (t: number) => new Date(t).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

export function RouteChip({ refId, className }: { refId: string; className?: string }) {
  return (
    <span
      className={cn('inline-flex h-6 min-w-9 items-center justify-center rounded-md px-1.5 text-xs font-bold text-white tabular-nums', className)}
      style={{ background: ROUTE_COLORS[refId] ?? '#334155' }}
    >
      {displayRef(refId)}
    </span>
  )
}

const LOAD_TEXT = { seats: 'Còn ghế', standing: 'Hết ghế', full: 'Đầy' } as const

function LoadBar({ state }: { state: BusState }) {
  const capacity = state.load.seats + state.load.standing
  const lost = state.gpsLostSince !== null
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full"
          style={{ width: `${(state.load.onboard / capacity) * 100}%`, background: lost ? LOAD_COLORS.lost : LOAD_COLORS[state.load.level] }}
        />
      </div>
      <span className="text-xs tabular-nums text-slate-600">
        {state.load.onboard}/{capacity}
      </span>
    </div>
  )
}

/* ------------------------------ alerts ------------------------------ */

const KIND_ICON: Record<AlertKind, LucideIcon> = {
  sos: Siren,
  gps: LocateOff,
  'cam-bus': CameraOff,
  'cam-stop': CameraOff,
  'off-route': Navigation,
  crowded: Users,
  'bus-full': BusFront,
}

const SEVERITY_STYLE = {
  critical: { bar: 'bg-red-600', icon: 'bg-red-100 text-red-700' },
  warning: { bar: 'bg-amber-500', icon: 'bg-amber-100 text-amber-700' },
  info: { bar: 'bg-sky-500', icon: 'bg-sky-100 text-sky-700' },
} as const

export const SOS_STATUS: Record<SosStatus, { label: string; tone: string }> = {
  new: { label: 'Mới', tone: 'bg-red-600 text-white' },
  acknowledged: { label: 'Đã tiếp nhận', tone: 'bg-amber-100 text-amber-800' },
  handling: { label: 'Đang xử lý', tone: 'bg-sky-100 text-sky-800' },
  closed: { label: 'Đã đóng', tone: 'bg-slate-200 text-slate-700' },
}

type AlertFilter = 'all' | 'sos' | 'device' | 'ops'
const FILTERS: { id: AlertFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'sos', label: 'SOS' },
  { id: 'device', label: 'Thiết bị' },
  { id: 'ops', label: 'Vận hành' },
]

export function AlertList({
  alerts,
  closedSos,
  now,
  selected,
  sosStatus,
  onSelect,
  onTestSos,
}: {
  alerts: Alert[]
  closedSos: SosCall[]
  now: number
  selected: Selection | null
  sosStatus: (id: string) => SosStatus
  onSelect: (s: Selection) => void
  onTestSos: () => void
}) {
  const [filter, setFilter] = useState<AlertFilter>('all')
  const shown = alerts.filter((a) => filter === 'all' || ALERT_GROUP[a.kind] === filter)
  const count = (f: AlertFilter) => (f === 'all' ? alerts.length : alerts.filter((a) => ALERT_GROUP[a.kind] === f).length)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap gap-1.5 border-b px-3 py-2.5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={cn(
              'rounded-full px-3 py-1 text-xs font-semibold',
              filter === f.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
            )}
          >
            {f.label} <span className="tabular-nums opacity-70">{count(f.id)}</span>
          </button>
        ))}
      </div>
      <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
        {shown.length === 0 && <li className="p-6 text-center text-sm text-slate-500">Không có cảnh báo.</li>}
        {shown.map((a) => {
          const Icon = KIND_ICON[a.kind]
          const style = SEVERITY_STYLE[a.severity]
          const active = selected?.kind === a.target.kind && selected.id === a.target.id
          const status = a.kind === 'sos' ? SOS_STATUS[sosStatus(a.id)] : null
          return (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => onSelect(a.target)}
                className={cn('relative flex w-full items-start gap-3 py-3 pl-4 pr-3 text-left hover:bg-slate-50', active && 'bg-sky-50')}
              >
                <span className={cn('absolute inset-y-0 left-0 w-1', style.bar)} aria-hidden="true" />
                <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg', style.icon)}>
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{a.title}</span>
                    {status && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold', status.tone)}>{status.label}</span>}
                  </span>
                  <span className="block truncate text-xs text-slate-600">{a.detail}</span>
                  <span className="block text-[11px] text-slate-400">{a.kind === 'crowded' || a.kind === 'bus-full' ? 'Đang diễn ra' : timeAgo(a.since, now)}</span>
                </span>
              </button>
            </li>
          )
        })}
        {closedSos.length > 0 && (filter === 'all' || filter === 'sos') && (
          <li className="bg-slate-50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">SOS đã đóng</li>
        )}
        {(filter === 'all' || filter === 'sos') &&
          closedSos.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onSelect({ kind: 'sos', id: c.id })} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-slate-500 hover:bg-slate-50">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm">SOS · Xe {c.plate}</span>
                <span className="text-[11px]">{timeAgo(c.at, now)}</span>
              </button>
            </li>
          ))}
      </ul>
      <div className="border-t p-3">
        <button
          type="button"
          onClick={onTestSos}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-red-300 text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          <Siren className="size-3.5" aria-hidden="true" />
          Tạo SOS thử (demo)
        </button>
      </div>
    </div>
  )
}

/* ------------------------------ buses ------------------------------ */

export function BusList({ buses, selected, onSelect }: { buses: BusState[]; selected: Selection | null; onSelect: (s: Selection) => void }) {
  return (
    <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
      {buses.map((b) => {
        const active = selected?.kind === 'bus' && selected.id === b.bus.id
        return (
          <li key={b.bus.id}>
            <button type="button" onClick={() => onSelect({ kind: 'bus', id: b.bus.id })} className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50', active && 'bg-sky-50')}>
              <RouteChip refId={b.bus.routeRef} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {b.bus.plate}
                  {b.gpsLostSince !== null && <LocateOff className="size-3.5 text-amber-600" aria-label="Mất GPS" />}
                  {b.camOfflineSince !== null && <CameraOff className="size-3.5 text-amber-600" aria-label="Mất Camera" />}
                  {b.offRouteMeters !== null && <Navigation className="size-3.5 text-amber-600" aria-label="Lệch tuyến" />}
                </span>
                <span className="block truncate text-xs text-slate-500">Đi {b.bus.direction.to}</span>
              </span>
              <LoadBar state={b} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/* ------------------------------ stops ------------------------------ */

export function StopList({ stops, selected, onSelect }: { stops: StopState[]; selected: Selection | null; onSelect: (s: Selection) => void }) {
  const [query, setQuery] = useState('')
  const q = normalizeSearch(query)
  const shown = stops
    .filter((s) => !q || normalizeSearch(s.stop.name).includes(q))
    .sort((a, b) => Number(b.camOfflineSince !== null) - Number(a.camOfflineSince !== null) || b.waiting - a.waiting)
    .slice(0, 60)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b p-3">
        <label className="flex h-9 items-center gap-2 rounded-lg bg-slate-100 px-3">
          <Search className="size-4 text-slate-500" aria-hidden="true" />
          <span className="sr-only">Tìm trạm</span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm trạm…" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>
      </div>
      <ul className="min-h-0 flex-1 divide-y overflow-y-auto">
        {shown.map((s) => {
          const id = String(s.stop.osmId)
          const active = selected?.kind === 'stop' && selected.id === id
          const offline = s.camOfflineSince !== null
          const level = crowdLevel(s.waiting)
          return (
            <li key={id}>
              <button type="button" onClick={() => onSelect({ kind: 'stop', id })} className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50', active && 'bg-sky-50')}>
                <MapPin className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.stop.name}</span>
                  <span className="flex gap-1 pt-0.5">
                    {[...new Set(s.stop.services.map((sv) => sv.direction.routeRef))].map((r) => (
                      <RouteChip key={r} refId={r} className="h-4 min-w-6 rounded text-[10px]" />
                    ))}
                  </span>
                </span>
                {offline ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-white">
                    <CameraOff className="size-3" aria-hidden="true" /> Mất cam
                  </span>
                ) : (
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                      level === 'high' ? 'bg-red-100 text-red-700' : level === 'medium' ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-700',
                    )}
                  >
                    {s.waiting} chờ
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ------------------------------ detail ------------------------------ */

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden="true" />
      <dt className="w-28 shrink-0 text-sm text-slate-500">{label}</dt>
      <dd className="min-w-0 flex-1 text-sm font-medium">{children}</dd>
    </div>
  )
}

function DeviceStatus({ since, now, okText, badText }: { since: number | null; now: number; okText: string; badText: string }) {
  return since === null ? (
    <span className="text-green-700">{okText}</span>
  ) : (
    <span className="text-amber-700">
      {badText} · {timeAgo(since, now).replace(' trước', '')}
    </span>
  )
}

function Header({ title, subtitle, tone, onClose, badge }: { title: string; subtitle?: string; tone?: 'sos'; onClose: () => void; badge?: React.ReactNode }) {
  return (
    <div className={cn('flex items-start gap-3 border-b px-4 py-3', tone === 'sos' && 'bg-red-600 text-white')}>
      {badge}
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-bold">{title}</h2>
        {subtitle && <p className={cn('truncate text-xs', tone === 'sos' ? 'text-red-100' : 'text-slate-500')}>{subtitle}</p>}
      </div>
      <button type="button" onClick={onClose} aria-label="Đóng chi tiết" className="rounded-md p-1 hover:bg-black/10">
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  )
}

function BusDetail({ state, now, openSos, onSelect, onClose }: { state: BusState; now: number; openSos: SosCall | undefined; onSelect: (s: Selection) => void; onClose: () => void }) {
  const { bus, load } = state
  const capacity = load.seats + load.standing
  const color = state.gpsLostSince !== null ? LOAD_COLORS.lost : LOAD_COLORS[load.level]
  return (
    <>
      <Header title={`Xe ${bus.plate}`} subtitle={`Tuyến ${bus.routeDisplay} · Đi ${bus.direction.to}`} badge={<RouteChip refId={bus.routeRef} className="h-8 min-w-11 text-sm" />} onClose={onClose} />
      <div className="flex-1 overflow-y-auto p-4">
        {openSos && (
          <button type="button" onClick={() => onSelect({ kind: 'sos', id: openSos.id })} className="mb-3 flex w-full items-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white">
            <Siren className="size-4" aria-hidden="true" /> Xe đang có SOS chưa xử lý
            <ChevronRight className="ml-auto size-4" aria-hidden="true" />
          </button>
        )}
        <section className="rounded-xl border p-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-slate-500">Khách trên xe (Camera AI)</p>
            <span className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: color }}>
              {state.camOfflineSince !== null ? 'Số liệu cũ' : LOAD_TEXT[load.level]}
            </span>
          </div>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">
            {load.onboard}
            <span className="text-sm font-medium text-slate-500"> / {capacity}</span>
          </p>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full" style={{ width: `${(load.onboard / capacity) * 100}%`, background: color }} />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <p className="rounded-lg bg-slate-50 px-2 py-1.5">
              Ghế trống <b className="tabular-nums">{load.seatsFree}/{load.seats}</b>
            </p>
            <p className="rounded-lg bg-slate-50 px-2 py-1.5">
              Chỗ đứng trống <b className="tabular-nums">{load.standingFree}/{load.standing}</b>
            </p>
          </div>
        </section>
        <dl className="mt-3 divide-y">
          <Row icon={UserRound} label="Tài xế">{bus.driver}</Row>
          <Row icon={Gauge} label="Tốc độ">{state.gpsLostSince !== null ? '--' : `${state.speedKmh} km/h`}</Row>
          <Row icon={MapPin} label="Trạm kế tiếp">{state.nextStop?.name ?? 'Đến bến cuối'}</Row>
          <Row icon={LocateOff} label="GPS">
            <DeviceStatus since={state.gpsLostSince} now={now} okText="Đang cập nhật" badText="Mất tín hiệu" />
          </Row>
          <Row icon={CameraOff} label="Camera trên xe">
            <DeviceStatus since={state.camOfflineSince} now={now} okText="Đang kết nối" badText="Mất kết nối" />
          </Row>
          <Row icon={Navigation} label="Lộ trình">
            {state.offRouteMeters === null ? <span className="text-green-700">Đúng tuyến</span> : <span className="text-amber-700">Lệch tuyến {state.offRouteMeters} m</span>}
          </Row>
        </dl>
      </div>
    </>
  )
}

function StopDetail({ state, snapshot, onSelect, onClose }: { state: StopState; snapshot: Snapshot; onSelect: (s: Selection) => void; onClose: () => void }) {
  const level = crowdLevel(state.waiting)
  const offline = state.camOfflineSince !== null
  return (
    <>
      <Header title={state.stop.name} subtitle="Trạm dừng" onClose={onClose} />
      <div className="flex-1 overflow-y-auto p-4">
        <section className="rounded-xl border p-3">
          <p className="text-xs font-semibold text-slate-500">Khách đang chờ (Camera AI tại trạm)</p>
          {offline ? (
            <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-amber-700">
              <CameraOff className="size-4" aria-hidden="true" /> Camera mất kết nối · {timeAgo(state.camOfflineSince!, snapshot.now)}
            </p>
          ) : (
            <p className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold tabular-nums">{state.waiting}</span>
              <span className="text-sm text-slate-500">người · {CROWD_LABEL[level]}</span>
            </p>
          )}
        </section>
        <h3 className="mb-1 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">Xe sắp tới</h3>
        <ul className="divide-y rounded-xl border">
          {state.stop.services.map((sv) => {
            const next = nextBusFor(snapshot, sv.direction, sv.direction.stops[sv.index].alongMeters)
            const eta = next ? Math.max(1, Math.round(next.meters / Math.max(4, (next.state.speedKmh || 18) / 3.6) / 60)) : null
            return (
              <li key={sv.direction.key}>
                <button
                  type="button"
                  disabled={!next}
                  onClick={() => next && onSelect({ kind: 'bus', id: next.state.bus.id })}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 disabled:hover:bg-transparent"
                >
                  <RouteChip refId={sv.direction.routeRef} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">Đi {sv.direction.to}</span>
                    <span className="block text-xs text-slate-500">
                      {next ? `${next.state.bus.plate} · ${LOAD_TEXT[next.state.load.level].toLowerCase()} (${next.state.load.onboard} khách)` : 'Chưa có xe trên chiều này'}
                    </span>
                  </span>
                  {eta !== null && <span className="shrink-0 text-sm font-bold tabular-nums">{eta} phút</span>}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}

const STEPS: SosStatus[] = ['new', 'acknowledged', 'handling', 'closed']
const NEXT_ACTION: Record<SosStatus, { label: string; to: SosStatus }> = {
  new: { label: 'Tiếp nhận', to: 'acknowledged' },
  acknowledged: { label: 'Bắt đầu xử lý', to: 'handling' },
  handling: { label: 'Đóng sự cố', to: 'closed' },
  closed: { label: 'Mở lại', to: 'handling' },
}
const SOURCE_TEXT = { sim: 'Giả lập', driver: 'Tài xế bấm SOS', test: 'SOS thử' } as const

function SosDetail({
  call,
  record,
  now,
  onUpdate,
  onSelect,
  onClose,
}: {
  call: SosCall
  record: SosRecord | undefined
  now: number
  onUpdate: (r: SosRecord) => void
  onSelect: (s: Selection) => void
  onClose: () => void
}) {
  const status = record?.status ?? 'new'
  const [note, setNote] = useState(record?.note ?? '')
  const action = NEXT_ACTION[status]
  return (
    <>
      <Header title={`SOS · Xe ${call.plate}`} subtitle={`${clock(call.at)} · ${timeAgo(call.at, now)}`} tone={status === 'closed' ? undefined : 'sos'} onClose={onClose} />
      <div className="flex-1 overflow-y-auto p-4">
        <ol className="flex items-center gap-1" aria-label="Tiến trình xử lý">
          {STEPS.map((s, i) => {
            const done = STEPS.indexOf(status) >= i
            return (
              <li key={s} className="flex flex-1 flex-col items-center gap-1 text-center">
                <span className={cn('h-1.5 w-full rounded-full', done ? (status === 'closed' ? 'bg-green-600' : 'bg-red-600') : 'bg-slate-200')} />
                <span className={cn('text-[11px]', s === status ? 'font-bold' : 'text-slate-500')}>{SOS_STATUS[s].label}</span>
              </li>
            )
          })}
        </ol>
        <dl className="mt-3 divide-y">
          <Row icon={BusFront} label="Xe">{call.plate}</Row>
          <Row icon={RouteIcon} label="Tuyến">{call.routeDisplay}</Row>
          <Row icon={UserRound} label="Tài xế">{call.driver}</Row>
          <Row icon={MapPin} label="Vị trí">
            {call.position ? `${call.position[0].toFixed(5)}, ${call.position[1].toFixed(5)}` : <span className="text-amber-700">Không có GPS, gọi lại tài xế</span>}
          </Row>
          <Row icon={AlertTriangle} label="Nguồn">{SOURCE_TEXT[call.source]}</Row>
        </dl>
        <label className="mt-3 block text-xs font-semibold text-slate-500" htmlFor="sos-note">
          Ghi chú xử lý
        </label>
        <textarea
          id="sos-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => record?.note !== note && onUpdate({ status, note, updatedAt: Date.now() })}
          rows={3}
          placeholder="Ví dụ: đã gọi tài xế, xe hỏng máy lạnh, đã điều xe thay thế…"
          className="mt-1 w-full rounded-lg border p-2 text-sm outline-none focus:ring-2 focus:ring-sky-300"
        />
        {record && <p className="mt-1 text-[11px] text-slate-400">Cập nhật {timeAgo(record.updatedAt, now)}</p>}
        <div className="mt-3 flex gap-2">
          {call.busId && (
            <button type="button" onClick={() => onSelect({ kind: 'bus', id: call.busId! })} className="h-10 flex-1 rounded-lg border text-sm font-semibold hover:bg-slate-50">
              Xem xe
            </button>
          )}
          <button
            type="button"
            onClick={() => onUpdate({ status: action.to, note, updatedAt: Date.now() })}
            className={cn(
              'h-10 flex-[2] rounded-lg text-sm font-bold text-white',
              status === 'handling' ? 'bg-green-600 hover:bg-green-700' : status === 'closed' ? 'bg-slate-600 hover:bg-slate-700' : 'bg-red-600 hover:bg-red-700',
            )}
          >
            {action.label}
          </button>
        </div>
      </div>
    </>
  )
}

function Overview({ network, snapshot }: { network: RouteNetwork; snapshot: Snapshot }) {
  return (
    <>
      <div className="border-b px-4 py-3">
        <h2 className="font-bold">Tổng quan tuyến</h2>
        <p className="text-xs text-slate-500">Chọn xe, trạm hoặc cảnh báo để xem chi tiết</p>
      </div>
      <ul className="flex-1 space-y-3 overflow-y-auto p-4">
        {network.routes.map((r) => {
          const buses = snapshot.buses.filter((b) => b.bus.routeRef === r.ref)
          const onboard = buses.reduce((n, b) => n + b.load.onboard, 0)
          const capacity = buses.reduce((n, b) => n + b.load.seats + b.load.standing, 0)
          const waiting = snapshot.stops
            .filter((s) => s.stop.services.some((sv) => sv.direction.routeRef === r.ref))
            .reduce((n, s) => n + s.waiting, 0)
          const pct = capacity ? Math.round((onboard / capacity) * 100) : 0
          return (
            <li key={r.ref} className="rounded-xl border p-3">
              <div className="flex items-center gap-2">
                <RouteChip refId={r.ref} />
                <p className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {r.directions[0].from} – {r.directions[0].to}
                </p>
              </div>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-50 py-1.5">
                  <dt className="text-[11px] text-slate-500">Xe chạy</dt>
                  <dd className="font-bold tabular-nums">{buses.length}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 py-1.5">
                  <dt className="text-[11px] text-slate-500">Lấp đầy</dt>
                  <dd className="font-bold tabular-nums">{pct}%</dd>
                </div>
                <div className="rounded-lg bg-slate-50 py-1.5">
                  <dt className="text-[11px] text-slate-500">Khách chờ</dt>
                  <dd className="font-bold tabular-nums">{waiting}</dd>
                </div>
              </dl>
              <p className="mt-2 text-[11px] text-slate-500">Tần suất kế hoạch: {formatHeadway(r.headway)}</p>
            </li>
          )
        })}
      </ul>
    </>
  )
}

export function DetailPanel({
  network,
  snapshot,
  selected,
  allSos,
  openSos,
  records,
  onUpdateSos,
  onSelect,
  onClose,
}: {
  network: RouteNetwork
  snapshot: Snapshot
  selected: Selection | null
  allSos: SosCall[]
  openSos: SosCall[]
  records: Record<string, SosRecord>
  onUpdateSos: (id: string, r: SosRecord) => void
  onSelect: (s: Selection) => void
  onClose: () => void
}) {
  if (selected?.kind === 'bus') {
    const state = snapshot.buses.find((b) => b.bus.id === selected.id)
    if (state) return <BusDetail state={state} now={snapshot.now} openSos={openSos.find((c) => c.busId === state.bus.id)} onSelect={onSelect} onClose={onClose} />
  }
  if (selected?.kind === 'stop') {
    const state = snapshot.stops.find((s) => String(s.stop.osmId) === selected.id)
    if (state) return <StopDetail state={state} snapshot={snapshot} onSelect={onSelect} onClose={onClose} />
  }
  if (selected?.kind === 'sos') {
    const call = allSos.find((c) => c.id === selected.id)
    if (call)
      return (
        <SosDetail key={call.id} call={call} record={records[call.id]} now={snapshot.now} onUpdate={(r) => onUpdateSos(call.id, r)} onSelect={onSelect} onClose={onClose} />
      )
  }
  return <Overview network={network} snapshot={snapshot} />
}
