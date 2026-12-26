import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ArrowLeft, ShieldAlert } from 'lucide-react'
import { BackLink } from '@/components/back-link'
import { PassCard } from '@/components/passenger/account/pass-card'
import { getBoardingPass } from '@/lib/server/boarding-pass'

export const metadata: Metadata = { title: 'Mã QR đi xe – SmartBus' }

export default async function BoardingQrPage() {
  const answer = await getBoardingPass()
  if (answer.status === 'signed-out') redirect('/dang-nhap?next=/hanh-khach/ma-qr')
  if (answer.status === 'no-cccd') redirect('/hanh-khach/tai-khoan')

  return (
    <main className="flex min-h-dvh flex-col bg-passenger">
      <header className="flex items-center px-4 py-3 text-passenger-foreground">
        <BackLink fallback="/hanh-khach/tai-khoan" className="inline-flex items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold hover:bg-white/10">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Quay lại
        </BackLink>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-4 pb-10">
        <PassCard pass={answer.pass} />
        <p className="flex max-w-sm gap-2 text-xs text-passenger-foreground/90">
          <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
          Mã này chứa thông tin trên CCCD của bạn. Không chụp màn hình hay gửi cho người khác.
        </p>
      </div>
    </main>
  )
}
