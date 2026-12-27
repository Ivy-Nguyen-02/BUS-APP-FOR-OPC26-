'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { Camera, CameraOff, Check, Eye, Loader2, TriangleAlert, UsersRound } from 'lucide-react'
import { acknowledgeAssistance } from '@/app/tai-xe/actions'
import { CROWD_LABEL } from '@/lib/crowd'
import type { AssistanceRequestView, LiveVehicle } from '@/lib/live-types'
import { OFFLINE, tryAction } from '@/lib/try-action'
import { cn } from '@/lib/utils'

const LOAD_TONE = {
  low: 'bg-emerald-600 text-white',
  medium: 'bg-emerald-600 text-white',
  high: 'bg-amber-400 text-amber-950',
  overload: 'bg-red-600 text-white',
} as const

function minutesAgo(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  return minutes === 0 ? 'vừa xong' : `${minutes} phút trước`
}

function OnboardLoad({ vehicle }: { vehicle: LiveVehicle | undefined }) {
  if (!vehicle) {
    return (
      <div className="flex flex-col gap-3 rounded-2xl border bg-white p-4 text-sm text-muted-foreground">
        <p className="flex items-center gap-3">
          <CameraOff className="size-6 shrink-0" aria-hidden="true" />
          Camera trên xe chưa gửi dữ liệu.
        </p>
        <Link
          href="/tai-xe/camera?bat=1"
          className="flex h-12 items-center justify-center gap-2 rounded-xl border border-driver/30 bg-white text-sm font-semibold text-driver hover:bg-driver-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-driver focus-visible:ring-offset-2"
        >
          <Camera className="size-5" aria-hidden="true" />
          Dùng thiết bị này làm camera
        </Link>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <div className={cn('flex items-center gap-4 rounded-2xl p-4', LOAD_TONE[vehicle.level])} aria-live="polite">
        <UsersRound className="size-10 shrink-0" strokeWidth={2.2} aria-hidden="true" />
        <div className="leading-tight">
          <p className="text-sm font-semibold">Khách trên xe · {CROWD_LABEL[vehicle.level]}</p>
          <p className="text-3xl font-extrabold tabular-nums">
            {vehicle.passengers}
            <span className="text-base font-semibold opacity-80"> / {vehicle.capacity} chỗ</span>
          </p>
        </div>
      </div>
      {vehicle.level === 'overload' && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-red-100 px-4 py-3 text-sm font-bold text-red-900">
          <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />
          Xe quá tải: không đón thêm khách cho đến khi có người xuống.
        </p>
      )}
      {vehicle.cameraBlocked && (
        <p role="alert" className="flex items-center gap-2 rounded-xl bg-amber-100 px-4 py-3 text-sm font-bold text-amber-900">
          <CameraOff className="size-5 shrink-0" aria-hidden="true" />
          Camera trên xe đang bị che. Số khách có thể không chính xác.
        </p>
      )}
    </div>
  )
}

/** Vibrates when a rider asks for help, because the driver is not looking at the screen. */
export function useAssistanceAlert(requests: AssistanceRequestView[]) {
  const known = useRef(new Set<number>())
  useEffect(() => {
    const fresh = requests.filter((r) => r.status === 'pending' && !known.current.has(r.id))
    for (const r of fresh) known.current.add(r.id)
    if (fresh.length > 0 && 'vibrate' in navigator) navigator.vibrate([300, 150, 300])
  }, [requests])
}

export function AssistanceList({ requests }: { requests: AssistanceRequestView[] }) {
  const [pending, startTransition] = useTransition()
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  // The box itself stays, so that a screen reader hears of the first request too.
  if (requests.length === 0) return <div role="status" />

  function acknowledge(id: number) {
    setBusyId(id)
    setError(null)
    startTransition(async () => {
      const res = await tryAction(() => acknowledgeAssistance(id), { ok: false, error: OFFLINE })
      setBusyId(null)
      if (!res.ok) setError(res.error)
    })
  }

  return (
    <section role="status" aria-label="Hành khách khiếm thị cần hỗ trợ lên xe" className="overflow-hidden rounded-2xl border-2 border-orange-400 bg-white">
      <h2 className="flex items-center gap-2 bg-orange-100 px-4 py-2 text-sm font-bold text-orange-900">
        <Eye className="size-4" aria-hidden="true" />
        Hành khách khiếm thị cần hỗ trợ lên xe
      </h2>
      <ul className="divide-y">
        {requests.map((r) => (
          <li key={r.id} className="flex items-center gap-3 px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-snug">{r.stopName}</p>
              <p className="text-xs text-muted-foreground">Gửi {minutesAgo(r.createdAt)}</p>
            </div>
            {r.status === 'acknowledged' ? (
              <span className="flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-sm font-bold text-emerald-700">
                <Check className="size-4" aria-hidden="true" />
                Đã nhận
              </span>
            ) : (
              <button
                type="button"
                onClick={() => acknowledge(r.id)}
                disabled={pending}
                className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-2 text-sm font-bold text-white disabled:opacity-70"
              >
                {busyId === r.id ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
                Xác nhận
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="border-t px-4 py-2 text-sm font-semibold text-red-700">{error}</p>}
    </section>
  )
}

export function LivePanel({ vehicle }: { vehicle: LiveVehicle | undefined }) {
  return <OnboardLoad vehicle={vehicle} />
}
