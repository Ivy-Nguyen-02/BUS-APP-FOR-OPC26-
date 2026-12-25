import type { Metadata } from 'next'
import { StationBoard } from '@/components/station/station-board'

export const metadata: Metadata = {
  title: 'Bảng điện tử trạm – SmartBus',
  description: 'Bảng điện tử tại trạm: vị trí xe buýt, thông báo xe đến và xác nhận lên xe.',
}

/** The board is installed at one station; choose it with ?tram=<mã trạm>, e.g. /tram?tram=thu-duc. */
export default async function StationPage({ searchParams }: { searchParams: Promise<{ tram?: string }> }) {
  const { tram } = await searchParams
  return <StationBoard stationId={typeof tram === 'string' ? tram : undefined} />
}
