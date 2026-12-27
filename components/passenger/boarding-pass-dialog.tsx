'use client'

import { useEffect, useRef } from 'react'
import { BusFront, ShieldAlert, X } from 'lucide-react'
import type { BoardingPass } from '@/lib/boarding-pass'
import { cn } from '@/lib/utils'
import { PassCard } from './account/pass-card'

type Props = { pass: BoardingPass; route: string; onClose: () => void; /** Large buttons for visually impaired riders. */ large?: boolean }

/** The rider's QR code over the whole screen, ready for the scanner as they step onto the bus. */
export function BoardingPassDialog({ pass, route, onClose, large }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current
    if (el && !el.open) el.showModal()
    return () => el?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label={`Mã QR để lên xe ${route}`}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-passenger p-0 text-passenger-foreground"
    >
      <div className="flex min-h-full flex-col items-center justify-center gap-4 px-4 py-5">
        <p className="flex items-center gap-2 text-xl font-extrabold">
          <BusFront className="size-6 shrink-0" aria-hidden="true" />
          Lên xe {route}
        </p>
        <PassCard pass={pass} />
        {!pass.sample && <p className="flex max-w-sm gap-2 text-xs text-passenger-foreground/90">
          <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
          Mã này chứa thông tin trên CCCD của bạn. Không chụp màn hình hay gửi cho người khác.
        </p>}
        <button
          type="button"
          onClick={onClose}
          className={cn(
            'flex w-full max-w-sm items-center justify-center gap-2 rounded-2xl bg-white font-bold text-passenger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/60',
            large ? 'min-h-20 text-2xl' : 'min-h-14 text-base',
          )}
        >
          <X className={large ? 'size-8' : 'size-5'} strokeWidth={3} aria-hidden="true" />
          Đóng mã QR
        </button>
      </div>
    </dialog>
  )
}
