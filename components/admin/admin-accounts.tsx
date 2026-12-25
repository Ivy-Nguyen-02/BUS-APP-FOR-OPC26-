'use client'

import { useActionState, useState, useTransition } from 'react'
import { KeyRound, Loader2, Lock, LockOpen, ShieldPlus } from 'lucide-react'
import {
  changeOwnAdminPassword,
  createAdmin,
  resetAdminPassword,
  setAdminActive,
  type AdminFormState,
  type RowResult,
} from '@/app/quan-tri/account-actions'
import { cn } from '@/lib/utils'
import { Field, INPUT, Message, PRIMARY, SECONDARY, SecretBox } from './ui'

export function CreateAdminForm() {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(createAdmin, {})
  return (
    <form action={action} className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-3">
      <h2 className="flex items-center gap-2 font-bold sm:col-span-3">
        <ShieldPlus className="size-5" aria-hidden="true" />
        Tạo quản trị viên
      </h2>
      <Field label="Tên đăng nhập">
        <input name="username" required autoComplete="off" placeholder="tranthib" className={INPUT} />
      </Field>
      <Field label="Tên hiển thị">
        <input name="displayName" required placeholder="Trần Thị B" className={INPUT} />
      </Field>
      <Field label="Mật khẩu" hint="Để trống để tạo ngẫu nhiên">
        <input name="password" type="text" autoComplete="new-password" placeholder="(tự tạo)" className={INPUT} />
      </Field>
      <div className="flex flex-col gap-3 sm:col-span-3">
        <Message error={state.error} message={state.message} />
        {state.secret && <SecretBox {...state.secret} />}
        <button type="submit" disabled={pending} className={cn(PRIMARY, 'self-start')}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Tạo tài khoản
        </button>
      </div>
    </form>
  )
}

export function AdminRowActions({ admin }: { admin: { id: number; username: string; active: boolean } }) {
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<RowResult | null>(null)
  const run = (action: () => Promise<RowResult>) => startTransition(async () => setResult(await action()))
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Đặt lại mật khẩu cho ${admin.username}? Người đó sẽ bị đăng xuất.`)) run(() => resetAdminPassword(admin.id))
          }}
          className={SECONDARY}
        >
          <KeyRound className="size-3.5" aria-hidden="true" />
          Đặt lại mật khẩu
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => setAdminActive(admin.id, !admin.active))}
          className={cn(SECONDARY, admin.active ? 'text-red-700' : 'text-emerald-700')}
        >
          {admin.active ? <Lock className="size-3.5" aria-hidden="true" /> : <LockOpen className="size-3.5" aria-hidden="true" />}
          {admin.active ? 'Khoá' : 'Mở khoá'}
        </button>
      </div>
      {result && !result.ok && <Message error={result.error} />}
      {result?.ok && result.secret && <SecretBox {...result.secret} />}
    </div>
  )
}

export function ChangeOwnPasswordForm() {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(changeOwnAdminPassword, {})
  return (
    <form action={action} className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-3">
      <h2 className="flex items-center gap-2 font-bold sm:col-span-3">
        <KeyRound className="size-5" aria-hidden="true" />
        Đổi mật khẩu của tôi
      </h2>
      <Field label="Mật khẩu hiện tại">
        <input name="current" type="password" autoComplete="current-password" required className={INPUT} />
      </Field>
      <Field label="Mật khẩu mới">
        <input name="next" type="password" autoComplete="new-password" minLength={8} required className={INPUT} />
      </Field>
      <Field label="Nhập lại mật khẩu mới">
        <input name="confirm" type="password" autoComplete="new-password" minLength={8} required className={INPUT} />
      </Field>
      <div className="flex flex-col gap-3 sm:col-span-3">
        <Message error={state.error} message={state.message} />
        <button type="submit" disabled={pending} className={cn(PRIMARY, 'self-start')}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Đổi mật khẩu
        </button>
      </div>
    </form>
  )
}
