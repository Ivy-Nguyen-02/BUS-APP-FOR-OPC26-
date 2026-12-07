'use client'

import { useActionState, useState, useTransition } from 'react'
import { BusFront, Camera, Loader2, Save } from 'lucide-react'
import { createVehicle, rotateVehicleCameraKey, updateVehicle, type AdminFormState, type RowResult } from '@/app/quan-tri/account-actions'
import { cn } from '@/lib/utils'
import { Field, INPUT, Message, PRIMARY, SECONDARY, SecretBox } from './ui'

export type RouteOption = { number: string; name: string }
export type VehicleRow = { id: string; plate: string; routeNumber: string; seats: number; standing: number; drivers: number; hasCamera: boolean }

function RouteSelect({ routes, ...props }: { routes: RouteOption[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props}>
      {routes.map((r) => (
        <option key={r.number} value={r.number}>
          {r.number} · {r.name}
        </option>
      ))}
    </select>
  )
}

export function CreateVehicleForm({ routes }: { routes: RouteOption[] }) {
  const [state, action, pending] = useActionState<AdminFormState, FormData>(createVehicle, {})
  return (
    <form action={action} className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2">
      <h2 className="flex items-center gap-2 font-bold sm:col-span-2">
        <BusFront className="size-5" aria-hidden="true" />
        Thêm xe buýt
      </h2>
      <Field label="Mã xe" hint="Mã camera AI trên xe gửi lên, ví dụ BUS_03">
        <input name="id" required autoComplete="off" placeholder="BUS_03" className={cn(INPUT, 'uppercase')} />
      </Field>
      <Field label="Biển số">
        <input name="plate" required autoComplete="off" placeholder="51B-123.45" className={cn(INPUT, 'uppercase')} />
      </Field>
      <Field label="Tuyến">
        <RouteSelect routes={routes} name="routeNumber" required defaultValue="08" className={INPUT} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Chỗ ngồi">
          <input name="seats" type="number" min={1} max={120} required defaultValue={30} className={INPUT} />
        </Field>
        <Field label="Chỗ đứng">
          <input name="standing" type="number" min={0} max={150} required defaultValue={20} className={INPUT} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm font-semibold sm:col-span-2">
        <input type="checkbox" name="withCamera" defaultChecked className="size-4" />
        Tạo luôn camera AI cho xe (khoá API hiện một lần)
      </label>
      <div className="flex flex-col gap-3 sm:col-span-2">
        <Message error={state.error} message={state.message} />
        {state.secret && <SecretBox {...state.secret} />}
        <button type="submit" disabled={pending} className={cn(PRIMARY, 'self-start')}>
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Thêm xe
        </button>
      </div>
    </form>
  )
}

export function VehicleEditor({ vehicle, routes }: { vehicle: VehicleRow; routes: RouteOption[] }) {
  const [routeNumber, setRouteNumber] = useState(vehicle.routeNumber)
  const [seats, setSeats] = useState(vehicle.seats)
  const [standing, setStanding] = useState(vehicle.standing)
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<RowResult | null>(null)
  const dirty = routeNumber !== vehicle.routeNumber || seats !== vehicle.seats || standing !== vehicle.standing
  const run = (action: () => Promise<RowResult>) => startTransition(async () => setResult(await action()))

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-2 text-xs">
        <label className="flex flex-col gap-1 font-semibold">
          Tuyến
          <RouteSelect routes={routes} value={routeNumber} onChange={(e) => setRouteNumber(e.target.value)} className="h-8 max-w-56 rounded-lg border bg-white px-2" />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Ngồi
          <input type="number" min={1} max={120} value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="h-8 w-16 rounded-lg border px-2" />
        </label>
        <label className="flex flex-col gap-1 font-semibold">
          Đứng
          <input type="number" min={0} max={150} value={standing} onChange={(e) => setStanding(Number(e.target.value))} className="h-8 w-16 rounded-lg border px-2" />
        </label>
        <button type="button" disabled={!dirty || pending} onClick={() => run(() => updateVehicle(vehicle.id, routeNumber, seats, standing))} className={SECONDARY}>
          <Save className="size-3.5" aria-hidden="true" />
          Lưu
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!vehicle.hasCamera || window.confirm(`Tạo khoá mới cho camera ${vehicle.id}? Khoá cũ sẽ ngừng hoạt động.`)) run(() => rotateVehicleCameraKey(vehicle.id))
          }}
          className={SECONDARY}
        >
          <Camera className="size-3.5" aria-hidden="true" />
          {vehicle.hasCamera ? 'Tạo khoá camera mới' : 'Tạo camera AI'}
        </button>
        {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />}
      </div>
      {result && !result.ok && <Message error={result.error} />}
      {result?.ok && result.message && <Message message={result.message} />}
      {result?.ok && result.secret && <SecretBox {...result.secret} />}
    </div>
  )
}
