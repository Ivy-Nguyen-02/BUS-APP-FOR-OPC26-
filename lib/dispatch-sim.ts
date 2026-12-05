import type { LatLng } from './bus-data'
import { crowdLevel, simulatedBusLoad, simulatedWaiting, type BusLoad } from './crowd-sim'
import type { NetStop, RouteDirection, RouteNetwork } from './hcmc-routes'

/**
 * SIMULATED fleet for the dispatch centre demo. Buses move along the real OSM paths of
 * routes 8, 50, 52; device outages and SOS calls come from deterministic time windows, so
 * every open screen sees the same state. Replace with the live backend (driver GPS,
 * onboard and station AI cams, SOS server action) once it exists.
 */

export type FleetBus = {
  id: string
  plate: string
  routeRef: string
  routeDisplay: string
  direction: RouteDirection
  driver: string
  phase: number
  speedMs: number
}

export type BusState = {
  bus: FleetBus
  /** Shown position: last known one when GPS is lost. */
  position: LatLng
  along: number
  speedKmh: number
  nextStop: RouteDirection['stops'][number] | null
  load: BusLoad
  gpsLostSince: number | null
  camOfflineSince: number | null
  offRouteMeters: number | null
  offRouteSince: number | null
}

export type StopState = {
  stop: NetStop
  waiting: number
  camOfflineSince: number | null
}

export type SosCall = {
  id: string
  busId: string | null
  plate: string
  routeDisplay: string
  driver: string
  position: LatLng | null
  at: number
  source: 'sim' | 'driver' | 'test'
}

export type Snapshot = {
  now: number
  buses: BusState[]
  stops: StopState[]
  sos: SosCall[]
}

const DRIVERS = [
  'Nguyễn Văn Hùng', 'Trần Minh Tuấn', 'Lê Quốc Bảo', 'Phạm Thanh Sơn', 'Võ Đức Thắng', 'Huỳnh Tấn Phát',
  'Đặng Hoài Nam', 'Bùi Công Danh', 'Đỗ Hữu Lộc', 'Ngô Trường Giang', 'Dương Khánh Duy', 'Lý Gia Huy',
  'Phan Nhật Minh', 'Trương Văn Kiệt',
]

/** Buses per direction (simulated): large network on 08, fewer on 50 and 52. */
const BUSES_PER_DIRECTION: Record<string, number> = { '8': 3, '50': 2, '52': 2 }

const WINDOW_MS = 4 * 60_000
const SOS_WINDOW_MS = 12 * 60_000
const SOS_LOOKBACK = 8

function hash(n: number) {
  let x = n | 0
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b)
  return (x ^ (x >>> 16)) >>> 0
}

export function buildFleet(network: RouteNetwork): FleetBus[] {
  const fleet: FleetBus[] = []
  for (const route of network.routes) {
    const count = BUSES_PER_DIRECTION[route.ref] ?? 2
    route.directions.forEach((direction, d) => {
      for (let k = 0; k < count; k++) {
        const n = fleet.length
        const h = hash(n * 97 + 11)
        fleet.push({
          id: `bus-${route.ref}-${d}-${k}`,
          plate: `51B-${String(100 + (h % 900)).padStart(3, '0')}.${String(10 + (hash(h) % 90))}`,
          routeRef: route.ref,
          routeDisplay: route.display,
          direction,
          driver: DRIVERS[n % DRIVERS.length],
          phase: (k + (h % 100) / 250) / count,
          speedMs: 4.5 + (h % 25) / 10, // 16–25 km/h
        })
      }
    })
  }
  return fleet
}

function pointAt(direction: RouteDirection, along: number): LatLng {
  const { path, pathAlong } = direction
  let lo = 0
  let hi = pathAlong.length - 1
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1
    if (pathAlong[mid] <= along) lo = mid
    else hi = mid
  }
  const span = pathAlong[hi] - pathAlong[lo] || 1
  const t = Math.min(1, Math.max(0, (along - pathAlong[lo]) / span))
  return [path[lo][0] + (path[hi][0] - path[lo][0]) * t, path[lo][1] + (path[hi][1] - path[lo][1]) * t]
}

