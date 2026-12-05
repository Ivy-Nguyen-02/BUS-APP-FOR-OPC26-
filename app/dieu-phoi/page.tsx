import type { Metadata } from 'next'
import { DispatchCenter } from '@/components/dispatch/dispatch-center'

export const metadata: Metadata = {
  title: 'Trung tâm điều phối – SmartBus',
  description: 'Giám sát vị trí xe, mật độ khách trên xe và tại trạm, SOS và tình trạng thiết bị.',
}

// DEMO: no dispatcher login yet; add one before real data is wired in.
export default function DispatchPage() {
  return <DispatchCenter />
}
