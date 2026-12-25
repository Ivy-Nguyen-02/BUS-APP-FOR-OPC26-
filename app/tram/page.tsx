import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { StationBoard } from '@/components/station/station-board'
import { getStationData } from '@/lib/server/stations'

export const metadata: Metadata = {
  title: 'Bảng điện tử trạm – SmartBus',
  description: 'Bảng điện tử tại trạm: vị trí xe buýt, thông báo xe đến và xác nhận lên xe.',
}

const DEFAULT_STOP_ID = 'bach-khoa'

/** The board is installed at one stop; choose it with ?tram=<id trạm trong data/bus/stops.csv>, e.g. /tram?tram=bay-hien. */
export default async function StationPage({ searchParams }: { searchParams: Promise<{ tram?: string | string[] }> }) {
  // Read the stop and its routes from the database on each request, not once at build time.
  await connection()
  const { tram } = await searchParams
  const station = await getStationData(typeof tram === 'string' && tram ? tram : DEFAULT_STOP_ID)
  if (!station) notFound()
  return <StationBoard station={station} />
}
