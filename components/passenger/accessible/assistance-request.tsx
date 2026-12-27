'use client'

import { useEffect, type RefObject } from 'react'
import { CheckCircle2, HandHelping, Loader2, X } from 'lucide-react'
import { useAssistanceRequest } from '@/lib/persistent-store'
import { speak } from '@/lib/speech'
import { helpDetail, helpTitle, useAssistance, withdrawRequest, type HelpControls, type Pickup } from '@/lib/use-assistance'
import { cn } from '@/lib/utils'

const api = (path: string, init?: RequestInit) => fetch(path, init)

type Props = {
  /** Null while the rider is not waiting for a bus. */
  pickup: Pickup | null
  /** Something to tell the rider once the voice is free. */
  onNews: (text: string) => void
  controls: RefObject<HelpControls | null>
}

/** Shows whether a driver has been asked to help the rider board. It is asked by itself; the rider can call it off. */
export function AssistanceRequest({ pickup, onNews, controls }: Props) {
  const stored = useAssistanceRequest()
  const [request] = stored
  const { active, asking, status, error, ask, cancel } = useAssistance({ pickup, stored, api, speak, onNews })

  useEffect(() => {
    controls.current = pickup ? { ask, cancel: (quiet) => void cancel(quiet) } : null
    return () => {
      controls.current = null
    }
  })

  // Closing the page ends the trip too.
  useEffect(() => {
    if (!request) return
    const leave = () => void withdrawRequest(api, request, 1)
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [request])

  if (!pickup) return null
  if (!active && !asking) {
    return (
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={() => ask()}
          className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-a11y-orange p-4 text-left text-foreground focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
        >
          <HandHelping className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          <span className="text-2xl font-extrabold leading-tight">Nhờ tài xế hỗ trợ lên xe</span>
        </button>
        {error && (
          <p role="alert" className="text-lg font-bold text-red-700">
            {error}
          </p>
        )}
      </div>
    )
  }

  const acknowledged = active && status === 'acknowledged'
  return (
    <div
      role="status"
      className={cn(
        'flex items-center gap-4 rounded-3xl border-4 border-foreground p-4',
        acknowledged ? 'bg-a11y-green text-white' : 'bg-a11y-yellow text-foreground',
      )}
    >
      {acknowledged ? (
        <CheckCircle2 className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
      ) : asking ? (
        <Loader2 className="size-12 shrink-0 animate-spin" aria-hidden="true" />
      ) : (
        <HandHelping className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
      )}
      <p className="flex-1 text-xl font-extrabold leading-tight">
        {helpTitle(asking, acknowledged)}
        {active && <span className="mt-1 block text-base font-bold">{helpDetail(request!.stopName, acknowledged)}</span>}
      </p>
      {active && (
        <button
          type="button"
          onClick={() => void cancel()}
          aria-label="Huỷ yêu cầu hỗ trợ"
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl border-4 border-current"
        >
          <X className="size-8" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
