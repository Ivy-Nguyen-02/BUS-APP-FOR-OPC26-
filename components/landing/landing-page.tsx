import Link from 'next/link'
import {
  ArrowRight,
  BusFront,
  Camera,
  Contrast,
  HandHelping,
  LogIn,
  Mic,
  MonitorPlay,
  Phone,
  Vibrate,
  Volume2,
  type LucideIcon,
} from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { NearbyArrivals } from '@/components/home/nearby-arrivals'
import { A11yEntry } from './a11y-entry'
import { ListenButton } from './listen-button'
import { PhoneDemo } from './phone-demo'
import { SCENES } from './scenes'

const APP = '/hanh-khach'

/** What makes a bus ride hard without sight, and what the app does about it. */
const BARRIERS = [
  { problem: 'Không thấy số xe đang tới', answer: 'App đọc số xe, hướng đi và số phút còn lại, rồi gọi bạn khi xe sắp vào trạm.' },
  { problem: 'Tài xế không biết có người đang chờ', answer: 'Bạn chỉ cần trả lời "có", tài xế nhận được tin có khách chờ ở trạm tới.' },
  { problem: 'Không biết đã tới trạm cần xuống chưa', answer: 'App nhắc khi gần tới nơi. Nếu chưa có vị trí của xe, app dặn bạn nhờ tài xế báo.' },
]

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Volume2, title: 'Giọng tiếng Việt có sẵn', text: 'Giọng đọc nằm trong app, không phụ thuộc điện thoại có cài tiếng Việt hay không.' },
  { icon: Mic, title: 'Ra lệnh bằng lời', text: 'Nói "về nhà", "xe sắp đến" hoặc tên nơi muốn đến như nói chuyện bình thường.' },
  { icon: Contrast, title: 'Nút lớn, màu tương phản', text: 'Mỗi nút một màu và một vị trí cố định, người còn nhìn được một phần cũng dễ nhận ra.' },
  { icon: Vibrate, title: 'Rung khi chạm', text: 'Điện thoại rung nhẹ khi bấm nút, trên những máy có hỗ trợ.' },
  { icon: HandHelping, title: 'Nhờ tài xế hỗ trợ', text: 'Một nút để nhờ tài xế giúp lên xe. Tài xế nhận lời là app báo lại ngay.' },
  { icon: Phone, title: 'Gọi người thân', text: 'Lưu số một lần. Khi cần, bấm nút đỏ là gọi được ngay.' },
]

/** What a spare phone, tablet or laptop can be used for. */
const DEVICE_ROLES: { href: string; icon: LucideIcon; label: string }[] = [
  { href: '/tram', icon: MonitorPlay, label: 'Sử dụng thiết bị này làm bảng điện tử' },
  { href: '/camera', icon: Camera, label: 'Sử dụng thiết bị này làm camera AI' },
]

