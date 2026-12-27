'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { BusFront, Loader2, LogIn, MapPin, QrCode } from 'lucide-react'
import type { CameraOption } from '@/lib/server/cameras'
import { normalizeSearch } from '@/lib/utils'
import { CameraStation } from './camera-station'

/** The camera this device was set up as, with its key. */
const PAIRED_KEY = 'smartbus:camera'
/** Setup links look like /camera#ma=<camera id>.<key>, as printed by scripts/add-camera.ts. */
const LINK_PREFIX = '#ma='

type Pairing = CameraOption & { key: string }

const BAD_LINK = 'Liên kết cài đặt này không đúng hoặc không còn dùng được. Bạn xin người phụ trách một liên kết mới nhé.'

function readPairing(): Pairing | null {
  try {
    const saved = JSON.parse(localStorage.getItem(PAIRED_KEY) ?? 'null')
    return saved?.id && saved.key && saved.label && (saved.kind === 'bus' || saved.kind === 'station') ? saved : null
  } catch {
    return null
  }
}

function savePairing(pairing: Pairing | null) {
  try {
    if (pairing) localStorage.setItem(PAIRED_KEY, JSON.stringify(pairing))
    else localStorage.removeItem(PAIRED_KEY)
  } catch {
    // Storage is blocked: the camera still works until the page is closed.
  }
}

/** Takes the setup code out of the address bar. The part after # is never sent to a server. */
function takeCode() {
  const { hash, pathname, search } = window.location
  if (!hash.startsWith(LINK_PREFIX)) return null
  window.history.replaceState(window.history.state, '', pathname + search)
  // Next.js follows replaceState only once it has started: without this it could put the old address back.
  setTimeout(() => window.history.replaceState(null, '', pathname + search))
  const code = hash.slice(LINK_PREFIX.length)
  return { id: code.slice(0, code.lastIndexOf('.')), key: code.slice(code.lastIndexOf('.') + 1) }
}

/** The camera a key belongs to, null when the server refuses the key, undefined when it cannot be reached. */
async function lookUp(key: string): Promise<CameraOption | null | undefined> {
  try {
    const res = await fetch('/api/cameras/me', { headers: { authorization: `Bearer ${key}` }, cache: 'no-store' })
    if (res.ok) return await res.json()
    return res.status === 401 ? null : undefined
  } catch {
    return undefined
  }
}

