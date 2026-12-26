'use client'

import { useEffect, useRef } from 'react'
import { ArrowLeft, Volume2 } from 'lucide-react'

type Props = {
  title: string
  onBack: () => void
  onRepeat: () => void
  backLabel?: string
}

export function BackBar({ title, onBack, onRepeat, backLabel = 'Quay lại màn hình chính' }: Props) {
  // Put a screen reader on the new screen's title instead of leaving it on a button that is gone.
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <div className="mb-4 flex items-center gap-3">
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
        className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-foreground text-white focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
      >
        <ArrowLeft className="size-9" strokeWidth={2.6} aria-hidden="true" />
      </button>
      <h1 ref={heading} tabIndex={-1} className="flex-1 text-3xl font-extrabold leading-tight outline-none">
        {title}
      </h1>
      <button
        type="button"
        onClick={onRepeat}
        aria-label="Nghe lại"
        className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-a11y-purple text-white focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-a11y-purple/40"
      >
        <Volume2 className="size-9" strokeWidth={2.4} aria-hidden="true" />
      </button>
    </div>
  )
}
