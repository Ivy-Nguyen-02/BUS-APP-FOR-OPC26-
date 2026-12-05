'use client'

import { useActionState, useState, useTransition } from 'react'
import { KeyRound, Loader2, Lock, LockOpen, UserPlus } from 'lucide-react'
import {
  changeDriverVehicle,
  createDriver,
  resetDriverPassword,
  setDriverActive,
  type AdminFormState,
  type RowResult,
} from '@/app/quan-tri/account-actions'
import { cn } from '@/lib/utils'
import { Field, INPUT, Message, PRIMARY, SECONDARY, SecretBox } from './ui'

export type VehicleOption = { id: string; plate: string; routeNumber: string }
export type DriverRow = { id: number; username: string; displayName: string; vehicleId: string; active: boolean }

const vehicleLabel = (v: VehicleOption) => `${v.plate} · tuyến ${v.routeNumber} (${v.id})`

export function CreateDriverForm({ vehicles }: { vehicles: VehicleOption[] }) {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(createDriver, {})
  return (
    <form action={action} className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2">
      <h2 className="flex items-center gap-2 font-bold sm:col-span-2">
        <UserPlus className="size-5" aria-hidden="true" />
        Tạo tài khoản tài xế
      </h2>
      <Field label="Tên đăng nhập" hint="Chữ thường không dấu, số, . _ -">
        <input name="username" required autoComplete="off" placeholder="nguyenvana" className={INPUT} />
      </Field>
      <Field label="Họ tên">
        <input name="displayName" required placeholder="Nguyễn Văn A" className={INPUT} />
      </Field>
      <Field label="Xe phụ trách">
        <select name="vehicleId" required defaultValue="" className={INPUT}>
          <option value="" disabled>
            Chọn xe…
          </option>
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {vehicleLabel(v)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Mật khẩu" hint="Để trống để tạo mật khẩu ngẫu nhiên">
        <input name="password" type="text" autoComplete="new-password" placeholder="(tự tạo)" className={INPUT} />
      </Field>
      <div className="flex flex-col gap-3 sm:col-span-2">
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

export function DriverRowActions({ driver, vehicles }: { driver: DriverRow; vehicles: VehicleOption[] }) {
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<RowResult | null>(null)
  const run = (action: () => Promise<RowResult>) => startTransition(async () => setResult(await action()))

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={`Xe của ${driver.username}`}
          value={driver.vehicleId}
          disabled={pending}
          onChange={(e) => run(() => changeDriverVehicle(driver.id, e.target.value))}
          className="h-8 rounded-lg border bg-white px-2 text-xs"
        >
          {vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {vehicleLabel(v)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (window.confirm(`Đặt lại mật khẩu cho ${driver.username}? Tài xế sẽ bị đăng xuất.`)) run(() => resetDriverPassword(driver.id))
          }}
          className={SECONDARY}
        >
          <KeyRound className="size-3.5" aria-hidden="true" />
          Đặt lại mật khẩu
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => setDriverActive(driver.id, !driver.active))}
          className={cn(SECONDARY, driver.active ? 'text-red-700' : 'text-emerald-700')}
        >
          {driver.active ? <Lock className="size-3.5" aria-hidden="true" /> : <LockOpen className="size-3.5" aria-hidden="true" />}
          {driver.active ? 'Khoá' : 'Mở khoá'}
        </button>
        {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />}
      </div>
      {result && !result.ok && <Message error={result.error} />}
      {result?.ok && result.message && <Message message={result.message} />}
      {result?.ok && result.secret && <SecretBox {...result.secret} />}
    </div>
  )
}
