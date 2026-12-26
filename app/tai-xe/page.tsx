import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { DriverDashboard } from '@/components/driver/driver-dashboard'
import { ROUTE_08_SEGMENTS, ROUTE_08_STOPS } from '@/lib/bus-data'
import { getDriverSession } from '@/lib/driver-auth'
import { getRouteDirections } from '@/lib/server/routes'
import type { SimRoute } from '@/lib/use-trip-simulation'

export const metadata: Metadata = {
  title: 'Bảng điều khiển tài xế – SmartBus',
  description: 'Lộ trình thông minh, giao thông thời gian thực, Camera AI đếm khách và báo động khẩn cấp.',
}

export default async function DriverPage() {
  const driver = await getDriverSession()
  if (!driver) redirect('/dang-nhap?next=/tai-xe')
  // The bus drives lượt đi of its own route, as stored from data/bus/.
  const [outbound] = await getRouteDirections(driver.route)
  const route: SimRoute =
    outbound && outbound.stops.length >= 2
      ? { stops: outbound.stops.map((s) => ({ id: s.id, name: s.name, position: [s.lat, s.lng] })), shape: outbound.shape }
      : { stops: ROUTE_08_STOPS, shape: ROUTE_08_SEGMENTS.flat() }
  return <DriverDashboard driver={driver} route={route} />
}
