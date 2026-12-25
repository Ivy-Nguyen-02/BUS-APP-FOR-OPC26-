'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  BusFront,
  Camera,
  ChevronRight,
  MapPinned,
  MonitorPlay,
  QrCode,
  Route,
  Search,
  ShieldCheck,
  Star,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { AccessibilityToggle } from '@/components/accessibility-toggle'
import { RoleSelect } from '@/components/role/role-select'
import { useAccessibilityMode } from '@/lib/persistent-store'
import { useNow } from '@/lib/use-now'
import { cn } from '@/lib/utils'
import { NearbyArrivals } from './nearby-arrivals'

const ACTIONS: { href: string; label: string; hint: string; icon: LucideIcon }[] = [
  { href: '/hanh-khach', label: 'Xe sắp đến', hint: 'Trạm gần bạn', icon: MapPinned },
  { href: '/hanh-khach?tab=plan', label: 'Tìm đường', hint: 'Đi từ đâu đến đâu', icon: Route },
  { href: '/hanh-khach?tab=routes', label: 'Tuyến xe', hint: 'Giờ chạy, giá vé', icon: BusFront },
  { href: '/hanh-khach?tab=favorites', label: 'Yêu thích', hint: 'Tuyến đã lưu', icon: Star },
  { href: '/hanh-khach/ma-qr', label: 'Mã QR đi xe', hint: 'Dùng khi lên xe', icon: QrCode },
  { href: '/tram', label: 'Bảng điện tử', hint: 'Màn hình tại trạm', icon: MonitorPlay },
]

const OTHER_ROLES: { href: string; title: string; text: string; icon: LucideIcon }[] = [
  { href: '/tai-xe/dang-nhap', title: 'Tài xế', text: 'Đăng nhập để xem lộ trình, Camera AI và báo sự cố', icon: BusFront },
  { href: '/quan-tri', title: 'Điều hành', text: 'Quản lý xe, tài xế và tài khoản', icon: ShieldCheck },
  { href: '/camera', title: 'Camera AI tại trạm', text: 'Dùng thiết bị này để đếm khách đang chờ', icon: Camera },
]

function greeting(now: number | null) {
  if (now === null) return 'Xin chào'
  const hour = new Date(now).getHours()
  return hour < 11 ? 'Chào buổi sáng' : hour < 14 ? 'Chào buổi trưa' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối'
}

export function HomeScreen({ name }: { name: string | null }) {
  const router = useRouter()
  const [a11y] = useAccessibilityMode()
  const now = useNow(60_000)

  // Accessibility mode keeps the two large spoken buttons.
  if (a11y) return <RoleSelect />

  return (
    <div className="flex min-h-dvh flex-col bg-muted/40">
      <header className="sticky top-0 z-50 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-2.5" aria-label="SmartBus – trang giới thiệu">
            <span className="flex size-10 items-center justify-center rounded-xl bg-passenger text-passenger-foreground">
              <BusFront className="size-5" aria-hidden="true" />
            </span>
            <span className="leading-tight">
              <span className="block text-lg font-extrabold tracking-tight">SmartBus</span>
              <span className="hidden text-xs text-muted-foreground sm:block">Xe buýt thông minh</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <AccessibilityToggle onEnabledMessage="Đã bật chế độ hỗ trợ khiếm thị. Màn hình có hai nút lớn. Nút màu xanh lá phía trên dành cho hành khách. Nút màu xanh dương phía dưới dành cho tài xế." />
            <Link
              href={name ? '/hanh-khach/tai-khoan' : '/hanh-khach/dang-nhap?next=/trang-chu'}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-full border border-passenger/30 bg-white px-3 text-sm font-semibold text-passenger hover:bg-passenger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-passenger focus-visible:ring-offset-2 sm:px-4"
            >
              <UserRound className="size-4" aria-hidden="true" />
              <span className={cn(!name && 'max-sm:sr-only')}>{name ? 'Tài khoản' : 'Đăng nhập'}</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-7 px-4 pb-12 pt-6">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{greeting(now)}{name ? ',' : ''}</p>
          <h1 className="text-3xl font-extrabold tracking-tight text-balance md:text-4xl">{name ?? 'Hôm nay bạn đi đâu?'}</h1>
          {name && <p className="mt-1 text-muted-foreground">Hôm nay bạn đi đâu?</p>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            const value = new FormData(e.currentTarget).get('q')?.toString().trim() ?? ''
            router.push(value ? `/hanh-khach?tab=plan&den=${encodeURIComponent(value)}` : '/hanh-khach?tab=plan')
          }}
          className="flex items-center gap-2 rounded-2xl border bg-white p-1.5 pl-4 shadow-sm focus-within:border-passenger focus-within:ring-2 focus-within:ring-passenger/20"
        >
          <Search className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="home-search" className="sr-only">
            Bạn muốn đi đâu?
          </label>
          <input
            id="home-search"
            name="q"
            placeholder="Bạn muốn đi đâu?"
            className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          <button type="submit" className="h-11 rounded-xl bg-passenger px-5 text-sm font-semibold text-passenger-foreground hover:bg-passenger/90">
            Tìm
          </button>
        </form>

        <div className="grid gap-7 lg:grid-cols-2 lg:items-start">
          <section aria-labelledby="home-actions-heading">
            <h2 id="home-actions-heading" className="mb-3 text-lg font-bold">
              Lối tắt
            </h2>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {ACTIONS.map((a) => (
                <li key={a.href}>
                  <Link
                    href={a.href}
                    className="flex h-full min-h-28 flex-col gap-3 rounded-2xl border bg-white p-4 shadow-sm transition-colors hover:border-passenger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-passenger-soft text-passenger">
                      <a.icon className="size-5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block font-semibold">{a.label}</span>
                      <span className="block text-xs text-muted-foreground">{a.hint}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <NearbyArrivals className="border border-border" />
        </div>

        <section aria-labelledby="home-roles-heading">
          <h2 id="home-roles-heading" className="mb-3 text-lg font-bold">
            Bạn không phải hành khách?
          </h2>
          <ul className="grid gap-3 md:grid-cols-3">
            {OTHER_ROLES.map((r) => (
              <li key={r.href}>
                <Link
                  href={r.href}
                  className="group flex h-full items-center gap-3 rounded-2xl border-2 border-driver/25 bg-white p-4 shadow-sm transition-colors hover:border-driver focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-driver/40"
                >
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-driver text-driver-foreground">
                    <r.icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-driver">{r.title}</span>
                    <span className="block text-pretty text-sm text-muted-foreground">{r.text}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-driver transition-transform group-hover:translate-x-1" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="pb-6 text-center text-xs text-muted-foreground">Dự án cải tiến công nghệ xe buýt · OISP 2026</footer>
    </div>
  )
}
