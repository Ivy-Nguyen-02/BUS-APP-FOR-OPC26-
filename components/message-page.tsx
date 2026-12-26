import { BusFront } from 'lucide-react'
import { BackLink } from '@/components/back-link'

/** A full page with one message, for errors and missing pages. */
export function MessagePage({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-white p-6 text-center">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-passenger text-passenger-foreground">
        <BusFront className="size-9" aria-hidden="true" />
      </span>
      <h1 className="text-2xl font-extrabold tracking-tight text-balance">{title}</h1>
      <p className="max-w-sm text-pretty text-muted-foreground">{text}</p>
      <div className="mt-2 flex w-full max-w-xs flex-col gap-3">
        {children}
        <BackLink fallback="/hanh-khach" className="flex h-12 items-center justify-center rounded-xl border font-semibold hover:bg-muted">
          Quay lại
        </BackLink>
      </div>
    </main>
  )
}
