'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BusFront, Eye, GraduationCap, ShieldCheck, UserRound } from 'lucide-react'
import { cn } from '@/lib/utils'

const ITEMS = [
  { href: '/quan-tri', label: 'Xác thực sinh viên', icon: GraduationCap },
  { href: '/quan-tri/khach-cho', label: 'Khách khiếm thị đang chờ', icon: Eye },
  { href: '/quan-tri/tai-xe', label: 'Tài xế', icon: UserRound },
  { href: '/quan-tri/xe', label: 'Xe buýt', icon: BusFront },
  { href: '/quan-tri/quan-tri-vien', label: 'Quản trị viên', icon: ShieldCheck },
]

export function AdminNav() {
  const pathname = usePathname()
  return (
    <nav aria-label="Quản trị" className="flex gap-1 overflow-x-auto border-b bg-white px-3">
      {ITEMS.map((item) => {
        const active = pathname === item.href
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-sm font-semibold',
              active ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <item.icon className="size-4" aria-hidden="true" />
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
