'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ObjectDetector } from '@mediapipe/tasks-vision'
import { ArrowLeft, Camera, CameraOff, Loader2, Play, Square, SwitchCamera, UsersRound } from 'lucide-react'
import { BackLink } from '@/components/back-link'
import { CROWD_LABEL, type CrowdLevel } from '@/lib/crowd'
import { createPersonDetector, detectPeople, isCameraBlocked, median, type PersonBox } from '@/lib/person-detector'
import type { CameraOption } from '@/lib/server/cameras'
import { cn } from '@/lib/utils'

const REPORT_EVERY_MS = 2000 // same rhythm as the Python scripts
const DETECT_EVERY_MS = 100 // ~10 detections per second is plenty and keeps phones cool

type Phase = 'idle' | 'starting' | 'running'
type Report = { at: Date; ok: boolean; message: string; level?: CrowdLevel }

const LEVEL_TONE: Record<CrowdLevel, string> = {
  low: 'bg-emerald-600 text-white',
  medium: 'bg-amber-400 text-amber-950',
  high: 'bg-red-600 text-white',
  overload: 'bg-red-800 text-white',
}

function cameraErrorMessage(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError') return 'Bạn chưa cho phép dùng camera. Hãy bấm biểu tượng camera trên thanh địa chỉ và chọn "Cho phép".'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Không tìm thấy camera trên thiết bị này.'
  if (name === 'NotReadableError') return 'Camera đang được ứng dụng khác dùng. Hãy tắt ứng dụng đó rồi thử lại.'
  return 'Không mở được camera.'
}

/** What the server needs to know a device by: the camera id and its key. */
export type CameraCredential = { id: string; key: string }

type Props = {
  /** What this device counts for; null while it has not been set up. Remount (key) to change it. */
  camera: CameraOption | null
  /** Called once the camera is open. An empty error means the page explains it in another way. */
  connect: () => Promise<({ ok: true } & CameraCredential) | { ok: false; error?: string }>
  /** The server no longer accepts this device: its key was replaced. */
  onRejected: () => void
  /** Where Back goes when the user came from another site. */
  back: string
  /** Turn true to start without a tap. */
  autoStart?: boolean
  startLabel?: string
  /** Shown above the start button. */
  children?: ReactNode
}

