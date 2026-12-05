import { riderBadges } from '@/lib/rider'
import { cn } from '@/lib/utils'

const TONE = {
  green: 'bg-emerald-100 text-emerald-800',
  blue: 'bg-sky-100 text-sky-800',
  amber: 'bg-amber-100 text-amber-900',
} as const

export function RiderBadges({ profile, className }: { profile: Parameters<typeof riderBadges>[0]; className?: string }) {
  const badges = riderBadges(profile)
  if (badges.length === 0) return null
  return (
    <ul className={cn('flex flex-wrap gap-1.5', className)}>
      {badges.map((b) => (
        <li key={b.label} className={cn('rounded-full px-2.5 py-1 text-xs font-bold', TONE[b.tone])}>
          {b.label}
        </li>
      ))}
    </ul>
  )
}