function alongAt(bus: FleetBus, now: number) {
  const length = bus.direction.pathAlong[bus.direction.pathAlong.length - 1]
  const t = now / 1000
  const seed = hash(bus.id.length * 31 + bus.plate.charCodeAt(4))
  // Stop-and-go: a slow wave on top of the cruise speed.
  const wobble = 120 * Math.sin(t / 75 + (seed % 628) / 100)
  return (((bus.phase * length + bus.speedMs * t + wobble) % length) + length) % length
}

/** Outage start inside the current window for this device, or null when it is online. */
function outage(seed: number, now: number, oneIn: number) {
  const w = Math.floor(now / WINDOW_MS)
  const h = hash(seed * 7919 + w)
  if (h % oneIn !== 0) return null
  const since = w * WINDOW_MS + (hash(h) % 90) * 1000
  return since <= now ? since : null
}

export function busState(bus: FleetBus, index: number, now: number): BusState {
  const along = alongAt(bus, now)
  const gpsLostSince = outage(index * 3 + 1, now, 17)
  const shownAlong = gpsLostSince !== null ? alongAt(bus, gpsLostSince) : along
  let position = pointAt(bus.direction, shownAlong)
  const offRoute = gpsLostSince === null ? outage(index * 5 + 2, now, 23) : null
  let offRouteMeters: number | null = null
  if (offRoute !== null) {
    offRouteMeters = 180 + (hash(index + offRoute) % 220)
    position = [position[0] + offRouteMeters / 111_000, position[1] + offRouteMeters / 140_000]
  }
  const ahead = alongAt(bus, now + 5000)
  const speedKmh = gpsLostSince !== null ? 0 : Math.max(0, Math.round(((ahead - along) / 5) * 3.6))
  return {
    bus,
    position,
    along: shownAlong,
    speedKmh: speedKmh > 60 ? 0 : speedKmh, // wrap-around at the terminal
    nextStop: bus.direction.stops.find((s) => s.alongMeters > shownAlong) ?? null,
    load: simulatedBusLoad(bus.routeRef, bus.id, 0, now),
    gpsLostSince,
    camOfflineSince: outage(index * 11 + 3, now, 13),
    offRouteMeters,
    offRouteSince: offRoute,
  }
}

function simulatedSos(buses: BusState[], now: number): SosCall[] {
  const calls: SosCall[] = []
  const w = Math.floor(now / SOS_WINDOW_MS)
  for (let k = 0; k < SOS_LOOKBACK; k++) {
    const win = w - k
    const h = hash(win * 104729 + 7)
    if (h % 3 !== 0) continue
    const at = win * SOS_WINDOW_MS + (hash(h) % 600) * 1000
    if (at > now) continue
    const idx = hash(h + 1) % buses.length
    const b = buses[idx]
    calls.push({
      id: `SOS-SIM-${win}`,
      busId: b.bus.id,
      plate: b.bus.plate,
      routeDisplay: b.bus.routeDisplay,
      driver: b.bus.driver,
      position: busState(b.bus, idx, at).position,
      at,
      source: 'sim',
    })
  }
  return calls
}

export function buildSnapshot(network: RouteNetwork, fleet: FleetBus[], now: number): Snapshot {
  const buses = fleet.map((bus, i) => busState(bus, i, now))
  const stops = network.stops.map((stop) => ({
    stop,
    waiting: simulatedWaiting(stop.osmId, now),
    camOfflineSince: outage(stop.osmId % 100_000, now, 120),
  }))
  return { now, buses, stops, sos: simulatedSos(buses, now) }
}

/** Next bus heading to a stop on one direction, with its distance in metres. */
export function nextBusFor(snapshot: Snapshot, direction: RouteDirection, stopAlong: number) {
  let best: { state: BusState; meters: number } | null = null
  for (const state of snapshot.buses) {
    if (state.bus.direction !== direction) continue
    const length = direction.pathAlong[direction.pathAlong.length - 1]
    const meters = (stopAlong - state.along + length) % length
    if (!best || meters < best.meters) best = { state, meters }
  }
  return best
}

