import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { BusCamera } from '@/components/driver/bus-camera'
import { getDriverSession } from '@/lib/driver-auth'

export const metadata: Metadata = {
  title: 'Camera AI trên xe – SmartBus',
  description: 'Dùng thiết bị này làm camera AI đếm khách trên xe của bạn.',
}

export default async function DriverCameraPage({ searchParams }: PageProps<'/tai-xe/camera'>) {
  const driver = await getDriverSession()
  if (!driver) redirect('/dang-nhap?next=/tai-xe/camera')
  // From a button that already says "use this device": no second tap needed.
  const { bat } = await searchParams
  return (
    <BusCamera
      camera={{ id: driver.vehicleId, kind: 'bus', label: `Xe ${driver.vehicle} · tuyến ${driver.route}` }}
      autoStart={bat === '1'}
    />
  )
}
