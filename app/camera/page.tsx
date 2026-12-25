import type { Metadata } from 'next'
import { connection } from 'next/server'
import { CameraStation } from '@/components/camera/camera-station'
import { listCameras } from '@/lib/server/cameras'

export const metadata: Metadata = {
  title: 'Camera AI – SmartBus',
  description: 'Biến điện thoại hoặc laptop thành camera AI đếm người trên xe buýt và tại trạm.',
}

export default async function CameraPage() {
  await connection()
  const cameras = await listCameras()
  return <CameraStation cameras={cameras} />
}