/* ------------------------------ alerts ------------------------------ */

export type AlertKind = 'sos' | 'gps' | 'cam-bus' | 'cam-stop' | 'off-route' | 'crowded' | 'bus-full'
export type Severity = 'critical' | 'warning' | 'info'
export type Selection = { kind: 'bus' | 'stop' | 'sos'; id: string }

export type Alert = {
  id: string
  kind: AlertKind
  severity: Severity
  title: string
  detail: string
  since: number
  target: Selection
}

export const ALERT_GROUP: Record<AlertKind, 'sos' | 'device' | 'ops'> = {
  sos: 'sos',
  gps: 'device',
  'cam-bus': 'device',
  'cam-stop': 'device',
  'off-route': 'ops',
  crowded: 'ops',
  'bus-full': 'ops',
}

const SEVERITY_RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 }
const MAX_CROWDED_ALERTS = 6

export function buildAlerts(snapshot: Snapshot, openSos: SosCall[]): Alert[] {
  const alerts: Alert[] = []
  for (const call of openSos) {
    alerts.push({
      id: call.id,
      kind: 'sos',
      severity: 'critical',
      title: `SOS · Xe ${call.plate}`,
      detail: `Tuyến ${call.routeDisplay} · ${call.driver}`,
      since: call.at,
      target: { kind: 'sos', id: call.id },
    })
  }
  for (const s of snapshot.buses) {
    const label = `Xe ${s.bus.plate} · Tuyến ${s.bus.routeDisplay}`
    const target: Selection = { kind: 'bus', id: s.bus.id }
    if (s.gpsLostSince !== null)
      alerts.push({ id: `gps-${s.bus.id}`, kind: 'gps', severity: 'warning', title: 'Mất tín hiệu GPS', detail: label, since: s.gpsLostSince, target })
    if (s.camOfflineSince !== null)
      alerts.push({ id: `cam-${s.bus.id}`, kind: 'cam-bus', severity: 'warning', title: 'Mất kết nối Camera trên xe', detail: label, since: s.camOfflineSince, target })
    if (s.offRouteMeters !== null)
      alerts.push({ id: `off-${s.bus.id}`, kind: 'off-route', severity: 'warning', title: `Lệch tuyến ${s.offRouteMeters} m`, detail: label, since: s.offRouteSince ?? snapshot.now, target })
    if (s.load.level === 'full')
      alerts.push({ id: `full-${s.bus.id}`, kind: 'bus-full', severity: 'info', title: 'Xe đã đầy', detail: label, since: snapshot.now, target })
  }
  const crowded: Alert[] = []
  for (const st of snapshot.stops) {
    const target: Selection = { kind: 'stop', id: String(st.stop.osmId) }
    if (st.camOfflineSince !== null)
      alerts.push({ id: `cam-stop-${st.stop.osmId}`, kind: 'cam-stop', severity: 'warning', title: 'Mất kết nối Camera tại trạm', detail: st.stop.name, since: st.camOfflineSince, target })
    if (st.camOfflineSince === null && crowdLevel(st.waiting) === 'high') {
      // Only worth a dispatcher's attention when the next bus cannot take them seated.
      const next = st.stop.services
        .map((sv) => nextBusFor(snapshot, sv.direction, sv.direction.stops[sv.index].alongMeters))
        .find(Boolean)
      if (next && next.state.load.level !== 'seats')
        crowded.push({
          id: `crowd-${st.stop.osmId}`,
          kind: 'crowded',
          severity: 'info',
          title: `Trạm đông: ${st.waiting} người chờ`,
          detail: `${st.stop.name} · xe kế tiếp ${next.state.load.level === 'full' ? 'đã đầy' : 'hết ghế'}`,
          since: snapshot.now,
          target,
        })
    }
  }
  crowded.sort((a, b) => b.title.localeCompare(a.title, 'vi', { numeric: true }))
  alerts.push(...crowded.slice(0, MAX_CROWDED_ALERTS))
  return alerts.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.since - a.since)
}
