'use client'

import { useActionState, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, BusFront, Info, Loader2, LogIn, UserRound } from 'lucide-react'
import { login, type LoginRole, type LoginState } from '@/app/dang-nhap/actions'
import { formAction } from '@/lib/try-action'
import { cn } from '@/lib/utils'
import { FIELD, INPUT, PasswordField } from './fields'

const ROLES = {
  passenger: { name: 'Hành khách', icon: UserRound, active: 'text-passenger', button: 'bg-passenger text-passenger-foreground hover:bg-passenger/90', field: 'Số điện thoại', placeholder: '0901 234 567', home: '/hanh-khach', sample: '0900000001' },
  driver: { name: 'Tài xế', icon: BusFront, active: 'text-driver', button: 'bg-driver text-driver-foreground hover:bg-driver/90', field: 'Tên đăng nhập', placeholder: 'Do đơn vị điều hành cấp', home: '/tai-xe', sample: 'busapp' },
}

const submit = formAction(login, (data) => ({ account: String(data.get('account') ?? ''), role: data.get('role') as LoginRole }))

type Props = {
  next?: string
  startAs: LoginRole
  /** Apps this browser is already signed in to: those need no password again. */
  signedIn: Record<LoginRole, boolean>
}

export function LoginForm({ next, startAs, signedIn }: Props) {
  const [role, setRole] = useState<LoginRole>(startAs)
  const [state, action, pending] = useActionState<LoginState, FormData>(submit, {})
  const chosen = ROLES[role]
  // What was said about one kind of account is not about the other.
  const answer = state.role === role ? state : {}

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Đăng nhập với tư cách" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {(Object.keys(ROLES) as LoginRole[]).map((id) => {
          const { name, icon: Icon, active } = ROLES[id]
          return (
            <button
              key={id}
              type="button"
              aria-pressed={role === id}
              disabled={pending}
              onClick={() => setRole(id)}
              className={cn(
                'flex h-12 items-center justify-center gap-2 rounded-lg text-sm font-semibold',
                role === id ? `bg-white shadow-sm ${active}` : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              {name}
            </button>
          )
        })}
      </div>

      {signedIn[role] ? (
        <>
          <p className="text-center text-sm text-muted-foreground">Bạn đang đăng nhập với tư cách {chosen.name.toLowerCase()}.</p>
          <Link href={chosen.home} className={cn('flex h-12 items-center justify-center gap-2 rounded-xl font-semibold', chosen.button)}>
            Tiếp tục
            <ArrowRight className="size-5" aria-hidden="true" />
          </Link>
        </>
      ) : (
        // A new form for each kind of account, so nothing typed for one is sent for the other.
        <form key={role} action={action} className="flex flex-col gap-4">
          <input type="hidden" name="role" value={role} />
          {next && <input type="hidden" name="next" value={next} />}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="account" className="text-sm font-semibold">
              {chosen.field}
            </label>
            <div className={FIELD}>
              <chosen.icon className="size-5 text-muted-foreground" aria-hidden="true" />
              <input
                id="account"
                name="account"
                inputMode={role === 'passenger' ? 'tel' : undefined}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                defaultValue={answer.account}
                placeholder={chosen.placeholder}
                className={INPUT}
              />
            </div>
          </div>

          <PasswordField id="password" label="Mật khẩu" autoComplete="current-password" />
          {role === 'passenger' ? (
            <Link href="/hanh-khach/quen-mat-khau" className="-my-3 self-end py-3 text-sm font-semibold text-passenger hover:underline">
              Quên mật khẩu?
            </Link>
          ) : (
            <p className="text-xs text-muted-foreground">Quên mật khẩu? Liên hệ đơn vị điều hành để được cấp lại.</p>
          )}

          {answer.error && (
            <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
              {answer.error}
            </p>
          )}

          <button type="submit" disabled={pending} className={cn('mt-2 flex h-12 items-center justify-center gap-2 rounded-xl font-semibold disabled:opacity-70', chosen.button)}>
            {pending ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <LogIn className="size-5" aria-hidden="true" />}
            Đăng nhập
          </button>

          {role === 'passenger' && (
            <p className="text-center text-sm text-muted-foreground">
              Chưa có tài khoản?{' '}
              <Link href="/hanh-khach/dang-ky" className="inline-block py-3 font-semibold text-passenger hover:underline">
                Đăng ký
              </Link>
            </p>
          )}

          {process.env.NODE_ENV === 'development' && (
            <p className={cn('flex gap-3 rounded-xl p-4 text-sm', role === 'driver' ? 'bg-driver-soft text-driver' : 'bg-passenger-soft text-passenger')}>
              <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <span>
                Tài khoản thử nghiệm: <strong>{chosen.sample}</strong>, mật khẩu <strong>oisp2026</strong>
              </span>
            </p>
          )}
        </form>
      )}
    </div>
  )
}
