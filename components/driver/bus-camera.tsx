'use client'

import { useEffect, useState } from 'react'
import { BusFront } from 'lucide-react'
import { checkOwnBusCamera, claimOwnBusCamera } from '@/app/tai-xe/actions'
import { CameraStation } from '@/components/camera/camera-station'
import type { BusCameraState, CameraOption } from '@/lib/server/cameras'
import { OFFLINE, tryAction } from '@/lib/try-action'

/** The key this device got when it became a bus camera, so that next time it is recognised. */
const KEY = 'smartbus:bus-camera-key'

function readKey() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

function saveKey(key: string | null) {
  try {
    if (key) localStorage.setItem(KEY, key)
    else localStorage.removeItem(KEY)
  } catch {
    // Storage is blocked: the camera still works until the page is closed.
  }
}

function otherCamera(state: Extract<BusCameraState, { status: 'taken' }>) {
  if (state.active) return 'Một camera khác đang đếm khách trên xe này.'
  if (!state.lastSeenAt) return 'Xe này đã đăng ký một camera khác, nhưng camera đó chưa gửi số liệu lần nào.'
  const at = new Date(state.lastSeenAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
  return `Xe này đã có camera khác, gửi số liệu lần cuối lúc ${at}.`
}

/** A signed-in driver uses this device as the camera of their own bus. The key is fetched for them and never shown. */
export function BusCamera({ camera, autoStart }: { camera: CameraOption; autoStart: boolean }) {
  const [state, setState] = useState<BusCameraState | null>(null)
  const [replaced, setReplaced] = useState(false)
  const taken = state?.status === 'taken' ? state : null

  async function check() {
    const next = await tryAction(() => checkOwnBusCamera(readKey()), null)
    setState(next)
  }

  useEffect(() => {
    void check()
  }, [])

  async function connect() {
    // Taking over is only ever done after the notice below was on screen.
    const res = await tryAction(() => claimOwnBusCamera(readKey(), taken !== null), { ok: false as const, error: OFFLINE })
    if (res.ok) {
      saveKey(res.key)
      setState({ status: 'mine' })
      setReplaced(false)
      return res
    }
    if ('error' in res) return res
    setState(res.state)
    return { ok: false as const }
  }

  return (
    <CameraStation
      camera={camera}
      connect={connect}
      onRejected={() => {
        saveKey(null)
        setReplaced(true)
        void check()
      }}
      back="/tai-xe"
      autoStart={autoStart && state !== null && !taken}
      startLabel={taken ? 'Thay bằng thiết bị này' : undefined}
    >
      <div className="flex items-start gap-3">
        <BusFront className="mt-0.5 size-6 shrink-0 text-emerald-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">Thiết bị này sẽ là camera của</p>
          <p className="font-bold">{camera.label}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Bạn đặt máy sao cho thấy khoang khách. Trong lúc làm camera, máy này không hiện bản đồ, SOS và yêu cầu hỗ trợ, nên bạn dùng một máy khác để lái nhé.
          </p>
        </div>
      </div>
      {replaced && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
          Camera của xe đã được chuyển sang thiết bị khác, nên máy này ngừng đếm.
        </p>
      )}
      {taken && (
        <p role="status" className="rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-900">
          {otherCamera(taken)} Nếu bạn dùng thiết bị này, camera kia sẽ ngừng gửi số liệu.
        </p>
      )}
    </CameraStation>
  )
}
