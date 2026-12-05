'use client'

import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BusFront, CameraOff, Home, Loader2, MapPin, Siren, Users, type LucideIcon } from 'lucide-react'
import type { LatLng } from '@/lib/bus-data'
import { crowdLevel } from '@/lib/crowd-sim'
import { buildAlerts, buildFleet, buildSnapshot, type Selection, type SosCall } from '@/lib/dispatch-sim'
import { useSosInbox, useSosRecords, type SosRecord } from '@/lib/sos-inbox'
import { useRouteNetwork } from '@/lib/use-route-network'
import { cn } from '@/lib/utils'
import { AlertList, BusList, DetailPanel, StopList } from './dispatch-panels'
import { LOAD_COLORS, ROUTE_COLORS } from './colors'

const DispatchMap = dynamic(() => import('./dispatch-map'), {
  ssr: false,
  loading: () => <div className="flex size-full items-center justify-center bg-slate-200 text-sm text-slate-500">Đang tải bản đồ…</div>,
})

const TICK_MS = 2000
const ROUTE_REFS = ['8', '50', '52']

type LeftTab = 'alerts' | 'buses' | 'stops'

function useNow(intervalMs: number) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return now
}

function beep() {
  try {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = 880
    gain.gain.value = 0.08
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.35)
  } catch {
    // Autoplay blocked until the dispatcher interacts with the page.
  }
}

