import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { eq } from 'drizzle-orm'
import QRCode from 'qrcode'
import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { RiderBadges } from '@/components/passenger/account/rider-badges'
import { decrypt } from '@/lib/auth/secret'
import { getDb } from '@/lib/db'
import { passengers } from '@/lib/db/schema'
import { getPassengerSession } from '@/lib/passenger-auth'

export const metadata: Metadata = { title: 'Mã QR đi xe – SmartBus' }

export default async function BoardingQrPage() {
  const passenger = await getPassengerSession()
  if (!passenger) redirect('/hanh-khach/dang-nhap?next=/hanh-khach/ma-qr')
  if (!passenger.cccdLinked) redirect('/hanh-khach/tai-khoan')

  const [row] = await getDb()
    .select({ sealed: passengers.cccdQrEncrypted })
    .from(passengers)
    .where(eq(passengers.id, passenger.id))
    .limit(1)
  if (!row?.sealed) redirect('/hanh-khach/tai-khoan')

  // Same content as the QR printed on the CCCD, which is what the scanners on the bus read.
  const svg = await QRCode.toString(decrypt('cccd-qr', row.sealed), { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })

  return (
    <main className="flex min-h-dvh flex-col bg-passenger">
      <header className="flex items-center px-4 py-3 text-passenger-foreground">
        <Link href="/hanh-khach/tai-khoan" className="inline-flex items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold hover:bg-white/10">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Tài khoản
        </Link>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-4 pb-10">
        <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Mã QR đi xe buýt</p>
          <h1 className="mt-1 text-2xl font-extrabold">{passenger.fullName}</h1>
          <p className="font-mono text-sm text-muted-foreground">CCCD •••• •••• {passenger.cccdLast4}</p>
          <RiderBadges profile={passenger} className="mt-3 justify-center" />
          <div
            role="img"
            aria-label={`Mã QR CCCD của ${passenger.fullName}`}
            className="mx-auto mt-5 w-full max-w-[280px] [&>svg]:h-auto [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
          <p className="mt-4 text-sm font-medium">Đưa mã này vào máy quét khi lên xe</p>
        </div>
        <p className="flex max-w-sm gap-2 text-xs text-passenger-foreground/90">
          <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
          Mã này chứa thông tin trên CCCD của bạn. Không chụp màn hình hay gửi cho người khác.
        </p>
      </div>
    </main>
  )
}
