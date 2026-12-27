import type { BoardingPass } from '@/lib/boarding-pass'
import { RiderBadges } from './rider-badges'

/** The rider's code on white, as the scanner on the bus needs it. */
export function PassCard({ pass }: { pass: BoardingPass }) {
  return (
    <div className="w-full max-w-sm rounded-3xl bg-white p-6 text-center text-foreground shadow-xl">
      <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Mã QR đi xe buýt</p>
      <h1 className="mt-1 text-2xl font-extrabold">{pass.fullName}</h1>
      {pass.sample ? <p className="text-sm text-muted-foreground">Chỉ để xem thử trên xe mô phỏng</p> : <p className="font-mono text-sm text-muted-foreground">CCCD •••• •••• {pass.cccdLast4}</p>}
      <RiderBadges profile={pass} className="mt-3 justify-center" />
      <div
        role="img"
        aria-label={pass.sample ? 'Mã QR mẫu' : `Mã QR CCCD của ${pass.fullName}`}
        className="mx-auto mt-5 w-full max-w-[280px] [&>svg]:h-auto [&>svg]:w-full"
        dangerouslySetInnerHTML={{ __html: pass.svg }}
      />
      <p className="mt-4 text-sm font-medium">{pass.sample ? 'Đăng nhập và liên kết CCCD để có mã đi xe thật' : 'Đưa mã này vào máy quét khi lên xe'}</p>
    </div>
  )
}
