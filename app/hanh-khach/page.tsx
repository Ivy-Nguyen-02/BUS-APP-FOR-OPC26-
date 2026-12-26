import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { connection } from 'next/server'
import { PassengerApp } from '@/components/passenger/passenger-app'
import { getPassengerSession } from '@/lib/passenger-auth'
import { getRoutes } from '@/lib/server/routes'
import { hasTraffic } from '@/lib/server/traffic'

export const metadata: Metadata = {
  title: 'Hành khách – SmartBus',
  description: 'Tra cứu tuyến, tìm đường, xem xe sắp đến và chế độ hỗ trợ người khiếm thị.',
}

const TABS = ['explore', 'plan', 'routes', 'favorites'] as const
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)

/** Links that open it on something: ?tab=plan&den=<nơi đến>, ?tab=routes, ?tram=<id trạm>, ?tram=<id trạm>&xe=<tuyến.chiều>. */
export default async function PassengerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // Read routes from the database on each request, not once at build time.
  await connection()
  const params = await searchParams
  const tab = TABS.find((t) => t === one(params.tab))
  const stationId = one(params.tram)
  const lineKey = one(params.xe)
  const [routes, passenger, cookie] = await Promise.all([getRoutes(), getPassengerSession(), cookies()])
  return (
    <PassengerApp
      routes={routes}
      name={passenger?.fullName ?? null}
      hasTraffic={hasTraffic()}
      a11yAtStart={cookie.get('smartbus_a11y')?.value === '1'}
      start={{ tab, destination: one(params.den)?.slice(0, 120), stopId: stationId, tracking: stationId && lineKey ? { stationId, lineKey } : undefined }}
    />
  )
}
