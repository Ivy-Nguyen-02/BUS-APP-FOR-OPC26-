'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { Loader2, Phone, User, UserPlus } from 'lucide-react'
import { registerPassenger, type FormState } from '@/app/hanh-khach/actions'
import { FIELD, INPUT, PasswordField } from '@/components/account/fields'
import { formAction } from '@/lib/try-action'

const submit = formAction(registerPassenger, (data) => ({ phone: String(data.get('phone') ?? ''), fullName: String(data.get('fullName') ?? '') }))

export function RegisterForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(submit, {})
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="phone" className="text-sm font-semibold">
          Số điện thoại
        </label>
        <div className={FIELD}>
          <Phone className="size-5 text-muted-foreground" aria-hidden="true" />
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required defaultValue={state.phone} placeholder="0901 234 567" className={INPUT} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="fullName" className="text-sm font-semibold">
          Họ và tên
        </label>
        <div className={FIELD}>
          <User className="size-5 text-muted-foreground" aria-hidden="true" />
          <input id="fullName" name="fullName" autoComplete="name" required defaultValue={state.fullName} placeholder="Nguyễn Văn An" className={INPUT} />
        </div>
        <p className="text-xs text-muted-foreground">Sẽ được thay bằng họ tên trên CCCD khi bạn liên kết thẻ.</p>
      </div>

      <PasswordField id="password" label="Mật khẩu" autoComplete="new-password" hint="Ít nhất 8 ký tự." />
      <PasswordField id="confirm" label="Nhập lại mật khẩu" autoComplete="new-password" />

      {state.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="mt-2 flex h-12 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground hover:bg-passenger/90 disabled:opacity-70"
      >
        {pending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <UserPlus className="size-5" aria-hidden="true" />}
        Tạo tài khoản
      </button>

      <p className="text-center text-sm text-muted-foreground">
        Đã có tài khoản?{' '}
        <Link href="/dang-nhap" className="font-semibold text-passenger hover:underline">
          Đăng nhập
        </Link>
      </p>
    </form>
  )
}
