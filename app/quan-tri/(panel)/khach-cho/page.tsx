import type { Metadata } from 'next'
import { WaitingStations } from '@/components/admin/waiting-stations'
import { requireAdmin } from '@/lib/admin-auth'
import { getStationsWaiting } from '@/lib/server/boarding'

export const metadata: Metadata = { title: 'Khách khiếm thị đang chờ – SmartBus' }

export default async function WaitingPage() {
  await requireAdmin()
  return <WaitingStations initial={await getStationsWaiting()} />
}