/** Counts people with this device's camera and sends the number, never the picture. */
export function CameraStation({ camera, connect, onRejected, back, autoStart = false, startLabel = 'Bật camera và bắt đầu đếm', children }: Props) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState<string | null>(null)
  const [count, setCount] = useState(0)
  const [blocked, setBlocked] = useState(false)
  const [fps, setFps] = useState(0)
  const [report, setReport] = useState<Report | null>(null)
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [secure, setSecure] = useState(true)

  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const scratchRef = useRef<HTMLCanvasElement | null>(null)
  const detectorRef = useRef<ObjectDetector | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const rafRef = useRef<number | null>(null)
  const wakeLockRef = useRef<WakeLockSentinel | null>(null)
  const credentialRef = useRef<CameraCredential | null>(null)
  /** Goes up on every start and stop, so that a start still in progress knows it was called off. */
  const runRef = useRef(0)
  const autoStarted = useRef(false)

  useEffect(() => setSecure(window.isSecureContext), [])

  useEffect(() => {
    if (!autoStart || autoStarted.current) return
    void start()
    // Only the change of autoStart matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart])

  useEffect(() => () => stop(), [])

  function drawBoxes(boxes: PersonBox[]) {
    const canvas = overlayRef.current
    const video = videoRef.current
    if (!canvas || !video) return
    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const line = Math.max(2, canvas.width / 200)
    ctx.lineWidth = line
    ctx.font = `bold ${Math.max(14, canvas.width / 40)}px sans-serif`
    for (const box of boxes) {
      ctx.strokeStyle = '#22c55e'
      ctx.strokeRect(box.x, box.y, box.width, box.height)
      const label = `Người ${Math.round(box.score * 100)}%`
      const textWidth = ctx.measureText(label).width
      const textHeight = Math.max(14, canvas.width / 40) + 6
      ctx.fillStyle = '#22c55e'
      ctx.fillRect(box.x - line / 2, Math.max(0, box.y - textHeight), textWidth + 10, textHeight)
      ctx.fillStyle = '#052e16'
      ctx.fillText(label, box.x + 4, Math.max(textHeight - 6, box.y - 6))
    }
  }

  async function sendReport(passengers: number, cameraBlocked: boolean) {
    const run = runRef.current
    const credential = credentialRef.current
    if (!camera || !credential) return
    const body = {
      [camera.kind === 'bus' ? 'bus_id' : 'station_id']: credential.id,
      passenger_count: passengers,
      is_camera_blocked: cameraBlocked,
      timestamp: Math.floor(Date.now() / 1000),
    }
    try {
      const res = await fetch('/api/telemetry', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${credential.key}` },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      // Stopped while this was on its way.
      if (run !== runRef.current) return
      if (res.ok) setReport({ at: new Date(), ok: true, message: 'Đã gửi lên máy chủ', level: data.level })
      else if (res.status === 401) {
        stop()
        onRejected()
      } else setReport({ at: new Date(), ok: false, message: `Máy chủ chưa nhận được (lỗi ${res.status})` })
    } catch {
      setReport({ at: new Date(), ok: false, message: 'Mất kết nối tới máy chủ' })
    }
  }

  function runLoop() {
    const video = videoRef.current
    const detector = detectorRef.current
    if (!video || !detector) return
    scratchRef.current ??= document.createElement('canvas')
    let lastDetect = 0
    let lastReport = performance.now()
    let samples: number[] = []
    let frames = 0
    let fpsSince = performance.now()

    const tick = () => {
      rafRef.current = requestAnimationFrame(tick)
      const now = performance.now()
      if (video.readyState < 2 || now - lastDetect < DETECT_EVERY_MS) return
      lastDetect = now

      const boxes = detectPeople(detector, video, now)
      samples.push(boxes.length)
      setCount(boxes.length)
      drawBoxes(boxes)

      frames += 1
      if (now - fpsSince >= 1000) {
        setFps(Math.round((frames * 1000) / (now - fpsSince)))
        frames = 0
        fpsSince = now
      }

      if (now - lastReport >= REPORT_EVERY_MS) {
        const isBlocked = isCameraBlocked(video, scratchRef.current!)
        setBlocked(isBlocked)
        void sendReport(median(samples), isBlocked)
        samples = []
        lastReport = now
      }
    }
    tick()
  }

  async function openCamera(mode: 'environment' | 'user') {
    const run = runRef.current
    streamRef.current?.getTracks().forEach((t) => t.stop())
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    })
    const video = videoRef.current
    if (run !== runRef.current || !video) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    streamRef.current = stream
    video.srcObject = stream
    await video.play()
  }

  async function start() {
    if (!camera) return
    if (!navigator.mediaDevices) {
      setError('Trình duyệt này không mở được camera. Bạn thử Chrome hoặc Safari bản mới nhé.')
      return
    }
    const run = ++runRef.current
    autoStarted.current = true
    setError(null)
    setReport(null)
    setPhase('starting')
    try {
      const loading = Promise.resolve(detectorRef.current ?? createPersonDetector()).catch(() => null)
      const [detector] = await Promise.all([loading, openCamera(facing)])
      if (run !== runRef.current) return
      if (!detector) {
        stop()
        setError('Chưa tải được phần nhận diện người. Bạn kiểm tra mạng rồi thử lại nhé.')
        return
      }
      detectorRef.current = detector
      // Last, so that a device whose camera does not open never takes the place of another one.
      const connected = await connect()
      if (run !== runRef.current) return
      if (!connected.ok) {
        stop()
        setError(connected.error ?? null)
        return
      }
      credentialRef.current = connected
      const lock = await navigator.wakeLock?.request('screen').catch(() => null)
      if (run !== runRef.current) return void lock?.release().catch(() => {})
      wakeLockRef.current = lock ?? null
      setPhase('running')
      runLoop()
    } catch (e) {
      if (run !== runRef.current) return
      stop()
      setError(cameraErrorMessage(e))
    }
  }

  function stop() {
    runRef.current += 1
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    void wakeLockRef.current?.release().catch(() => {})
    wakeLockRef.current = null
    setPhase('idle')
    setCount(0)
    setFps(0)
    setBlocked(false)
  }

  async function switchFacing() {
    const next = facing === 'environment' ? 'user' : 'environment'
    setFacing(next)
    if (phase !== 'running') return
    try {
      await openCamera(next)
    } catch (e) {
      setError(cameraErrorMessage(e))
    }
  }

  const running = phase === 'running'

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-950 text-white">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <BackLink fallback={back} aria-label="Quay lại" className="flex size-10 items-center justify-center rounded-xl hover:bg-white/10">
          <ArrowLeft className="size-5" aria-hidden="true" />
        </BackLink>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="flex items-center gap-2 text-lg font-extrabold">
            <Camera className="size-5 text-emerald-400" aria-hidden="true" />
            Camera AI đếm người
          </h1>
          <p className="truncate text-xs text-white/60">{camera ? camera.label : 'Đếm người ở trạm hoặc trên xe buýt'}</p>
        </div>
        {running && (
          <span className="flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-xs font-bold">
            <span className="size-2 animate-pulse rounded-full bg-white" aria-hidden="true" />
            ĐANG CHẠY
          </span>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 p-4">
        <div className={cn('relative overflow-hidden rounded-2xl bg-black', running ? 'block' : 'hidden')}>
          <video ref={videoRef} playsInline muted className="block h-auto w-full" />
          <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
          {blocked && (
            <div role="alert" className="absolute inset-x-0 top-0 flex items-center justify-center gap-2 bg-amber-400 px-4 py-2 text-sm font-bold text-amber-950">
              <CameraOff className="size-4" aria-hidden="true" />
              Camera đang bị che
            </div>
          )}
          <div className="absolute bottom-3 left-3 flex items-center gap-3 rounded-2xl bg-black/70 px-4 py-2 backdrop-blur" aria-live="polite">
            <UsersRound className="size-8 text-emerald-400" aria-hidden="true" />
            <div className="leading-tight">
              <p className="text-4xl font-extrabold tabular-nums">{count}</p>
              <p className="text-xs text-white/70">người trong khung hình</p>
            </div>
          </div>
          <span className="absolute right-3 top-3 rounded-lg bg-black/60 px-2 py-1 font-mono text-xs text-white/80">{fps} khung/giây</span>
        </div>

        {running ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-white/5 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Máy chủ đánh giá</p>
                {report?.level ? (
                  <p className={cn('mt-2 inline-block rounded-lg px-3 py-1 text-2xl font-extrabold', LEVEL_TONE[report.level])}>
                    {CROWD_LABEL[report.level]}
                  </p>
                ) : (
                  <p className="mt-2 text-white/60">Đang chờ lần gửi đầu tiên…</p>
                )}
              </div>
              <div className="rounded-2xl bg-white/5 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-white/60">Gửi số liệu (mỗi 2 giây)</p>
                {report ? (
                  <p className={cn('mt-2 font-semibold', report.ok ? 'text-emerald-400' : 'text-red-400')}>
                    {report.message} · {report.at.toLocaleTimeString('vi-VN')}
                  </p>
                ) : (
                  <p className="mt-2 text-white/60">Chưa gửi</p>
                )}
              </div>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={switchFacing}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white/10 px-4 py-3 font-semibold hover:bg-white/15"
              >
                <SwitchCamera className="size-5" aria-hidden="true" />
                Đổi camera trước/sau
              </button>
              <button
                type="button"
                onClick={stop}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-red-600 px-4 py-3 font-bold hover:bg-red-500"
              >
                <Square className="size-5" aria-hidden="true" />
                Dừng
              </button>
            </div>
          </>
        ) : (
          <section className="flex flex-col gap-4 rounded-2xl bg-white p-5 text-foreground">
            {!secure && (
              <p role="alert" className="rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-900">
                Trình duyệt chỉ cho mở camera khi địa chỉ trang bắt đầu bằng https://. Bạn mở lại trang bằng địa chỉ đó nhé.
              </p>
            )}

            {children}

            {error && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
                {error}
              </p>
            )}

            {camera && (
              <button
                type="button"
                onClick={start}
                disabled={phase === 'starting'}
                className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-emerald-600 text-lg font-bold text-white hover:bg-emerald-500 disabled:opacity-70"
              >
                {phase === 'starting' ? <Loader2 className="size-6 animate-spin" aria-hidden="true" /> : <Play className="size-6" aria-hidden="true" />}
                {phase === 'starting' ? 'Đang mở camera…' : startLabel}
              </button>
            )}
            <p className="text-xs text-muted-foreground">
              Hình ảnh chỉ được xử lý ngay trên thiết bị này; máy chủ chỉ nhận số người đếm được.
            </p>
          </section>
        )}
      </main>
    </div>
  )
}
