'use client'

import { useEffect, useRef, useState } from 'react'
import { Camera, ImageUp, Loader2, X } from 'lucide-react'

type Props = {
  /** 'qr' reads QR codes only; 'any' also reads barcodes printed on student cards. */
  kind: 'qr' | 'any'
  onResult: (text: string) => void
  onCancel: () => void
  hint: string
}

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> }

const BARCODE_FORMATS = ['qr_code', 'code_128', 'code_39', 'ean_13', 'pdf417', 'data_matrix']

/** Native BarcodeDetector (Chrome, Android) when present; otherwise jsQR, which reads QR codes only. */
async function makeDecoder(kind: 'qr' | 'any') {
  const Native = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector
  if (Native) {
    try {
      const detector = new Native({ formats: kind === 'qr' ? ['qr_code'] : BARCODE_FORMATS })
      return async (canvas: HTMLCanvasElement) => (await detector.detect(canvas))[0]?.rawValue ?? null
    } catch {
      // Unsupported format list: fall through to jsQR.
    }
  }
  const { default: jsQR } = await import('jsqr')
  return async (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })?.data ?? null
  }
}

export function CodeScanner({ kind, onResult, onCancel, hint }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting')
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const doneRef = useRef(false)
  const decoderRef = useRef<((c: HTMLCanvasElement) => Promise<string | null>) | null>(null)

  function finish(text: string) {
    if (doneRef.current) return
    doneRef.current = true
    navigator.vibrate?.(80)
    onResult(text)
  }

  useEffect(() => {
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false
    canvasRef.current ??= document.createElement('canvas')

    async function scanLoop() {
      const video = videoRef.current
      const canvas = canvasRef.current!
      if (cancelled || doneRef.current || !video) return
      if (video.readyState >= 2 && decoderRef.current) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        canvas.getContext('2d', { willReadFrequently: true })!.drawImage(video, 0, 0)
        const text = await decoderRef.current(canvas).catch(() => null)
        if (text) return finish(text)
      }
      timer = setTimeout(scanLoop, 200)
    }

    async function start() {
      try {
        decoderRef.current = await makeDecoder(kind)
        if (!window.isSecureContext || !navigator.mediaDevices) throw new Error('insecure')
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        })
        // Left before the camera was allowed: nobody else would turn it off.
        if (cancelled) return stream.getTracks().forEach((t) => t.stop())
        videoRef.current!.srcObject = stream
        await videoRef.current!.play()
        setStatus('scanning')
        scanLoop()
      } catch (e) {
        setStatus('error')
        setError(
          (e as Error).message === 'insecure'
            ? 'Trình duyệt chỉ mở camera trên HTTPS hoặc localhost. Bạn vẫn có thể chọn ảnh chụp bên dưới.'
            : 'Không mở được camera. Bạn vẫn có thể chọn ảnh chụp bên dưới.',
        )
      }
    }
    start()
    return () => {
      cancelled = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [kind])

  async function readPhoto(file: File) {
    setReading(true)
    setError(null)
    try {
      decoderRef.current ??= await makeDecoder(kind)
      const bitmap = await createImageBitmap(file)
      // Try the full picture, then a smaller copy: dense codes sometimes read better downscaled.
      for (const scale of [1, 0.5]) {
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(bitmap.width * scale)
        canvas.height = Math.round(bitmap.height * scale)
        canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
        const text = await decoderRef.current(canvas)
        if (text) return finish(text)
      }
      setError('Không tìm thấy mã trong ảnh. Hãy chụp gần hơn, đủ sáng và không bị loá.')
    } catch {
      setError('Không đọc được ảnh này.')
    } finally {
      setReading(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-2xl bg-black">
        <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
        {status === 'scanning' && (
          <div className="pointer-events-none absolute inset-[15%] rounded-2xl border-4 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" aria-hidden="true" />
        )}
        {status === 'starting' && (
          <div className="absolute inset-0 flex items-center justify-center text-white">
            <Loader2 className="size-8 animate-spin" aria-hidden="true" />
          </div>
        )}
        {status === 'error' && (
          <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white/80">
            <Camera className="mr-2 size-5 shrink-0" aria-hidden="true" />
            Camera không khả dụng
          </div>
        )}
        <p className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-2 text-center text-sm font-medium text-white">{hint}</p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <label className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold hover:bg-muted">
          {reading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ImageUp className="size-4" aria-hidden="true" />}
          Chọn ảnh chụp
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) readPhoto(file)
              e.target.value = ''
            }}
          />
        </label>
        <button type="button" onClick={onCancel} className="flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold hover:bg-muted">
          <X className="size-4" aria-hidden="true" />
          Huỷ
        </button>
      </div>
    </div>
  )
}
