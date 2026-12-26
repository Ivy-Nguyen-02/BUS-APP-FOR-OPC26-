'use client'

import { useEffect } from 'react'
import { MessagePage } from '@/components/message-page'

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => console.error(error), [error])
  return (
    <MessagePage title="Trang này đang gặp trục trặc" text="Có thể do mất mạng. Bạn kiểm tra kết nối rồi thử lại nhé.">
      <button type="button" onClick={() => retry()} className="h-12 rounded-xl bg-passenger font-semibold text-passenger-foreground hover:bg-passenger/90">
        Thử lại
      </button>
    </MessagePage>
  )
}
