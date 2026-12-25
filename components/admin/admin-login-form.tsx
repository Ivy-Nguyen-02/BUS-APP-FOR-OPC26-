'use client'

import { useActionState } from 'react'
import { Info, Loader2, LogIn } from 'lucide-react'
import { loginAdmin, type AdminLoginState } from '@/app/quan-tri/actions'

const INPUT = 'h-12 w-full rounded-xl border px-3 outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10'

export function AdminLoginForm() {
  const [state, action, pending] = useActionState<AdminLoginState, FormData>(loginAdmin, {})
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Tên đăng nhập</span>
        <input name="username" autoComplete="username" required defaultValue={state.username} className={INPUT} />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Mật khẩu</span>
        <input name="password" type="password" autoComplete="current-password" required className={INPUT} />
      </label>
      {state.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-foreground font-semibold text-background disabled:opacity-70">
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <LogIn className="size-5" aria-hidden="true" />}
        Đăng nhập
      </button>
      {process.env.NODE_ENV === 'development' && (
        <p className="flex gap-3 rounded-xl bg-muted p-4 text-sm">
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>
            Tài khoản thử nghiệm: <strong>admin</strong> / <strong>oisp2026</strong>
          </span>
        </p>
      )}
    </form>
  )
}
