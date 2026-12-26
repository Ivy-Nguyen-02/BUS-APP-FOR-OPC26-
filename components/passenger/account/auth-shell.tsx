import { ArrowLeft, UserRound } from 'lucide-react'
import { BackLink } from '@/components/back-link'

/** Centered layout shared by the passenger sign-in and sign-up pages. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col bg-white">
      <div className="p-4">
        <BackLink fallback="/hanh-khach" className="inline-flex items-center gap-1.5 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-muted">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Quay lại
        </BackLink>
      </div>
      <div className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex flex-col items-center text-center">
            <span className="mb-4 flex size-16 items-center justify-center rounded-2xl bg-passenger text-passenger-foreground shadow-lg shadow-passenger/20">
              <UserRound className="size-9" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-balance">{title}</h1>
            <p className="mt-1.5 text-sm text-pretty text-muted-foreground">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
    </main>
  )
}
