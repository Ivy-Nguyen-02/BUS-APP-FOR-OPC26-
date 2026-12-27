'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BusFront, CalendarClock, Camera, LogOut, Satellite, UserRound } from 'lucide-react'
import { logoutDriver } from '@/app/tai-xe/actions'
import { useDriverShifts } from '@/lib/driver-shift'
import type { GpsStatus } from '@/lib/use-geolocation'
import { cn } from '@/lib/utils'

function ShiftShortcut() {
  const { current } = useDriverShifts()
  const status = current ? 'Đang trong ca' : 'Chưa vào ca'
  return (
    <Link
      href="/tai-xe/ca-lam-viec"
      title={`Ca làm việc & lịch sử chạy · ${status}`}
      className="relative flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold hover:bg-muted"
    >
      <CalendarClock className="size-4.5 text-driver" aria-hidden="true" />
      <span className="hidden md:inline">Ca làm việc</span>
      <span className="sr-only md:hidden">Ca làm việc</span>
      <span
        className={cn('absolute right-1 top-1 size-2.5 rounded-full ring-2 ring-white', current ? 'bg-emerald-500' : 'bg-slate-300')}
        aria-hidden="true"
      />
      <span className="sr-only">: {status}</span>
    </Link>
  )
}

function LiveClock() {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  const text = now
    ? now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
    : '--:--:--'
  return (
    <span className="font-mono text-xl font-bold tabular-nums tracking-tight sm:text-2xl" suppressHydrationWarning>
      {text}
    </span>
  )
}

type PillTone = 'ok' | 'warn' | 'bad'

const PILL_TONE: Record<PillTone, { box: string; dot: string }> = {
  ok: { box: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  warn: { box: 'bg-amber-50 text-amber-800', dot: 'bg-amber-500' },
  bad: { box: 'bg-red-50 text-red-700', dot: 'bg-red-500' },
}

function ConnectionPill({
  icon: Icon,
  label,
  tone = 'ok',
  detail = 'kết nối ổn định',
}: {
  icon: typeof Satellite
  label: string
  tone?: PillTone
  detail?: string
}) {
  const t = PILL_TONE[tone]
  return (
    <span className={cn('flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold', t.box)} title={`${label}: ${detail}`}>
      <span className="relative flex size-2.5">
        {tone === 'ok' && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60', t.dot)} />}
        <span className={cn('relative inline-flex size-2.5 rounded-full', t.dot)} />
      </span>
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
      <span className="sr-only">: {detail}</span>
    </span>
  )
}

function gpsPill(status: GpsStatus, stale: boolean, accuracy: number | null): { tone: PillTone; detail: string } {
  if (status === 'active' && stale) return { tone: 'warn', detail: 'tín hiệu gián đoạn' }
  if (status === 'active') return { tone: 'ok', detail: accuracy !== null ? `sai số ±${Math.round(accuracy)} m` : 'đang nhận tín hiệu' }
  if (status === 'pending') return { tone: 'warn', detail: 'đang lấy vị trí' }
  return { tone: 'bad', detail: 'không có tín hiệu' }
}

type Props = {
  route: string
  vehicle: string
  driverName: string
  gpsStatus: GpsStatus
  gpsStale: boolean
  gpsAccuracy: number | null
  /** The camera on this bus is sending counts. */
  cameraLive: boolean
}

export function StatusBar({ route, vehicle, driverName, gpsStatus, gpsStale, gpsAccuracy, cameraLive }: Props) {
  const gps = gpsPill(gpsStatus, gpsStale, gpsAccuracy)
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-white px-3 py-2.5 sm:px-4">
      <div className="flex items-center gap-3">
        <span className="flex h-12 min-w-12 flex-col items-center justify-center rounded-xl bg-driver px-2 text-driver-foreground">
          <span className="text-[10px] font-semibold uppercase leading-none opacity-80">Tuyến</span>
          <span className="text-xl font-extrabold leading-tight">{route}</span>
        </span>
        <div className="leading-tight">
          <p className="flex items-center gap-1.5 text-base font-bold">
            <BusFront className="size-4 text-driver" aria-hidden="true" />
            Xe {vehicle}
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <UserRound className="size-3.5" aria-hidden="true" />
            {driverName}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ConnectionPill icon={Satellite} label="GPS" tone={gps.tone} detail={gps.detail} />
        <Link href="/tai-xe/camera" className="rounded-full hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-driver focus-visible:ring-offset-2">
          <ConnectionPill icon={Camera} label="Camera AI" tone={cameraLive ? 'ok' : 'warn'} detail={cameraLive ? 'đang gửi số liệu' : 'chưa có số liệu'} />
        </Link>
      </div>

      <div className="ml-auto flex items-center gap-2 sm:gap-3">
        <LiveClock />
        <ShiftShortcut />
        <form action={logoutDriver} onSubmit={(e) => !window.confirm('Đăng xuất khỏi app tài xế?') && e.preventDefault()}>
          <button
            type="submit"
            aria-label="Đăng xuất"
            title="Đăng xuất"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <LogOut className="size-4.5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </header>
  )
}
