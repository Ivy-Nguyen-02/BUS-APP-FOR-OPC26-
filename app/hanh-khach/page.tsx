import type { Metadata } from 'next'
import { connection } from 'next/server'
import { PassengerApp } from '@/components/passenger/passenger-app'
import { getRoutes } from '@/lib/server/routes'

export const metadata: Metadata = {
  title: 'Hành khách – SmartBus',
  description: 'Tra cứu tuyến, tìm đường, xem xe sắp đến và chế độ hỗ trợ người khiếm thị.',
}

export default async function PassengerPage() {
  // Read routes from the database on each request, not once at build time.
  await connection()
  const routes = await getRoutes()
  return <PassengerApp routes={routes} />
}