export function DispatchCenter() {
  const { network, error } = useRouteNetwork()
  const now = useNow(TICK_MS)
  const fleet = useMemo(() => (network ? buildFleet(network) : []), [network])
  const snapshot = useMemo(() => (network && now ? buildSnapshot(network, fleet, now) : null), [network, fleet, now])

  const [inbox] = useSosInbox()
  const [records, setRecords] = useSosRecords()
  const [testSos, setTestSos] = useState<SosCall[]>([])
  const [selected, setSelected] = useState<Selection | null>(null)
  const [focus, setFocus] = useState<{ point: LatLng; key: string } | null>(null)
  const [tab, setTab] = useState<LeftTab>('alerts')
  const [routes, setRoutes] = useState(() => new Set(ROUTE_REFS))
  const [showStops, setShowStops] = useState(true)

  const allSos = useMemo(
    () => (snapshot ? [...inbox, ...testSos, ...snapshot.sos].sort((a, b) => b.at - a.at) : []),
    [inbox, testSos, snapshot],
  )
  const statusOf = (id: string) => records[id]?.status ?? 'new'
  const openSos = allSos.filter((c) => statusOf(c.id) !== 'closed')
  const closedSos = allSos.filter((c) => statusOf(c.id) === 'closed')

  // Beep when an SOS arrives after the page has loaded.
  const seenSos = useRef<Set<string> | null>(null)
  useEffect(() => {
    if (!snapshot) return
    if (seenSos.current === null) {
      seenSos.current = new Set(allSos.map((c) => c.id))
      return
    }
    const fresh = allSos.filter((c) => !seenSos.current!.has(c.id))
    if (fresh.length) {
      fresh.forEach((c) => seenSos.current!.add(c.id))
      beep()
    }
  }, [allSos, snapshot])

  if (!network || !snapshot) {
    return (
      <div className="flex h-dvh items-center justify-center gap-2 bg-slate-100 text-sm text-slate-500" role="status">
        {error ? 'Không tải được dữ liệu tuyến. Hãy tải lại trang.' : (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Đang tải dữ liệu điều phối…
          </>
        )}
      </div>
    )
  }

  const inRoutes = (ref: string) => routes.has(ref)
  const buses = snapshot.buses.filter((b) => inRoutes(b.bus.routeRef))
  const stops = snapshot.stops.filter((s) => s.stop.services.some((sv) => inRoutes(sv.direction.routeRef)))
  const alerts = buildAlerts(snapshot, openSos).filter((a) => {
    if (a.target.kind === 'bus') return buses.some((b) => b.bus.id === a.target.id)
    if (a.target.kind === 'stop') return stops.some((s) => String(s.stop.osmId) === a.target.id)
    return true
  })

  const gpsLost = buses.filter((b) => b.gpsLostSince !== null).length
  const devicesDown = gpsLost + buses.filter((b) => b.camOfflineSince !== null).length + stops.filter((s) => s.camOfflineSince !== null).length
  const crowdedStops = stops.filter((s) => s.camOfflineSince === null && crowdLevel(s.waiting) === 'high').length
  const onboard = buses.reduce((n, b) => n + b.load.onboard, 0)
  const capacity = buses.reduce((n, b) => n + b.load.seats + b.load.standing, 0)
  const newSos = openSos.filter((c) => statusOf(c.id) === 'new').length

  function pointOf(sel: Selection): LatLng | null {
    if (!snapshot) return null
    if (sel.kind === 'bus') return snapshot.buses.find((b) => b.bus.id === sel.id)?.position ?? null
    if (sel.kind === 'stop') return snapshot.stops.find((s) => String(s.stop.osmId) === sel.id)?.stop.position ?? null
    const call = allSos.find((c) => c.id === sel.id)
    return call?.position ?? (call?.busId ? pointOf({ kind: 'bus', id: call.busId }) : null)
  }

  function select(sel: Selection, fly = true) {
    setSelected(sel)
    const point = fly ? pointOf(sel) : null
    if (point) setFocus({ point, key: `${sel.kind}-${sel.id}-${Date.now()}` })
  }

  function createTestSos() {
    if (!snapshot) return
    const b = snapshot.buses[Math.floor(Math.random() * snapshot.buses.length)]
    const call: SosCall = {
      id: `SOS-TEST-${Date.now().toString(36).toUpperCase()}`,
      busId: b.bus.id,
      plate: b.bus.plate,
      routeDisplay: b.bus.routeDisplay,
      driver: b.bus.driver,
      position: b.position,
      at: Date.now(),
      source: 'test',
    }
    setTestSos((list) => [call, ...list])
    setTab('alerts')
    select({ kind: 'sos', id: call.id })
  }

  function toggleRoute(ref: string) {
    setRoutes((prev) => {
      const next = new Set(prev)
      if (next.has(ref) && next.size > 1) next.delete(ref)
      else next.add(ref)
      return next
    })
  }

  const time = new Date(snapshot.now).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

  return (
    <div className="flex min-h-dvh flex-col bg-slate-100 text-slate-900 lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-white px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-slate-900 text-white">
            <BusFront className="size-5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <h1 className="font-extrabold tracking-tight">Trung tâm điều phối</h1>
            <p className="text-xs text-slate-500">SmartBus · Tuyến 8, 50, 52</p>
          </div>
        </div>

        <div className="flex flex-1 flex-wrap gap-2">
          <Kpi icon={BusFront} label="Xe đang chạy" value={buses.length} sub={gpsLost ? `${gpsLost} mất GPS` : 'GPS đầy đủ'} />
          <Kpi
            icon={Siren}
            label="SOS chưa xử lý"
            value={openSos.length}
            sub={newSos ? `${newSos} chưa tiếp nhận` : 'Đã tiếp nhận hết'}
            tone={newSos ? 'critical' : openSos.length ? 'warning' : undefined}
            onClick={() => setTab('alerts')}
          />
          <Kpi icon={CameraOff} label="Thiết bị mất kết nối" value={devicesDown} sub="GPS, Camera xe và trạm" tone={devicesDown ? 'warning' : undefined} />
          <Kpi icon={MapPin} label="Trạm đông" value={crowdedStops} sub="≥ 10 người chờ" onClick={() => setTab('stops')} />
          <Kpi icon={Users} label="Khách trên xe" value={onboard} sub={`${capacity ? Math.round((onboard / capacity) * 100) : 0}% sức chứa`} />
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right leading-tight">
            <p className="font-mono text-lg font-bold tabular-nums">{time}</p>
            <p className="text-[11px] font-semibold text-amber-700">Dữ liệu giả lập</p>
          </div>
          <Link href="/" aria-label="Về trang chọn vai trò" className="flex size-9 items-center justify-center rounded-lg border hover:bg-slate-50">
            <Home className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <div className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <aside className="flex h-[480px] flex-col border-b bg-white lg:h-auto lg:w-[340px] lg:border-b-0 lg:border-r">
          <div role="tablist" aria-label="Danh sách" className="grid grid-cols-3 border-b">
            {(
              [
                ['alerts', `Cảnh báo (${alerts.length})`],
                ['buses', `Xe (${buses.length})`],
                ['stops', `Trạm (${stops.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={cn('border-b-2 py-3 text-sm font-semibold', tab === id ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'alerts' && (
            <AlertList alerts={alerts} closedSos={closedSos} now={snapshot.now} selected={selected} sosStatus={statusOf} onSelect={select} onTestSos={createTestSos} />
          )}
          {tab === 'buses' && <BusList buses={buses} selected={selected} onSelect={select} />}
          {tab === 'stops' && <StopList stops={stops} selected={selected} onSelect={select} />}
        </aside>

        <div className="relative h-[60vh] lg:h-auto lg:flex-1">
          <DispatchMap
            network={network}
            routes={routes}
            showStops={showStops}
            buses={snapshot.buses}
            stops={snapshot.stops}
            sos={openSos}
            sosBusIds={new Set(openSos.map((c) => c.busId).filter((id): id is string => id !== null))}
            selected={selected}
            focus={focus}
            onSelect={(sel) => select(sel, false)}
          />
          <div className="absolute left-3 top-3 z-[1000] flex flex-wrap gap-1.5 rounded-xl bg-white/95 p-1.5 shadow-md">
            {ROUTE_REFS.map((ref) => (
              <button
                key={ref}
                type="button"
                onClick={() => toggleRoute(ref)}
                aria-pressed={routes.has(ref)}
                className={cn('flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold', routes.has(ref) ? 'bg-slate-100' : 'text-slate-400 line-through')}
              >
                <span className="size-2.5 rounded-full" style={{ background: ROUTE_COLORS[ref] }} />
                Tuyến {ref.padStart(2, '0')}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShowStops((v) => !v)}
              aria-pressed={showStops}
              className={cn('rounded-lg px-2.5 py-1.5 text-xs font-bold', showStops ? 'bg-slate-100' : 'text-slate-400')}
            >
              Trạm
            </button>
          </div>
          <Legend />
        </div>

        <aside className="flex min-h-[420px] flex-col bg-white lg:min-h-0 lg:w-[360px] lg:border-l">
          <DetailPanel
            network={network}
            snapshot={snapshot}
            selected={selected}
            allSos={allSos}
            openSos={openSos}
            records={records}
            onUpdateSos={(id, r: SosRecord) => setRecords({ ...records, [id]: r })}
            onSelect={select}
            onClose={() => setSelected(null)}
          />
        </aside>
      </div>
    </div>
  )
}

function Kpi({
  icon: Icon,
  label,
  value,
  sub,
  tone,
  onClick,
}: {
  icon: LucideIcon
  label: string
  value: number
  sub: string
  tone?: 'critical' | 'warning'
  onClick?: () => void
}) {
  const Wrapper = onClick ? 'button' : 'div'
  return (
    <Wrapper
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'flex min-w-40 flex-1 items-center gap-3 rounded-xl border px-3 py-2 text-left',
        tone === 'critical' ? 'border-red-300 bg-red-50' : tone === 'warning' ? 'border-amber-200 bg-amber-50' : 'bg-white',
        onClick && 'hover:border-slate-400',
      )}
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          tone === 'critical' ? 'animate-pulse bg-red-600 text-white' : tone === 'warning' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-600',
        )}
      >
        <Icon className="size-4" aria-hidden="true" />
      </span>
      <span className="leading-tight">
        <span className="block text-[11px] font-medium text-slate-500">{label}</span>
        <span className="block text-xl font-extrabold tabular-nums">{value}</span>
        <span className="block text-[11px] text-slate-500">{sub}</span>
      </span>
    </Wrapper>
  )
}

function Legend() {
  const item = (color: string, text: string, round = true) => (
    <span className="flex items-center gap-1.5">
      <span className={cn('inline-block size-2.5', round ? 'rounded-full' : 'rounded-sm')} style={{ background: color }} />
      {text}
    </span>
  )
  return (
    <div className="absolute bottom-6 left-3 z-[1000] flex flex-col gap-1 rounded-xl bg-white/95 px-3 py-2 text-[11px] shadow-md">
      <p className="font-semibold text-slate-500">Xe (Camera AI trên xe)</p>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {item(LOAD_COLORS.seats, 'Còn ghế', false)}
        {item(LOAD_COLORS.standing, 'Hết ghế', false)}
        {item(LOAD_COLORS.full, 'Đầy', false)}
        {item(LOAD_COLORS.lost, 'Mất GPS', false)}
      </div>
      <p className="mt-1 font-semibold text-slate-500">Trạm (Camera AI tại trạm)</p>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {item('#16a34a', 'Vắng')}
        {item('#d97706', 'Vừa')}
        {item('#dc2626', 'Đông')}
        {item('#111827', 'Mất cam')}
      </div>
    </div>
  )
}
