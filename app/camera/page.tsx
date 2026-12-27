import type { Metadata } from 'next'
import { connection } from 'next/server'
import { StationCamera } from '@/components/camera/station-camera'
import { listCameras } from '@/lib/server/cameras'

export const metadata: Metadata = {
  title: 'Camera AI – SmartBus',
  description: 'Biến điện thoại hoặc laptop thành camera AI đếm người trên xe buýt và tại trạm.',
}

export default async function CameraPage() {
  await connection()
  // Sample cameras can be picked by hand on a developer's machine only; other devices need a setup link.
  const samples = process.env.NODE_ENV === 'development' ? await listCameras() : []
  return <StationCamera samples={samples} />
}
