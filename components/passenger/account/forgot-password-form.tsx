'use client'

import { useActionState, useState } from 'react'
import { KeyRound, Loader2, Phone, Send } from 'lucide-react'
import { BackLink } from '@/components/back-link'
import { PasswordField } from '@/components/account/fields'
import { formAction } from '@/lib/try-action'
import { requestPasswordReset, resetPassword, type ResetState } from '@/app/hanh-khach/account-actions'

const FIELD = 'h-12 w-full rounded-xl border bg-white px-3 outline-none focus:border-passenger focus:ring-2 focus:ring-passenger/20'
const BUTTON = 'flex h-12 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground hover:bg-passenger/90 disabled:opacity-70'

function Alert({ state }: { state: ResetState }) {
  return (
    <>
      {state.error && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-700">
          {state.error}
        </p>
      )}
      {state.message && !state.error && (
        <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-800">
          {state.message}
        </p>
      )}
    </>
  )
}

export function ForgotPasswordForm() {
  const [changing, setChanging] = useState(false)
  /** The message shown is the answer to what was pressed last. */
  const [last, setLast] = useState<'request' | 'reset'>('request')
  const [sent, request, requesting] = useActionState<ResetState, FormData>(formAction(requestPasswordReset), { step: 'phone' })
  const [reset, submit, resetting] = useActionState<ResetState, FormData>(formAction(resetPassword), { step: 'code' })

  if (sent.step !== 'code' || changing) {
    return (
      <form action={request} onSubmit={() => setChanging(false)} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Số điện thoại đã đăng ký</span>
          <span className="relative">
            <Phone className="absolute left-3 top-3.5 size-5 text-muted-foreground" aria-hidden="true" />
            <input name="phone" type="tel" inputMode="tel" autoComplete="tel" required defaultValue={sent.phone} placeholder="0901 234 567" className={`${FIELD} pl-10`} />
          </span>
        </label>
        <Alert state={sent} />
        <button type="submit" disabled={requesting} className={BUTTON}>
          {requesting ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Send className="size-5" aria-hidden="true" />}
          Gửi mã qua SMS
        </button>
        <BackLink fallback="/dang-nhap" named className="py-3 text-center text-sm font-semibold text-passenger hover:underline">
          Quay lại đăng nhập
        </BackLink>
      </form>
    )
  }

  const devCode = last === 'reset' ? (reset.devCode ?? sent.devCode) : sent.devCode
  return (
    <form action={submit} onSubmit={(e) => setLast((e.nativeEvent as SubmitEvent).submitter?.dataset.resend ? 'request' : 'reset')} className="flex flex-col gap-4">
      <input type="hidden" name="phone" value={sent.phone} />
      {devCode && <input type="hidden" name="devCode" value={devCode} />}
      <Alert state={last === 'reset' && reset.error ? reset : sent} />
      {devCode && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Mã (chỉ hiện khi chạy local): <strong className="font-mono text-base tracking-widest">{devCode}</strong>
        </p>
      )}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">Mã 6 số</span>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required placeholder="••••••" className={`${FIELD} font-mono text-lg tracking-[0.4em]`} />
      </label>
      <PasswordField id="next" label="Mật khẩu mới" autoComplete="new-password" hint="Ít nhất 8 ký tự." />
      <PasswordField id="confirm" label="Nhập lại mật khẩu mới" autoComplete="new-password" />
      <button type="submit" disabled={resetting} className={BUTTON}>
        {resetting ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <KeyRound className="size-5" aria-hidden="true" />}
        Đặt mật khẩu mới
      </button>
      {/* Sends this form's phone to step 1 again; skips the required code/password fields. */}
      <button type="submit" data-resend="true" formAction={request} formNoValidate disabled={requesting} className="py-3 text-center text-sm font-semibold text-passenger hover:underline">
        Gửi lại mã
      </button>
      <button type="button" onClick={() => setChanging(true)} className="py-3 text-center text-sm font-semibold text-passenger hover:underline">
        Đổi số điện thoại
      </button>
      <BackLink fallback="/dang-nhap" named className="py-3 text-center text-sm font-semibold text-passenger hover:underline">
        Quay lại đăng nhập
      </BackLink>
    </form>
  )
}
