'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { Eye, EyeOff, Info, Loader2, Lock, LogIn, Phone, User, UserPlus } from 'lucide-react'
import { loginPassenger, registerPassenger, type FormState } from '@/app/hanh-khach/actions'

const FIELD = 'flex items-center gap-2 rounded-xl border bg-white px-3 focus-within:border-passenger focus-within:ring-2 focus-within:ring-passenger/20'
const INPUT = 'h-12 min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground'

function PasswordField({ id, label, autoComplete }: { id: string; label: string; autoComplete: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className={`${FIELD} pr-0`}>
        <Lock className="size-5 text-muted-foreground" aria-hidden="true" />
        <input id={id} name={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} required className={INPUT} />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          className="flex size-12 items-center justify-center text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="size-5" aria-hidden="true" /> : <Eye className="size-5" aria-hidden="true" />}
        </button>
      </div>
    </div>
  )
}

export function PassengerAuthForm({ mode, next }: { mode: 'login' | 'register'; next?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === 'login' ? loginPassenger : registerPassenger, {})
  const register = mode === 'register'

  return (
    <form action={action} className="flex flex-col gap-4">
      {next && <input type="hidden" name="next" value={next} />}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="phone" className="text-sm font-semibold">
          Số điện thoại
        </label>
        <div className={FIELD}>
          <Phone className="size-5 text-muted-foreground" aria-hidden="true" />
          <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required defaultValue={state.phone} placeholder="0901 234 567" className={INPUT} />
        </div>
      </div>

      {register && (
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
      )}

      <PasswordField id="password" label="Mật khẩu" autoComplete={register ? 'new-password' : 'current-password'} />
      {!register && (
        <Link href="/hanh-khach/quen-mat-khau" className="-mt-2 self-end text-sm font-semibold text-passenger hover:underline">
          Quên mật khẩu?
        </Link>
      )}
      {register && <PasswordField id="confirm" label="Nhập lại mật khẩu" autoComplete="new-password" />}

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
        {pending ? (
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
        ) : register ? (
          <UserPlus className="size-5" aria-hidden="true" />
        ) : (
          <LogIn className="size-5" aria-hidden="true" />
        )}
        {register ? 'Tạo tài khoản' : 'Đăng nhập'}
      </button>

      <p className="text-center text-sm text-muted-foreground">
        {register ? 'Đã có tài khoản? ' : 'Chưa có tài khoản? '}
        <Link
          href={register ? '/hanh-khach/dang-nhap' : `/hanh-khach/dang-ky${next ? `?next=${encodeURIComponent(next)}` : ''}`}
          className="font-semibold text-passenger hover:underline"
        >
          {register ? 'Đăng nhập' : 'Đăng ký'}
        </Link>
      </p>

      {!register && process.env.NODE_ENV === 'development' && (
        <p className="flex gap-3 rounded-xl bg-passenger-soft p-4 text-sm text-passenger">
          <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <span>
            Tài khoản thử nghiệm: <strong>0900000001</strong> / <strong>oisp2026</strong>
          </span>
        </p>
      )}
    </form>
  )
}
