'use client'

import { useEffect, useRef } from 'react'
import { Check, X } from 'lucide-react'
import type { Answer, DialogueStage } from '@/lib/boarding-dialogue'
import { cn } from '@/lib/utils'

const HALF = 'relative flex min-h-0 flex-1 flex-col items-center justify-center gap-2 overflow-hidden p-4 [@media(max-height:500px)]:gap-0 [@media(max-height:500px)]:p-2 text-center focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-inset'

/** Two half-screen buttons shown while the voice asks; they work at any moment, and alone when speech does not. */
export function BoardingQuestion({ route, stage, simulated, onAnswer }: { route: string; stage: DialogueStage; simulated: boolean; onAnswer: (answer: Answer) => void }) {
  // A screen reader lands on the question, not on a button hidden behind it.
  const dialog = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement
    dialog.current?.focus()
    return () => {
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])

  return (
    <div
      ref={dialog}
      role="alertdialog"
      aria-modal="true"
      aria-label={`${simulated ? 'Mô phỏng: tuyến' : 'Tuyến'} số ${route} sắp tới trạm. Bạn có lên chuyến này không?`}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col outline-none"
    >
      <button
        type="button"
        onClick={() => onAnswer('yes')}
        aria-label={`Xác nhận lên xe số ${route}`}
        className={cn(HALF, 'bg-a11y-yellow text-foreground focus-visible:ring-foreground')}
      >
        <Check className="size-24 shrink-0 [@media(max-height:500px)]:size-12" strokeWidth={3} aria-hidden="true" />
        <span className="text-4xl font-extrabold leading-tight [@media(max-height:500px)]:text-2xl">XÁC NHẬN</span>
        <span className="text-2xl font-extrabold leading-tight [@media(max-height:500px)]:text-lg">Lên xe số {route}</span>
      </button>
      <p
        role={stage === 'buttons' ? 'alert' : undefined}
        aria-live={stage === 'buttons' ? undefined : 'polite'}
        className={cn('bg-white px-4 py-3 text-center text-2xl font-extrabold text-foreground', stage === 'listening' && 'animate-pulse')}
      >
        {stage === 'listening' ? 'Đang nghe…' : stage === 'asking' ? 'Hãy nghe câu hỏi' : 'Chạm một nửa màn hình'}
        {simulated && ' · Mô phỏng'}
      </p>
      <button
        type="button"
        onClick={() => onAnswer('no')}
        aria-label={`Hủy, bỏ qua xe số ${route}`}
        className={cn(HALF, 'bg-foreground text-white focus-visible:ring-white')}
      >
        <X className="size-24 shrink-0 [@media(max-height:500px)]:size-12" strokeWidth={3} aria-hidden="true" />
        <span className="text-4xl font-extrabold leading-tight [@media(max-height:500px)]:text-2xl">HỦY / BỎ QUA</span>
        <span className="text-2xl font-extrabold leading-tight [@media(max-height:500px)]:text-lg">Chờ chuyến sau</span>
      </button>
    </div>
  )
}
