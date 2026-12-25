import Link from 'next/link'
import {
  Accessibility,
  ArrowRight,
  BellRing,
  BusFront,
  Camera,
  ChevronRight,
  MapPinned,
  MonitorPlay,
  QrCode,
  Route,
  ShieldCheck,
  TicketCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { NearbyArrivals } from '@/components/home/nearby-arrivals'
import { cn } from '@/lib/utils'
import { A11yEntry } from './a11y-entry'

const APP = '/trang-chu'

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: MapPinned, title: 'Xem xe sắp đến', text: 'Chọn một trạm gần bạn để thấy xe nào sắp tới, còn bao lâu và xe đang ở đâu trên bản đồ.' },
  { icon: BellRing, title: 'Báo khi xe vào trạm', text: 'Theo dõi một chuyến xe, điện thoại rung và đọc thông báo khi xe sắp vào trạm.' },
  { icon: TicketCheck, title: 'Xác nhận lên xe', text: 'Bấm "Lên xe" trên điện thoại hoặc bảng điện tử, tài xế biết có khách đang chờ ở trạm.' },
  { icon: Route, title: 'Tra cứu tuyến', text: 'Lộ trình, giờ chạy, giãn cách và giá vé của các tuyến buýt thành phố.' },
  { icon: Accessibility, title: 'Hỗ trợ người khiếm thị', text: 'Nút lớn, màu tương phản và hướng dẫn bằng giọng nói cho từng bước đi xe.' },
  { icon: QrCode, title: 'Mã QR đi xe', text: 'Liên kết căn cước một lần, dùng mã QR trên điện thoại để lên xe.' },
]

const AUDIENCES: { icon: LucideIcon; title: string; text: string; href: string; cta: string; tone: 'passenger' | 'driver' }[] = [
  { icon: UserRound, title: 'Hành khách', text: 'Tra cứu tuyến, tìm đường, xem xe sắp đến trạm và báo cho tài xế biết bạn sẽ lên xe.', href: '/hanh-khach', cta: 'Mở ứng dụng hành khách', tone: 'passenger' },
  { icon: BusFront, title: 'Tài xế', text: 'Lộ trình ca chạy, số khách chờ ở trạm kế tiếp, Camera AI đếm khách trên xe và báo sự cố.', href: '/tai-xe/dang-nhap', cta: 'Đăng nhập tài xế', tone: 'driver' },
  { icon: MonitorPlay, title: 'Trạm chờ', text: 'Bảng điện tử đặt tại trạm: xe sắp đến, vị trí xe, loa thông báo và nút xác nhận lên xe.', href: '/tram', cta: 'Mở bảng điện tử', tone: 'passenger' },
  { icon: ShieldCheck, title: 'Điều hành', text: 'Quản lý xe, tài xế và tài khoản; theo dõi số liệu Camera AI gửi về từ xe và trạm.', href: '/quan-tri', cta: 'Vào trang quản trị', tone: 'driver' },
]

const STEPS = [
  { title: 'Chọn trạm gần bạn', text: 'Mở ứng dụng, các trạm quanh bạn hiện kèm những tuyến đón khách tại đó.' },
  { title: 'Theo dõi chuyến xe', text: 'Chạm vào một xe để xem nó trên bản đồ và nhận báo khi xe sắp vào trạm.' },
  { title: 'Xác nhận và lên xe', text: 'Bấm "Lên xe" để tài xế biết, rồi dùng mã QR khi lên xe.' },
]

const TONE = {
  passenger: { card: 'border-passenger/25 hover:border-passenger', icon: 'bg-passenger text-passenger-foreground', text: 'text-passenger' },
  driver: { card: 'border-driver/25 hover:border-driver', icon: 'bg-driver text-driver-foreground', text: 'text-driver' },
}

