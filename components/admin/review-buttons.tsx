'use client'

import { useState, useTransition } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import { reviewStudentRequest } from '@/app/quan-tri/actions'

export function ReviewButtons({ requestId }: { requestId: number }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function decide(decision: 'approved' | 'rejected') {
    setError(null)
    startTransition(async () => {
      const res = await reviewStudentRequest(requestId, decision)
      if (!res.ok) setError(res.error)
    })
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <button type="button" disabled={pending} onClick={() => decide('approved')} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-60">
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
          Duyệt
        </button>
        <button type="button" disabled={pending} onClick={() => decide('rejected')} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-300 px-3 py-2 text-sm font-bold text-red-700 disabled:opacity-60">
          <X className="size-4" aria-hidden="true" />
          Từ chối
        </button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  )
}
