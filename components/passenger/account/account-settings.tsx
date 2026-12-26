'use client'

import { useActionState, useState } from 'react'
import { KeyRound, Loader2, Save, Settings, Trash2 } from 'lucide-react'
import { changePassword, deleteAccount, updateProfile, type AccountFormState } from '@/app/hanh-khach/account-actions'
import { formAction } from '@/lib/try-action'
import { cn } from '@/lib/utils'

const FIELD = 'h-11 w-full rounded-xl border px-3 outline-none focus:border-passenger focus:ring-2 focus:ring-passenger/20'

function Result({ state }: { state: AccountFormState }) {
  if (state.error) return <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{state.error}</p>
  if (state.message) return <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">{state.message}</p>
  return null
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <input {...props} className={FIELD} />
    </label>
  )
}

type Panel = 'profile' | 'password' | 'delete' | null

export function AccountSettings({ fullName, phone, nameLocked }: { fullName: string; phone: string; nameLocked: boolean }) {
  const [open, setOpen] = useState<Panel>(null)
  const [profile, saveProfile, savingProfile] = useActionState<AccountFormState, FormData>(formAction(updateProfile), {})
  const [password, savePassword, savingPassword] = useActionState<AccountFormState, FormData>(formAction(changePassword), {})
  const [removal, remove, removing] = useActionState<AccountFormState, FormData>(formAction(deleteAccount), {})

  const toggle = (panel: Panel) => setOpen((current) => (current === panel ? null : panel))
  const tab = (panel: Panel) =>
    cn('flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-muted', open === panel && 'bg-muted')

  return (
    <section aria-labelledby="settings-title" className="rounded-2xl border bg-white p-5">
      <h2 id="settings-title" className="flex items-center gap-2 text-lg font-bold">
        <Settings className="size-5 text-passenger" aria-hidden="true" />
        Cài đặt tài khoản
      </h2>

      <div className="mt-3 flex flex-col gap-1">
        <button type="button" aria-expanded={open === 'profile'} onClick={() => toggle('profile')} className={tab('profile')}>
          <Save className="size-4" aria-hidden="true" />
          Thông tin cá nhân
        </button>
        {open === 'profile' && (
          <form action={saveProfile} className="flex flex-col gap-3 px-3 pb-3">
            <Field label="Số điện thoại" value={phone} disabled readOnly />
            <Field label="Họ và tên" name="fullName" defaultValue={fullName} disabled={nameLocked} required />
            {nameLocked ? (
              <p className="text-xs text-muted-foreground">Họ tên lấy theo CCCD đã liên kết. Huỷ liên kết CCCD nếu cần sửa.</p>
            ) : (
              <button type="submit" disabled={savingProfile} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground disabled:opacity-60">
                {savingProfile && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                Lưu
              </button>
            )}
            <Result state={profile} />
          </form>
        )}

        <button type="button" aria-expanded={open === 'password'} onClick={() => toggle('password')} className={tab('password')}>
          <KeyRound className="size-4" aria-hidden="true" />
          Đổi mật khẩu
        </button>
        {open === 'password' && (
          <form action={savePassword} className="flex flex-col gap-3 px-3 pb-3">
            <Field label="Mật khẩu hiện tại" name="current" type="password" autoComplete="current-password" required />
            <Field label="Mật khẩu mới" name="next" type="password" autoComplete="new-password" minLength={8} required />
            <Field label="Nhập lại mật khẩu mới" name="confirm" type="password" autoComplete="new-password" minLength={8} required />
            <button type="submit" disabled={savingPassword} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-passenger font-semibold text-passenger-foreground disabled:opacity-60">
              {savingPassword && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Đổi mật khẩu
            </button>
            <Result state={password} />
          </form>
        )}

        <button type="button" aria-expanded={open === 'delete'} onClick={() => toggle('delete')} className={cn(tab('delete'), 'text-red-700')}>
          <Trash2 className="size-4" aria-hidden="true" />
          Xoá tài khoản
        </button>
        {open === 'delete' && (
          <form action={remove} className="flex flex-col gap-3 px-3 pb-3">
            <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
              Xoá vĩnh viễn tài khoản, dữ liệu CCCD đã liên kết và các yêu cầu xác thực sinh viên. Không thể khôi phục.
            </p>
            <Field label="Mật khẩu" name="password" type="password" autoComplete="current-password" required />
            <Field label='Gõ "XOA" để xác nhận' name="confirmText" autoComplete="off" required />
            <button type="submit" disabled={removing} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-red-600 font-semibold text-white disabled:opacity-60">
              {removing && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Xoá tài khoản vĩnh viễn
            </button>
            <Result state={removal} />
          </form>
        )}
      </div>
    </section>
  )
}
