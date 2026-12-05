import { ROUTE_08_STOPS } from '@/lib/bus-data'
import { hashPassword, sha256 } from '@/lib/auth/password'
import type { Db } from './index'
import { admins, cameras, drivers, passengers, routeStops, routes, stops, vehicles } from './schema'

/** Reference data: routes, stops and the published schedule. Safe to load anywhere. */
const ROUTES: (typeof routes.$inferInsert)[] = [
  { number: '08', name: 'Bến xe Quận 8 – ĐH Quốc gia', operator: 'HTX Quyết Thắng', firstDeparture: '04:40', lastDeparture: '20:30', headwayMinMinutes: 8, headwayMaxMinutes: 12, fareVnd: 7000 },
  { number: '10', name: 'ĐH Quốc gia – Bến xe Miền Tây', operator: 'HTX 19/5', firstDeparture: '05:00', lastDeparture: '19:00', headwayMinMinutes: 10, headwayMaxMinutes: 15, fareVnd: 7000 },
  { number: '19', name: 'Bến Thành – KCX Linh Trung – ĐH Quốc gia', operator: 'Cty Xe khách Sài Gòn', firstDeparture: '05:00', lastDeparture: '19:00', headwayMinMinutes: 6, headwayMaxMinutes: 10, fareVnd: 7000 },
  { number: '33', name: 'Bến xe An Sương – ĐH Quốc gia', operator: 'HTX Quyết Thắng', firstDeparture: '05:00', lastDeparture: '20:00', headwayMinMinutes: 10, headwayMaxMinutes: 15, fareVnd: 7000 },
  { number: '38', name: 'KDC Tân Quy Đông – Chợ Đầm Sen', operator: 'HTX 19/5', firstDeparture: '05:15', lastDeparture: '19:00', headwayMinMinutes: 15, headwayMaxMinutes: 20, fareVnd: 6000 },
  { number: '56', name: 'Chợ Lớn – ĐH Giao thông Vận tải', operator: 'Cty Xe khách Sài Gòn', firstDeparture: '05:00', lastDeparture: '19:00', headwayMinMinutes: 12, headwayMaxMinutes: 15, fareVnd: 6000 },
  { number: '93', name: 'Bến Thành – ĐH Nông Lâm', operator: 'HTX Quyết Thắng', firstDeparture: '05:00', lastDeparture: '19:15', headwayMinMinutes: 8, headwayMaxMinutes: 12, fareVnd: 7000 },
  { number: '150', name: 'Chợ Lớn – Ngã 3 Tân Vạn', operator: 'Cty Xe khách Sài Gòn', firstDeparture: '04:30', lastDeparture: '20:00', headwayMinMinutes: 6, headwayMaxMinutes: 12, fareVnd: 7000 },
]

const STREETS: Record<string, string> = {
  'bach-khoa': '268 Lý Thường Kiệt',
}

const STOPS: (typeof stops.$inferInsert)[] = [
  ...ROUTE_08_STOPS.map((s) => ({ id: s.id, name: s.name, street: STREETS[s.id] ?? null, lat: s.position[0], lng: s.position[1] })),
  { id: 'phu-tho', name: 'Nhà thi đấu Phú Thọ', street: '1 Lữ Gia', lat: 10.7676, lng: 106.6587 },
  { id: 'trung-vuong', name: 'Bệnh viện Trưng Vương', street: '266 Lý Thường Kiệt', lat: 10.7745, lng: 106.6604 },
]

const ROUTE_STOPS: (typeof routeStops.$inferInsert)[] = ROUTE_08_STOPS.map((s, i) => ({
  routeNumber: '08',
  stopId: s.id,
  sequence: i,
}))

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
 * Every stop gets one station camera (STATION_<STOP_ID>); ĐH Bách Khoa keeps
 * STATION_BKHCMC_01, the id hard-coded in bus_ai_core/main_station_ai.py.
 */
export const DEMO_CAMERAS: { id: string; kind: 'bus' | 'station'; vehicleId?: string; stopId?: string }[] = [
  { id: 'BUS_01', kind: 'bus', vehicleId: 'BUS_01' },
  { id: 'BUS_02', kind: 'bus', vehicleId: 'BUS_02' },
  { id: 'DEMO_BUS', kind: 'bus', vehicleId: 'DEMO_BUS' },
  ...STOPS.map((s) => ({
    id: s.id === 'bach-khoa' ? 'STATION_BKHCMC_01' : `STATION_${s.id.toUpperCase().replaceAll('-', '_')}`,
    kind: 'station' as const,
    stopId: s.id,
  })),
]

/** Demo rider (no CCCD linked yet, so the linking flow can be shown) and back-office account. */
export const DEMO_PASSENGER = { phone: '0900000001', password: 'oisp2026', fullName: 'Nguyễn Văn An' }
export const DEMO_ADMIN = { username: 'admin', password: 'oisp2026', displayName: 'Quản trị SmartBus' }

export function demoCameraKey(cameraId: string) {
  return `dev-key-${cameraId}`
}

export async function seedReferenceData(db: Db) {
  await db.insert(routes).values(ROUTES).onConflictDoNothing()
  await db.insert(stops).values(STOPS).onConflictDoNothing()
  await db.insert(routeStops).values(ROUTE_STOPS).onConflictDoNothing()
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
    .values(DEMO_CAMERAS.map((c) => ({ ...c, keyHash: sha256(demoCameraKey(c.id)) })))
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
