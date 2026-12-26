'use client'

import { useState, useTransition } from 'react'
import { IdCard, Loader2, ScanLine, ShieldCheck, Unlink } from 'lucide-react'
import { linkCccd, unlinkCccd } from '@/app/hanh-khach/actions'
import { CodeScanner } from '@/components/scan/code-scanner'
import { SAMPLE_CCCD_QR } from '@/lib/cccd'
import { OFFLINE, tryAction } from '@/lib/try-action'

type Props = { linked: boolean; last4: string | null; fullName: string; dateOfBirth: string | null }

function formatDate(iso: string) {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

export function CccdSection({ linked, last4, fullName, dateOfBirth }: Props) {
  const [scanning, setScanning] = useState(false)
  const [pending, startTransition] = useTransition()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  function submit(text: string) {
    setScanning(false)
    startTransition(async () => {
      const res = await tryAction(() => linkCccd(text), { ok: false, error: OFFLINE })
      setMessage(res.ok ? { ok: true, text: res.message ?? 'Đã liên kết CCCD.' } : { ok: false, text: res.error })
    })
  }

  function unlink() {
    if (!window.confirm('Huỷ liên kết CCCD? Mã QR đi xe sẽ không dùng được cho đến khi bạn liên kết lại.')) return
    startTransition(async () => {
      const res = await tryAction(() => unlinkCccd(), { ok: false, error: OFFLINE })
      setMessage(res.ok ? { ok: true, text: res.message ?? '' } : { ok: false, text: res.error })
    })
  }

  return (
    <section aria-labelledby="cccd-title" className="rounded-2xl border bg-white p-5">
      <h2 id="cccd-title" className="flex items-center gap-2 text-lg font-bold">
        <IdCard className="size-5 text-passenger" aria-hidden="true" />
        Căn cước công dân (CCCD)
      </h2>

      {linked ? (
        <div className="mt-3 flex flex-col gap-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-passenger-soft p-4 text-sm">
            <dt className="text-muted-foreground">Họ tên</dt>
            <dd className="font-semibold">{fullName}</dd>
            <dt className="text-muted-foreground">Số CCCD</dt>
            <dd className="font-mono font-semibold">•••• •••• {last4}</dd>
            {dateOfBirth && (
              <>
                <dt className="text-muted-foreground">Ngày sinh</dt>
                <dd className="font-semibold">{formatDate(dateOfBirth)}</dd>
              </>
            )}
          </dl>
          <button
            type="button"
            onClick={unlink}
            disabled={pending}
            className="flex items-center justify-center gap-2 self-start rounded-xl border px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            <Unlink className="size-4" aria-hidden="true" />
            Huỷ liên kết
          </button>
        </div>
      ) : scanning ? (
        <div className="mt-3">
          <CodeScanner kind="qr" hint="Đưa mã QR ở mặt trước thẻ CCCD vào khung" onResult={submit} onCancel={() => setScanning(false)} />
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Quét mã QR ở mặt trước thẻ CCCD gắn chip để xác thực danh tính. Mã QR đi xe buýt chính là mã này, nên máy quét trên xe đọc được.
          </p>
          <button
            type="button"
            onClick={() => {
              setMessage(null)
              setScanning(true)
            }}
            disabled={pending}
            className="flex h-12 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground hover:bg-passenger/90 disabled:opacity-70"
          >
            {pending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <ScanLine className="size-5" aria-hidden="true" />}
            Quét mã QR trên CCCD
          </button>
          {process.env.NODE_ENV === 'development' && (
            <button type="button" onClick={() => submit(SAMPLE_CCCD_QR)} className="self-start text-xs font-semibold text-passenger underline">
              Dùng CCCD mẫu (chỉ khi chạy local)
            </button>
          )}
        </div>
      )}

      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`mt-3 rounded-xl px-3 py-2 text-sm font-medium ${message.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
          {message.text}
        </p>
      )}

      <p className="mt-4 flex gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-4 shrink-0 text-passenger" aria-hidden="true" />
        Nội dung mã QR trên thẻ được mã hoá trên máy chủ; số CCCD đầy đủ không bao giờ hiển thị lại. Huỷ liên kết sẽ xoá dữ liệu thẻ.
      </p>
    </section>
  )
}
