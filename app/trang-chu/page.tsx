import type { Metadata } from 'next'
import { HomeScreen } from '@/components/home/home-screen'
import { getPassengerSession } from '@/lib/passenger-auth'

export const metadata: Metadata = {
  title: 'Trang chủ – SmartBus',
  description: 'Xe sắp đến trạm gần bạn, tìm đường, tra cứu tuyến và mã QR đi xe.',
}

export default async function HomePage() {
  const passenger = await getPassengerSession()
  return <HomeScreen name={passenger?.fullName ?? null} />
}