/** /camera: a device that was set up once with a link counts for its station; any other is told what to do. */
export function StationCamera({ samples }: { samples: CameraOption[] }) {
  const [ready, setReady] = useState(false)
  const [pairing, setPairing] = useState<Pairing | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  /** A setup code that could not be checked because the server was out of reach. */
  const [unchecked, setUnchecked] = useState<{ id: string; key: string } | null>(null)
  const latest = useRef(0)
  /** Taken from the address bar, but not dealt with yet. */
  const pending = useRef<{ id: string; key: string } | null>(null)

  async function check(code: { id: string; key: string } | null) {
    const turn = ++latest.current
    const saved = readPairing()
    const key = code?.key ?? saved?.key
    setNotice(null)
    setUnchecked(null)
    setReady(false)
    const found = key ? await lookUp(key).then((c) => (code && c && c.id !== code.id ? null : c)) : null
    if (turn !== latest.current) return
    pending.current = null
    if (key && found) {
      const next = { ...found, key }
      savePairing(next)
      setPairing(next)
    } else if (code) {
      // A camera set up earlier keeps working when a new link does not.
      setPairing(saved)
      if (found === null) setNotice(BAD_LINK)
      else setUnchecked(code)
    } else if (found === null && saved) forget(saved)
    // Out of reach: the device still knows which camera it is.
    else setPairing(saved)
    setReady(true)
  }

  function forget(old: CameraOption) {
    savePairing(null)
    setPairing(null)
    setNotice(`Thiết bị này không còn là camera của ${lowerFirst(old.label)}. Để dùng tiếp, bạn xin người phụ trách một liên kết cài đặt mới nhé.`)
  }

  useEffect(() => {
    pending.current = takeCode() ?? pending.current
    void check(pending.current)
    const onHashChange = () => {
      const code = takeCode()
      if (code) void check(code)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <CameraStation
      key={ready ? (pairing?.key ?? 'none') : 'checking'}
      camera={ready ? pairing : null}
      connect={async () => (pairing ? { ok: true, id: pairing.id, key: pairing.key } : { ok: false })}
      onRejected={() => pairing && forget(pairing)}
      back="/"
    >
      {!ready ? (
        <p role="status" className="flex items-center gap-2 text-sm font-semibold">
          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          Đang kiểm tra thiết bị…
        </p>
      ) : (
        <>
          {notice && (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">
              {notice}
            </p>
          )}
          {unchecked && (
            <div role="alert" className="flex flex-col gap-3 rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-900">
              Chưa kết nối được máy chủ để cài đặt camera. Bạn kiểm tra mạng rồi thử lại nhé.
              <button type="button" onClick={() => void check(unchecked)} className="h-11 rounded-xl border bg-white font-semibold text-foreground hover:bg-muted">
                Thử lại
              </button>
            </div>
          )}
          {pairing ? (
            <div className="flex items-start gap-3">
              {pairing.kind === 'bus' ? <BusFront className="mt-0.5 size-6 shrink-0 text-emerald-600" aria-hidden="true" /> : <MapPin className="mt-0.5 size-6 shrink-0 text-emerald-600" aria-hidden="true" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm text-muted-foreground">Thiết bị này là camera của</p>
                <p className="font-bold">{pairing.label}</p>
                <button
                  type="button"
                  onClick={() => {
                    if (!window.confirm('Gỡ camera khỏi thiết bị này? Muốn dùng lại, bạn cần mở lại liên kết cài đặt.')) return
                    savePairing(null)
                    setPairing(null)
                  }}
                  className="mt-1 text-sm font-semibold text-muted-foreground underline"
                >
                  Gỡ khỏi thiết bị này
                </button>
              </div>
            </div>
          ) : (
            !unchecked && <SetupHelp />
          )}
          {process.env.NODE_ENV === 'development' && !pairing && (
            <SamplePicker samples={samples} onPick={(sample) => void check({ id: sample.id, key: `dev-key-${sample.id}` })} />
          )}
        </>
      )}
    </CameraStation>
  )
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1)

function SetupHelp() {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-extrabold">Bạn muốn đặt camera ở đâu?</h2>
      <div className="flex items-start gap-3">
        <QrCode className="mt-0.5 size-6 shrink-0 text-emerald-600" aria-hidden="true" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="text-base font-bold">Ở trạm xe buýt</p>
          <p className="mt-0.5 text-muted-foreground">
            Trên thiết bị này, bạn mở liên kết cài đặt hoặc quét mã QR do người phụ trách SmartBus gửi. Chỉ cần làm một lần, lần sau mở trang là dùng được ngay.
          </p>
        </div>
      </div>
      <div className="flex items-start gap-3">
        <BusFront className="mt-0.5 size-6 shrink-0 text-emerald-600" aria-hidden="true" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="text-base font-bold">Trên xe buýt</p>
          <p className="mt-0.5 text-muted-foreground">Bạn đăng nhập tài khoản tài xế, thiết bị sẽ là camera của xe bạn đang lái.</p>
          <Link href="/dang-nhap?next=/tai-xe/camera" className="mt-3 flex h-12 items-center justify-center gap-2 rounded-xl border font-semibold hover:bg-muted">
            <LogIn className="size-5" aria-hidden="true" />
            Đăng nhập tài xế
          </Link>
        </div>
      </div>
    </div>
  )
}

/** On a developer's machine: the sample cameras of lib/db/seed.ts, whose keys are public. */
function SamplePicker({ samples, onPick }: { samples: CameraOption[]; onPick: (sample: CameraOption) => void }) {
  const [query, setQuery] = useState('')
  const matches = samples.filter((option) => normalizeSearch(option.label).includes(normalizeSearch(query)))
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer text-sm font-bold">Dev: dùng camera mẫu</summary>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Tìm trạm hoặc xe"
        placeholder="Tìm trạm hoặc xe"
        className="mt-3 h-11 w-full rounded-xl border px-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
      />
      <div className="mt-3 grid max-h-72 gap-2 overflow-y-auto sm:grid-cols-2">
        {matches.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => onPick(option)}
            className="flex items-center gap-3 rounded-xl border-2 border-border px-3 py-2.5 text-left text-sm font-semibold hover:border-emerald-600/50"
          >
            {option.label}
          </button>
        ))}
      </div>
    </details>
  )
}
