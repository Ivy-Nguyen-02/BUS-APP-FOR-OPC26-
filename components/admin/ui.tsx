'use client'

import { useState } from 'react'
import { Check, Copy, KeyRound } from 'lucide-react'
import { cn } from '@/lib/utils'

export const INPUT = 'h-11 w-full rounded-xl border bg-white px-3 outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10 disabled:bg-muted'
export const PRIMARY = 'flex h-11 items-center justify-center gap-2 rounded-xl bg-foreground px-4 font-semibold text-background disabled:opacity-60'
export const SECONDARY = 'inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-muted disabled:opacity-60'

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function Message({ error, message }: { error?: string; message?: string }) {
  if (error) return <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>
  if (message) return <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">{message}</p>
  return null
}

/** A password or API key that is shown exactly once. */
export function SecretBox({ label, value, className }: { label: string; value: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div role="status" className={cn('rounded-xl border-2 border-amber-300 bg-amber-50 p-3 text-amber-950', className)}>
      <p className="flex items-center gap-1.5 text-xs font-semibold">
        <KeyRound className="size-3.5" aria-hidden="true" />
        {label} — chỉ hiện một lần, hãy lưu lại ngay
      </p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-white px-2 py-1.5 font-mono text-sm">{value}</code>
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true))}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-900 px-2.5 py-1.5 text-xs font-semibold text-white"
        >
          {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          {copied ? 'Đã copy' : 'Copy'}
        </button>
      </div>
    </div>
  )
}