export function LandingPage({ stats }: { stats: { routes: number; stops: number } }) {
  const figures = [
    { value: stats.routes.toLocaleString('vi-VN'), label: 'tuyến buýt' },
    { value: stats.stops.toLocaleString('vi-VN'), label: 'trạm dừng' },
    { value: '4', label: 'màn hình: khách, tài xế, trạm, điều hành' },
  ]
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <A11yEntry />
      <header className="sticky top-0 z-50 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5" aria-label="SmartBus – trang giới thiệu">
            <span className="flex size-10 items-center justify-center rounded-xl bg-passenger text-passenger-foreground">
              <BusFront className="size-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-lg font-extrabold tracking-tight">SmartBus</span>
              <span className="hidden text-xs text-muted-foreground sm:block">Xe buýt thông minh</span>
            </span>
          </Link>
          <nav aria-label="Trong trang" className="hidden items-center gap-6 text-sm font-semibold text-muted-foreground md:flex">
            <a href="#tinh-nang" className="hover:text-passenger">Tính năng</a>
            <a href="#danh-cho-ai" className="hover:text-passenger">Dành cho ai</a>
            <a href="#cach-dung" className="hover:text-passenger">Cách dùng</a>
          </nav>
          <div className="flex items-center gap-2">
            <AccessibilityToggle compact onEnabledMessage="Đã bật chế độ hỗ trợ khiếm thị. Đang mở màn hình chọn vai trò." />
            <Link
              href={APP}
              className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full bg-passenger px-4 text-sm font-semibold text-passenger-foreground hover:bg-passenger/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-passenger focus-visible:ring-offset-2"
            >
              Vào ứng dụng
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="bg-passenger-soft/60">
          <div className="mx-auto grid w-full max-w-5xl items-center gap-10 px-5 py-12 md:grid-cols-2 md:py-20">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-passenger/25 bg-white px-3 py-1 text-xs font-semibold text-passenger">
                Dự án cải tiến công nghệ xe buýt · OISP 2026
              </p>
              <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-balance md:text-5xl">
                Xe buýt thông minh <span className="text-passenger">cho mọi người</span>
              </h1>
              <p className="mt-4 text-pretty text-lg text-muted-foreground">
                Biết xe nào sắp đến trạm, báo cho tài xế bạn sẽ lên xe, và đi xe buýt dễ hơn cho người khiếm thị. Một ứng dụng cho hành khách,
                tài xế và trạm chờ.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link
                  href={APP}
                  className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-passenger px-6 font-semibold text-passenger-foreground shadow-sm hover:bg-passenger/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40"
                >
                  Bắt đầu ngay
                  <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <Link
                  href="/tram"
                  className="inline-flex min-h-12 items-center gap-2 rounded-2xl border-2 border-passenger/25 bg-white px-6 font-semibold text-passenger hover:border-passenger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40"
                >
                  <MonitorPlay className="size-5" aria-hidden="true" />
                  Xem bảng điện tử trạm
                </Link>
              </div>
            </div>
            <NearbyArrivals />
          </div>
        </section>

        <section aria-label="Quy mô dữ liệu" className="border-y">
          <dl className="mx-auto grid w-full max-w-5xl grid-cols-1 divide-y px-5 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {figures.map((f) => (
              <div key={f.label} className="flex items-baseline gap-3 py-5 sm:flex-col sm:items-center sm:gap-1 sm:px-4 sm:text-center">
                <dd className="text-3xl font-extrabold tracking-tight text-passenger tabular-nums">{f.value}</dd>
                <dt className="text-sm text-muted-foreground">{f.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        <section id="tinh-nang" className="mx-auto w-full max-w-5xl scroll-mt-20 px-5 py-14">
          <h2 className="text-3xl font-extrabold tracking-tight">Tính năng</h2>
          <p className="mt-2 text-muted-foreground">Những việc bạn làm được ngay trên điện thoại hoặc tại trạm.</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="rounded-2xl border bg-white p-5 shadow-sm">
                <span className="flex size-11 items-center justify-center rounded-xl bg-passenger-soft text-passenger">
                  <f.icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-bold">{f.title}</h3>
                <p className="mt-1.5 text-pretty text-sm text-muted-foreground">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="danh-cho-ai" className="scroll-mt-20 bg-muted/40">
          <div className="mx-auto w-full max-w-5xl px-5 py-14">
            <h2 className="text-3xl font-extrabold tracking-tight">Dành cho ai</h2>
            <p className="mt-2 text-muted-foreground">Mỗi người một màn hình riêng, cùng dùng chung dữ liệu.</p>
            <ul className="mt-8 grid gap-5 md:grid-cols-2">
              {AUDIENCES.map((a) => {
                const tone = TONE[a.tone]
                return (
                  <li key={a.title}>
                    <Link
                      href={a.href}
                      className={cn(
                        'group flex h-full flex-col gap-5 rounded-3xl border-2 bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40',
                        tone.card,
                      )}
                    >
                      <span className={cn('flex size-14 items-center justify-center rounded-2xl', tone.icon)}>
                        <a.icon className="size-7" aria-hidden="true" />
                      </span>
                      <div className="flex-1">
                        <h3 className={cn('text-xl font-bold', tone.text)}>{a.title}</h3>
                        <p className="mt-1.5 text-pretty text-muted-foreground">{a.text}</p>
                      </div>
                      <span className={cn('inline-flex items-center gap-1 text-sm font-semibold', tone.text)}>
                        {a.cta}
                        <ChevronRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
            <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
              <Camera className="size-4 shrink-0 text-passenger" aria-hidden="true" />
              <span>
                Có điện thoại cũ?{' '}
                <Link href="/camera" className="font-semibold text-passenger hover:underline">
                  Dùng nó làm Camera AI đếm khách tại trạm
                </Link>
                .
              </span>
            </p>
          </div>
        </section>

        <section id="cach-dung" className="mx-auto w-full max-w-5xl scroll-mt-20 px-5 py-14">
          <h2 className="text-3xl font-extrabold tracking-tight">Cách dùng</h2>
          <ol className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="rounded-2xl border bg-white p-5 shadow-sm">
                <span className="flex size-10 items-center justify-center rounded-full bg-passenger text-lg font-extrabold text-passenger-foreground">
                  {i + 1}
                </span>
                <h3 className="mt-4 font-bold">{s.title}</h3>
                <p className="mt-1.5 text-pretty text-sm text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="px-5 pb-14">
          <div className="mx-auto flex w-full max-w-5xl flex-col items-start gap-5 rounded-3xl bg-passenger p-8 text-passenger-foreground md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight">Sẵn sàng đi xe buýt?</h2>
              <p className="mt-1 text-passenger-foreground/85">Không cần cài đặt. Mở ngay trên trình duyệt của điện thoại.</p>
            </div>
            <Link
              href={APP}
              className="inline-flex min-h-12 items-center gap-2 rounded-2xl bg-white px-6 font-semibold text-passenger hover:bg-passenger-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/50"
            >
              Vào ứng dụng
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t px-5 py-6 text-center text-xs text-muted-foreground">
        Dự án cải tiến công nghệ xe buýt · OISP 2026 · Dữ liệu tuyến và trạm: hệ thống thông tin xe buýt TP.HCM
      </footer>
    </div>
  )
}
