import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ShiftCenter } from '@/components/driver/shift-center'
import { getDriverSession } from '@/lib/driver-auth'

export const metadata: Metadata = {
  title: 'Ca làm việc – SmartBus',
  description: 'Xác nhận bắt đầu, kết thúc ca và xem lịch sử chạy của tài xế.',
}

export default async function DriverShiftPage() {
  const driver = await getDriverSession()
  if (!driver) redirect('/dang-nhap?next=/tai-xe/ca-lam-viec')
  return <ShiftCenter driver={driver} />
}
