import Image from 'next/image'
import { cn } from '@/lib/utils'

/** The logo; decorative, since the name is always written or labelled beside it. */
export function Logo({ className }: { className?: string }) {
  return <Image src="/logo.webp" alt="" width={320} height={267} loading="eager" className={cn('w-auto max-w-none shrink-0', className)} />
}