export function LandingPage({ stats }: { stats: { routes: number; stops: number } }) {
  const figures = [
    { value: stats.routes.toLocaleString('vi-VN'), label: 'tuyến buýt TP.HCM' },
    { value: stats.stops.toLocaleString('vi-VN'), label: 'trạm dừng' },
    { value: '6', label: 'nút lớn cho cả chuyến đi' },
  ]
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <A11yEntry />
      <header className="sticky top-0 z-50 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-5 py-3">
          <Link href="/" className="flex items-center gap-2.5" aria-label="SmartBus – trang giới thiệu">
            <span className="flex size-11 items-center justify-center rounded-xl bg-passenger text-passenger-foreground">
              <BusFront className="size-5" aria-hidden="true" />
            </span>
            <span className="hidden text-lg font-extrabold tracking-tight min-[430px]:block">SmartBus</span>
          </Link>
          <nav aria-label="Trong trang" className="hidden items-center gap-7 text-sm font-semibold text-muted-foreground md:flex">
            <a href="#muc-dich" className="py-3 hover:text-passenger">Mục đích</a>
            <a href="#chuyen-di" className="py-3 hover:text-passenger">Một chuyến đi</a>
            <a href="#thiet-ke" className="py-3 hover:text-passenger">Thiết kế</a>
          </nav>
          <div className="flex items-center gap-2">
            <AccessibilityToggle compact />
            <Link
              href="/dang-nhap"
              className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-full bg-passenger px-4 text-sm font-semibold text-passenger-foreground hover:bg-passenger/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-passenger focus-visible:ring-offset-2"
            >
              <LogIn className="size-4" aria-hidden="true" />
              Đăng nhập
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="bg-passenger-soft/60">
          <div className="mx-auto grid w-full max-w-6xl gap-12 px-5 py-12 md:grid-cols-[1.15fr_1fr] md:py-10 [&>*]:min-w-0">
            <div className="md:pt-10 lg:pt-16">
              <h1 className="text-4xl font-extrabold tracking-tight text-balance sm:text-5xl lg:text-6xl lg:leading-[1.1]">
                Để người khiếm thị <span className="text-passenger">tự tin đi xe buýt một mình</span>
              </h1>
              <p className="mt-5 max-w-xl text-pretty text-lg text-muted-foreground">
                SmartBus nói cho bạn biết xe nào sắp tới, báo tài xế có bạn đang chờ và nhắc khi gần tới nơi. Chỉ cần chiếc điện thoại bạn đang có.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href={APP}
                  className="inline-flex min-h-13 items-center gap-2 rounded-2xl bg-passenger px-6 font-semibold text-passenger-foreground shadow-sm hover:bg-passenger/90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40"
                >
                  Mở ứng dụng
                  <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <ListenButton scene={SCENES[0].id} label="Nghe SmartBus nói" className="min-h-13 rounded-2xl border-2 border-passenger/25 bg-white px-6 text-passenger hover:border-passenger" />
              </div>
              <dl className="mt-10 grid max-w-xl grid-cols-3 gap-4 border-t border-passenger/20 pt-6">
                {figures.map((f) => (
                  <div key={f.label} className="flex flex-col-reverse justify-end">
                    <dt className="text-sm text-muted-foreground">{f.label}</dt>
                    <dd className="text-2xl font-extrabold tracking-tight text-passenger tabular-nums sm:text-3xl">{f.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <PhoneDemo />
          </div>
        </section>

        <section id="muc-dich" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-16 md:py-20">
          <h2 className="max-w-2xl text-3xl font-extrabold tracking-tight text-balance md:text-4xl">Đi xe buýt khó ở những lúc phải nhìn</h2>
          <p className="mt-3 max-w-2xl text-pretty text-lg text-muted-foreground">Chúng tôi làm SmartBus để thay những lúc đó bằng giọng nói và một cái chạm.</p>
          <ul className="mt-10 divide-y border-y">
            {BARRIERS.map((b) => (
              <li key={b.problem} className="grid gap-2 py-6 md:grid-cols-[1fr_1.3fr] md:gap-10">
                <h3 className="text-xl font-bold text-balance">{b.problem}</h3>
                <p className="text-pretty text-lg text-muted-foreground">{b.answer}</p>
              </li>
            ))}
          </ul>
        </section>

        <section id="chuyen-di" className="scroll-mt-20 bg-foreground text-white">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 md:py-20">
            <h2 className="text-3xl font-extrabold tracking-tight md:text-4xl">Nghe thử một chuyến đi</h2>
            <p className="mt-3 max-w-2xl text-pretty text-lg text-white/75">Đây là giọng đọc thật của app ở từng bước, từ lúc mở máy đến lúc tài xế biết để đón.</p>
            <ol className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {SCENES.map((s, i) => (
                <li key={s.id} className="flex flex-col border-t-4 border-a11y-yellow pt-5">
                  <h3 className="text-xl font-bold">
                    <span className="text-a11y-yellow">{i + 1}.</span> {s.title}
                  </h3>
                  <p className="mt-2 flex-1 text-pretty text-white/75">{s.text}</p>
                  <ListenButton scene={s.id} label="Nghe" className="mt-5 min-h-11 self-start rounded-full bg-a11y-yellow px-5 text-foreground hover:bg-a11y-yellow/90 focus-visible:ring-a11y-yellow/50" />
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="thiet-ke" className="mx-auto w-full max-w-6xl scroll-mt-20 px-5 py-16 md:py-20">
          <h2 className="text-3xl font-extrabold tracking-tight md:text-4xl">Thiết kế để dùng mà không cần nhìn</h2>
          <ul className="mt-10 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-passenger-soft text-passenger">
                  <f.icon className="size-6" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-lg font-bold">{f.title}</h3>
                  <p className="mt-1 text-pretty text-muted-foreground">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="bg-muted/40">
          <div className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-2 [&>*]:min-w-0">
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight text-balance">Người sáng mắt cũng dùng được mỗi ngày</h2>
              <p className="mt-3 text-pretty text-lg text-muted-foreground">
                Cùng một ứng dụng, tắt chế độ khiếm thị là có bản đồ trạm quanh bạn, tìm đường, tra cứu tuyến và mã QR đi xe.
              </p>
              <Link href={APP} className="mt-4 inline-flex min-h-11 items-center gap-1.5 font-semibold text-passenger hover:underline">
                Xem bản đồ
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
            <NearbyArrivals />
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 py-16">
          <div className="flex flex-col items-start gap-6 rounded-3xl bg-passenger p-8 text-passenger-foreground md:flex-row md:items-center md:justify-between md:p-10">
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight">Thử một chuyến cùng SmartBus</h2>
              <p className="mt-2 text-lg">Không cần cài đặt. Mở ngay trên trình duyệt của điện thoại.</p>
            </div>
            <Link
              href={APP}
              className="inline-flex min-h-13 shrink-0 items-center gap-2 rounded-2xl bg-white px-6 font-semibold text-passenger hover:bg-passenger-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/50"
            >
              Mở ứng dụng
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl px-5 py-8 flex-col items-center gap-6 md:flex-row md:justify-between">
          <p className="text-center text-sm text-muted-foreground md:text-left">
            Dự án cải tiến công nghệ xe buýt, OISP 2026
            <br />
            Dữ liệu tuyến và trạm: hệ thống thông tin xe buýt TP.HCM
          </p>
          <div className="flex flex-col gap-3">
            {DEVICE_ROLES.map(({ href, icon: Icon, label }) => (
              <Link
                key={href}
                href={href}
                className="inline-flex min-h-12 items-center gap-2 rounded-2xl border-2 border-passenger/25 bg-white px-4 text-center text-sm font-semibold sm:px-5 sm:text-base text-passenger hover:border-passenger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40"
              >
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        </div>
      </footer>
    </div>
  )
}
