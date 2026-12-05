import { hashPassword, sha256 } from '@/lib/auth/password'
import { loadBusData, syncBusData, type BusData } from './bus-data'
import type { Db } from './index'
import { admins, cameras, drivers, passengers, vehicles } from './schema'

/** Demo fleet, accounts and camera keys. Only loaded outside production unless SMARTBUS_SEED_DEMO=1. */
// Capacities match bus_db in bus_ai_core/main_onboard_ai.py.
const VEHICLES: (typeof vehicles.$inferInsert)[] = [
  { id: 'BUS_01', plate: '51B-12345', routeNumber: '08', seats: 30, standing: 20 },
  { id: 'BUS_02', plate: '51B-67890', routeNumber: '08', seats: 25, standing: 15 },
  // Tiny bus for live demos with a webcam: 3 people make it crowded, 5 overload it.
  { id: 'DEMO_BUS', plate: '51B-DEMO', routeNumber: '08', seats: 2, standing: 2 },
]

export const DEMO_DRIVERS = [
  { username: 'busapp', password: 'oisp2026', displayName: 'Tài xế OPCD', vehicleId: 'BUS_01' },
  { username: 'taixe2', password: 'oisp2026', displayName: 'Tài xế Tuyến 08 – Xe 2', vehicleId: 'BUS_02' },
  { username: 'demo', password: 'oisp2026', displayName: 'Tài xế xe demo', vehicleId: 'DEMO_BUS' },
]

/**
 * Demo camera keys follow `dev-key-<camera id>`, which is what the bus_ai_core
 * scripts and scripts/simulate-cameras.ts use when no key is configured.
 * Every stop of the demo route gets one station camera (STATION_<STOP_ID>); ĐH Bách Khoa keeps
 * STATION_BKHCMC_01, the id hard-coded in bus_ai_core/main_station_ai.py.
 */
export type DemoCamera = { id: string; kind: 'bus' | 'station'; vehicleId?: string; stopId?: string }

/** The route the demo buses run on; every stop of its lượt đi gets a station camera. */
export const DEMO_ROUTE = '08'

export function demoCameras(data: BusData = loadBusData().data): DemoCamera[] {
  const route = data.routes.find((r) => r.number === DEMO_ROUTE)
  // Lượt đi only: that is the direction the simulated buses drive.
  const stopIds = [...new Set(route?.directions[0]?.stops ?? [])]
  return [
    { id: 'BUS_01', kind: 'bus', vehicleId: 'BUS_01' },
    { id: 'BUS_02', kind: 'bus', vehicleId: 'BUS_02' },
    { id: 'DEMO_BUS', kind: 'bus', vehicleId: 'DEMO_BUS' },
    ...stopIds.map((stopId) => ({
      id: stopId === 'bach-khoa' ? 'STATION_BKHCMC_01' : `STATION_${stopId.toUpperCase().replaceAll('-', '_')}`,
      kind: 'station' as const,
      stopId,
    })),
  ]
}

/** Demo rider (no CCCD linked yet, so the linking flow can be shown) and back-office account. */
export const DEMO_PASSENGER = { phone: '0900000001', password: 'oisp2026', fullName: 'Nguyễn Văn An' }
export const DEMO_ADMIN = { username: 'admin', password: 'oisp2026', displayName: 'Quản trị SmartBus' }

export function demoCameraKey(cameraId: string) {
  return `dev-key-${cameraId}`
}

/** Load data/bus/ (routes, stops, directions, shapes) into the database. Runs on every start. */
export async function seedReferenceData(db: Db) {
  const { data, errors } = loadBusData()
  if (errors.length) throw new Error(`data/bus/ có lỗi (chạy pnpm bus:check để xem):\n  ${errors.join('\n  ')}`)
  const t = Date.now()
  if (await syncBusData(db, data)) {
    console.info(`[db] data/bus → database: ${data.routes.length} tuyến, ${data.stops.length} trạm (${Date.now() - t} ms)`)
  }
  return data
}

export async function seedDemoData(db: Db) {
  await db.insert(vehicles).values(VEHICLES).onConflictDoNothing()
  for (const d of DEMO_DRIVERS) {
    await db
      .insert(drivers)
      .values({ username: d.username, displayName: d.displayName, vehicleId: d.vehicleId, passwordHash: await hashPassword(d.password) })
      .onConflictDoNothing()
  }
  await db
    .insert(cameras)
    .values(demoCameras().map((c) => ({ ...c, keyHash: sha256(demoCameraKey(c.id)) })))
    .onConflictDoNothing()
  await db
    .insert(passengers)
    .values({ phone: DEMO_PASSENGER.phone, fullName: DEMO_PASSENGER.fullName, passwordHash: await hashPassword(DEMO_PASSENGER.password) })
    .onConflictDoNothing()
  await db
    .insert(admins)
    .values({ username: DEMO_ADMIN.username, displayName: DEMO_ADMIN.displayName, passwordHash: await hashPassword(DEMO_ADMIN.password) })
    .onConflictDoNothing()
}

export function shouldSeedDemo() {
  return process.env.NODE_ENV !== 'production' || process.env.SMARTBUS_SEED_DEMO === '1'
}
