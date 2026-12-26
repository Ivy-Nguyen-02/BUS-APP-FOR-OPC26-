import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, LogOut, QrCode } from 'lucide-react'
import { BackLink } from '@/components/back-link'
import { logoutPassenger } from '@/app/hanh-khach/actions'
import { AccountSettings } from '@/components/passenger/account/account-settings'
import { CccdSection } from '@/components/passenger/account/cccd-section'
import { RiderBadges } from '@/components/passenger/account/rider-badges'
import { StudentSection } from '@/components/passenger/account/student-section'
import { getPassengerSession } from '@/lib/passenger-auth'

export const metadata: Metadata = { title: 'Tài khoản – SmartBus' }

export default async function PassengerAccountPage() {
  const passenger = await getPassengerSession()
  if (!passenger) redirect('/dang-nhap?next=/hanh-khach/tai-khoan')

  return (
    <main className="min-h-dvh bg-muted/40">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-white/95 px-4 py-3 backdrop-blur">
        <BackLink fallback="/hanh-khach" className="inline-flex items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-semibold hover:bg-muted">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Quay lại
        </BackLink>
        <form action={logoutPassenger}>
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted">
            <LogOut className="size-4" aria-hidden="true" />
            Đăng xuất
          </button>
        </form>
      </header>

      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
        <section className="rounded-2xl border bg-white p-5">
          <h1 className="text-2xl font-extrabold tracking-tight">{passenger.fullName}</h1>
          <p className="text-sm text-muted-foreground">{passenger.phone}</p>
          <RiderBadges profile={passenger} className="mt-3" />
          {passenger.cccdLinked ? (
            <Link
              href="/hanh-khach/ma-qr"
              className="mt-4 flex h-12 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground hover:bg-passenger/90"
            >
              <QrCode className="size-5" aria-hidden="true" />
              Mở mã QR đi xe
            </Link>
          ) : (
            <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Liên kết CCCD bên dưới để có mã QR đi xe buýt.</p>
          )}
        </section>

        <CccdSection linked={passenger.cccdLinked} last4={passenger.cccdLast4} fullName={passenger.fullName} dateOfBirth={passenger.dateOfBirth} />
        <StudentSection status={passenger.studentStatus} school={passenger.studentSchool} />
        <AccountSettings fullName={passenger.fullName} phone={passenger.phone} nameLocked={passenger.cccdLinked} />

        <p className="px-1 text-xs text-muted-foreground">
          Người cao tuổi (từ 60 tuổi) được nhận diện tự động theo ngày sinh trên CCCD đã liên kết.
        </p>
      </div>
    </main>
  )
}
