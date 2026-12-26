'use server'

import { randomBytes } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { getDb } from '@/lib/db'
import { assistanceRequests, driverReports } from '@/lib/db/schema'
import { clearDriverSession, getDriverSession } from '@/lib/driver-auth'

export async function logoutDriver() {
  await clearDriverSession()
  redirect('/dang-nhap?next=/tai-xe')
}

// position is null when the device has no GPS fix: an SOS must still go out.
export async function sendSosAlert(position: [number, number] | null) {
  const driver = await getDriverSession()
  if (!driver) return { ok: false as const, error: 'Phiên đăng nhập đã hết hạn.' }

  const lat = position?.[0] ?? null
  const lng = position?.[1] ?? null
  if (
    lat !== null &&
    lng !== null &&
    (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
  ) {
    return { ok: false as const, error: 'Tọa độ không hợp lệ.' }
  }

  const ticket = `SOS-${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString('hex').toUpperCase()}`
  const [report] = await getDb()
    .insert(driverReports)
    .values({ ticket, kind: 'sos', driverId: driver.id, vehicleId: driver.vehicleId, lat, lng })
    .returning({ createdAt: driverReports.createdAt })
  return {
    ok: true as const,
    ticket,
    sentAt: report.createdAt.toISOString(),
    driver: driver.displayName,
    route: driver.route,
    vehicle: driver.vehicle,
  }
}

/** The driver confirms they have seen a boarding-help request on their route. */
export async function acknowledgeAssistance(requestId: number) {
  const driver = await getDriverSession()
  if (!driver) return { ok: false as const, error: 'Phiên đăng nhập đã hết hạn.' }
  if (!Number.isInteger(requestId)) return { ok: false as const, error: 'Yêu cầu không hợp lệ.' }

  const updated = await getDb()
    .update(assistanceRequests)
    .set({ status: 'acknowledged', acknowledgedBy: driver.id, acknowledgedAt: new Date() })
    .where(
      and(
        eq(assistanceRequests.id, requestId),
        eq(assistanceRequests.routeNumber, driver.route),
        inArray(assistanceRequests.status, ['pending', 'acknowledged']),
      ),
    )
    .returning({ id: assistanceRequests.id })
  if (updated.length === 0) return { ok: false as const, error: 'Yêu cầu không còn hiệu lực.' }
  return { ok: true as const }
}
