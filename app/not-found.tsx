import type { Metadata } from 'next'
import { MessagePage } from '@/components/message-page'

export const metadata: Metadata = { title: 'Không tìm thấy trang – SmartBus' }

export default function NotFound() {
  return <MessagePage title="Không tìm thấy trang này" text="Đường dẫn có thể đã đổi, hoặc trạm xe buýt này không có trong hệ thống." />
}
