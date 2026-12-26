'use client'

import { useState, useTransition } from 'react'
import { BadgeCheck, Camera, Clock, GraduationCap, Loader2, Mail, ScanLine, Send } from 'lucide-react'
import { confirmStudentEmail, startStudentEmail, submitStudentCardCode, submitStudentPhoto, type ActionResult } from '@/app/hanh-khach/actions'
import { CodeScanner } from '@/components/scan/code-scanner'
import { OFFLINE, tryAction } from '@/lib/try-action'
import { cn } from '@/lib/utils'

type Method = 'email' | 'photo' | 'card_code'
type Props = { status: 'none' | 'pending' | 'verified'; school: string | null }

const METHODS: { id: Method; label: string; icon: typeof Mail; note: string }[] = [
  { id: 'email', label: 'Email trường', icon: Mail, note: 'Xác thực ngay khi nhập đúng mã gửi tới email .edu.vn của bạn.' },
  { id: 'photo', label: 'Ảnh thẻ SV', icon: Camera, note: 'Chụp mặt trước thẻ sinh viên; quản trị viên sẽ duyệt.' },
  { id: 'card_code', label: 'Quét mã thẻ', icon: ScanLine, note: 'Quét mã QR hoặc mã vạch trên thẻ sinh viên; quản trị viên sẽ duyệt.' },
]

const INPUT = 'h-11 w-full rounded-xl border px-3 outline-none focus:border-passenger focus:ring-2 focus:ring-passenger/20'

/** Shrink the photo on the phone before upload: longest side 1280 px, JPEG. */
async function resizePhoto(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8)
}

export function StudentSection({ status, school }: Props) {
  const [method, setMethod] = useState<Method>('email')
  const [schoolName, setSchoolName] = useState(school ?? '')
  const [email, setEmail] = useState('')
  const [studentCode, setStudentCode] = useState('')
  const [emailRequest, setEmailRequest] = useState<{ id: number; devCode?: string } | null>(null)
  const [code, setCode] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [scanning, setScanning] = useState(false)
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  function run(action: () => Promise<ActionResult>, onOk?: (res: Extract<ActionResult, { ok: true }>) => void) {
    setMessage(null)
    startTransition(async () => {
      const res = await tryAction(action, { ok: false, error: OFFLINE })
      if (!res.ok) return setMessage({ ok: false, text: res.error })
      setMessage(res.message ? { ok: true, text: res.message } : null)
      onOk?.(res)
    })
  }

  return (
    <section aria-labelledby="student-title" className="rounded-2xl border bg-white p-5">
      <h2 id="student-title" className="flex items-center gap-2 text-lg font-bold">
        <GraduationCap className="size-5 text-passenger" aria-hidden="true" />
        Xác thực sinh viên
      </h2>

      {status === 'verified' && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-800">
          <BadgeCheck className="size-5 shrink-0" aria-hidden="true" />
          Đã xác thực sinh viên{school ? ` · ${school}` : ''}
        </p>
      )}
      {status === 'pending' && (
        <p className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">
          <Clock className="size-5 shrink-0" aria-hidden="true" />
          Đang chờ quản trị viên duyệt{school ? ` · ${school}` : ''}. Bạn vẫn có thể xác thực ngay bằng email trường.
        </p>
      )}

      {status !== 'verified' && (
        <div className="mt-4 flex flex-col gap-4">
          <div role="tablist" aria-label="Cách xác thực" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {METHODS.map((m) => (
              <button
                key={m.id}
                role="tab"
                type="button"
                aria-selected={method === m.id}
                onClick={() => {
                  setMethod(m.id)
                  setMessage(null)
                  setScanning(false)
                }}
                className={cn(
                  'flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold sm:flex-row sm:justify-center sm:text-sm',
                  method === m.id ? 'bg-white text-passenger shadow-sm' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <m.icon className="size-4" aria-hidden="true" />
                {m.label}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">{METHODS.find((m) => m.id === method)!.note}</p>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Trường</span>
            <input value={schoolName} onChange={(e) => setSchoolName(e.target.value)} placeholder="ĐH Bách Khoa – ĐHQG TP.HCM" className={INPUT} />
          </label>

          {method === 'email' &&
            (emailRequest ? (
              <div className="flex flex-col gap-3">
                {emailRequest.devCode && (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    Mã (chỉ hiện khi chạy local): <strong className="font-mono text-base tracking-widest">{emailRequest.devCode}</strong>
                  </p>
                )}
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Mã 6 số</span>
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="••••••"
                    className={cn(INPUT, 'font-mono text-lg tracking-[0.4em]')}
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pending || code.length !== 6}
                    onClick={() => run(() => confirmStudentEmail(emailRequest.id, code))}
                    className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground disabled:opacity-60"
                  >
                    {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                    Xác nhận
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailRequest(null)
                      setCode('')
                    }}
                    className="rounded-xl border px-4 text-sm font-semibold"
                  >
                    Gửi lại
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Email trường</span>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" inputMode="email" placeholder="an.nguyen@hcmut.edu.vn" className={INPUT} />
                </label>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => startStudentEmail(schoolName, email), (res) => setEmailRequest({ id: res.id!, devCode: res.devCode }))}
                  className="flex h-11 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground disabled:opacity-60"
                >
                  {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                  Gửi mã
                </button>
              </div>
            ))}

          {method === 'photo' && (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">Mã số sinh viên (không bắt buộc)</span>
                <input value={studentCode} onChange={(e) => setStudentCode(e.target.value)} className={INPUT} />
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-sm font-semibold text-muted-foreground hover:border-passenger hover:text-passenger">
                {photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo} alt="Ảnh thẻ sinh viên đã chọn" className="max-h-56 rounded-lg" />
                ) : (
                  <>
                    <Camera className="size-8" aria-hidden="true" />
                    Chụp hoặc chọn ảnh thẻ sinh viên
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    try {
                      setPhoto(await resizePhoto(file))
                    } catch {
                      setMessage({ ok: false, text: 'Không đọc được ảnh này. Bạn chọn ảnh khác nhé.' })
                    }
                  }}
                />
              </label>
              <button
                type="button"
                disabled={pending || !photo}
                onClick={() => run(() => submitStudentPhoto(schoolName, studentCode, photo!), () => setPhoto(null))}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground disabled:opacity-60"
              >
                {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                Gửi ảnh để duyệt
              </button>
            </div>
          )}

          {method === 'card_code' &&
            (scanning ? (
              <CodeScanner
                kind="any"
                hint="Đưa mã QR hoặc mã vạch trên thẻ sinh viên vào khung"
                onCancel={() => setScanning(false)}
                onResult={(text) => {
                  setScanning(false)
                  run(() => submitStudentCardCode(schoolName, text))
                }}
              />
            ) : (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (!schoolName.trim()) return setMessage({ ok: false, text: 'Vui lòng nhập tên trường trước.' })
                  setScanning(true)
                }}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground disabled:opacity-60"
              >
                {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ScanLine className="size-4" aria-hidden="true" />}
                Quét mã trên thẻ
              </button>
            ))}
        </div>
      )}

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={cn('mt-3 rounded-xl px-3 py-2 text-sm font-medium', message.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700')}>
          {message.text}
        </p>
      )}
    </section>
  )
}
