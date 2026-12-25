'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { ArrowLeftRight, ArrowUpDown, BusFront, ChevronDown, ChevronRight, Clock, Footprints, LocateFixed, MapPin, MapPinCheck, MonitorPlay, Ticket, type LucideIcon } from 'lucide-react'
import { USER_LOCATION, type GuideStep } from '@/lib/bus-data'
import { minutesLabel, planSteps } from '@/lib/plan-format'
import type { Place, PlanOption, PlanResult } from '@/lib/plan-types'
import { cn } from '@/lib/utils'
import { RouteBadge } from './route-badge'

const HERE = 'Vị trí của bạn'
const NEAR = USER_LOCATION.join(',')

const STEP_ICON: Record<GuideStep['kind'], LucideIcon> = { walk: Footprints, bus: BusFront, transfer: ArrowLeftRight, arrive: MapPinCheck }

/** What one end of the trip is: the rider's position, a place picked from the list, or words still to look up. */
type End = { text: string; place: Place | null }

export type ShownPlan = { result: PlanResult; option: PlanOption }

type Props = {
  initialDestination: string
  /** Draw this option on the map; null clears it. */
  onShow: (plan: ShownPlan | null) => void
}

function endParams(end: End, key: 'from' | 'to') {
  if (end.place) return `${key}=${end.place.position.join(',')}&${key}Name=${encodeURIComponent(end.place.name)}`
  if (key === 'from' && (end.text.trim() === '' || end.text.trim() === HERE)) return `from=${NEAR}`
  return `${key}q=${encodeURIComponent(end.text.trim())}`
}

export function PlannerTab({ initialDestination, onShow }: Props) {
  const [from, setFrom] = useState<End>({ text: HERE, place: null })
  const [to, setTo] = useState<End>({ text: initialDestination, place: null })
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; result?: PlanResult; error?: string }>({ status: 'idle' })
  const [open, setOpen] = useState<string | null>(null)
  const request = useRef(0)

  async function search(fromEnd: End, toEnd: End) {
    if (!toEnd.place && !toEnd.text.trim()) return
    const id = ++request.current
    setState({ status: 'loading' })
    setOpen(null)
    onShow(null)
    try {
      const res = await fetch(`/api/plan?${endParams(fromEnd, 'from')}&${endParams(toEnd, 'to')}`)
      const body = (await res.json()) as PlanResult & { error?: string }
      if (id !== request.current) return
      if (!res.ok) return setState({ status: 'error', error: body.error ?? 'Không tìm được đường. Hãy thử lại.' })
      setState({ status: 'done', result: body })
      // Show the suggested option on the map straight away.
      if (body.options[0]) {
        setOpen(body.options[0].id)
        onShow({ result: body, option: body.options[0] })
      }
    } catch {
      if (id === request.current) setState({ status: 'error', error: 'Không kết nối được máy chủ. Hãy thử lại.' })
    }
  }

  // A destination handed over from the home screen or the search box is looked up at once.
  useEffect(() => {
    if (initialDestination.trim()) void search({ text: HERE, place: null }, { text: initialDestination, place: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function toggle(result: PlanResult, option: PlanOption) {
    const next = open === option.id ? null : option.id
    setOpen(next)
    onShow(next ? { result, option } : null)
  }

  const result = state.result
  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void search(from, to)
        }}
        className="rounded-2xl border bg-white p-4 shadow-sm"
      >
        <div className="flex items-start gap-3">
          <div className="flex flex-col items-center gap-1 pt-3.5" aria-hidden="true">
            <LocateFixed className="size-4 text-sky-600" />
            <span className="h-8 w-px border-l-2 border-dotted border-muted-foreground/40" />
            <MapPin className="size-4 text-passenger" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <PlaceInput label="Điểm đi" placeholder={HERE} value={from} onChange={setFrom} />
            <PlaceInput
              label="Điểm đến"
              placeholder="Tên trạm, bến xe, trường, bệnh viện, chợ…"
              value={to}
              onChange={setTo}
              onPick={(place) => void search(from, { text: place.name, place })}
            />
          </div>
          <button
            type="button"
            aria-label="Đổi điểm đi và điểm đến"
            onClick={() => {
              setFrom(to.text.trim() ? to : { text: HERE, place: null })
              setTo(from.place ? from : { text: '', place: null })
            }}
            className="mt-6 flex size-11 shrink-0 items-center justify-center rounded-full border hover:border-passenger hover:text-passenger"
          >
            <ArrowUpDown className="size-4" aria-hidden="true" />
          </button>
        </div>
        <button
          type="submit"
          disabled={state.status === 'loading'}
          className="mt-4 h-11 w-full rounded-xl bg-passenger font-semibold text-passenger-foreground hover:bg-passenger/90 disabled:opacity-60"
        >
          {state.status === 'loading' ? 'Đang tìm…' : 'Tìm đường'}
        </button>
      </form>

      <div aria-live="polite">
        {state.status === 'error' && <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">{state.error}</p>}
        {state.status === 'idle' && (
          <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            Nhập điểm đến để xem các lộ trình xe buýt phù hợp.
          </p>
        )}
        {state.status === 'loading' && <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">Đang tìm lộ trình…</p>}

        {state.status === 'done' && result && (
          <section aria-labelledby="options-heading">
            <h2 id="options-heading" className="text-lg font-bold">
              Lộ trình đến <span className="text-passenger">{result.to.name}</span>
            </h2>
            <p className="mb-3 text-sm text-muted-foreground">
              Từ {result.from.name}
              {result.to.detail ? ` · điểm đến ở ${result.to.detail}` : ''}
            </p>

            {result.walkOnlyMinutes !== null && (
              <p className="mb-3 flex items-center gap-2 rounded-2xl bg-passenger-soft px-4 py-3 text-sm font-medium text-passenger">
                <Footprints className="size-4 shrink-0" aria-hidden="true" />
                Điểm đến ở gần: đi bộ khoảng {minutesLabel(result.walkOnlyMinutes)}.
              </p>
            )}

            {result.options.length === 0 ? (
              <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">{result.message}</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {result.options.map((option, index) => {
                  const expanded = open === option.id
                  const first = option.legs[0]
                  return (
                    <li key={option.id}>
                      <article className={cn('rounded-2xl border bg-white shadow-sm', expanded && 'border-passenger ring-2 ring-passenger/20')}>
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => toggle(result, option)}
                          className="w-full rounded-2xl p-4 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40"
                        >
                          <span className="flex items-center justify-between gap-3">
                            <span className="flex flex-wrap items-center gap-1.5">
                              <Footprints className="size-4 text-muted-foreground" aria-label="Đi bộ" />
                              {option.legs.map((leg) => (
                                <span key={`${leg.route}.${leg.from.id}`} className="flex items-center gap-1.5">
                                  <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                                  <RouteBadge number={leg.route} />
                                </span>
                              ))}
                              <ChevronRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
                              <Footprints className="size-4 text-muted-foreground" aria-label="Đi bộ" />
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                              <span className="text-xl font-bold tabular-nums">{minutesLabel(option.totalMinutes)}</span>
                              <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
                            </span>
                          </span>
                          <span className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <Footprints className="size-3.5" aria-hidden="true" />
                              {option.walkMinutes} phút đi bộ
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Ticket className="size-3.5" aria-hidden="true" />
                              {option.fareVnd !== null ? `${option.fareVnd.toLocaleString('vi-VN')}đ` : 'Chưa có giá vé'}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="size-3.5" aria-hidden="true" />
                              {option.legs.length === 1 ? 'Không chuyển tuyến' : '1 lần chuyển tuyến'}
                            </span>
                            {index === 0 && <span className="rounded-full bg-passenger-soft px-2 py-0.5 text-xs font-semibold text-passenger">Đề xuất</span>}
                          </span>
                        </button>

                        {expanded && (
                          <div className="border-t px-4 pb-4 pt-3">
                            <ol className="flex flex-col gap-3">
                              {planSteps(option, result.to.name).map((step, i) => {
                                const Icon = STEP_ICON[step.kind]
                                return (
                                  <li key={i} className="flex items-start gap-3 text-sm">
                                    <span
                                      className={cn(
                                        'flex size-8 shrink-0 items-center justify-center rounded-full',
                                        step.kind === 'bus' ? 'bg-passenger text-passenger-foreground' : 'bg-passenger-soft text-passenger',
                                      )}
                                    >
                                      <Icon className="size-4" aria-hidden="true" />
                                    </span>
                                    <span className="pt-1.5">{step.text}</span>
                                  </li>
                                )
                              })}
                            </ol>
                            <p className="mt-3 text-xs text-muted-foreground">
                              {option.legs.map((leg) => `Xe ${leg.route}: chờ khoảng ${leg.waitMinutes} phút, đi khoảng ${leg.rideMinutes} phút`).join(' · ')}
                            </p>
                            <Link
                              href={`/tram?tram=${encodeURIComponent(first.from.id)}`}
                              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold hover:border-passenger hover:text-passenger"
                            >
                              <MonitorPlay className="size-4" aria-hidden="true" />
                              Xem xe sắp đến tại trạm {first.from.name}
                            </Link>
                          </div>
                        )}
                      </article>
                    </li>
                  )
                })}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Thời gian là ước tính từ khoảng cách và giãn cách chuyến của tuyến, chưa tính kẹt xe. Giá vé là vé lượt cả tuyến.
            </p>
          </section>
        )}
      </div>
    </div>
  )
}

type PlaceInputProps = {
  label: string
  placeholder: string
  value: End
  onChange: (end: End) => void
  /** Called when a suggestion is chosen, after onChange. */
  onPick?: (place: Place) => void
}

/** A text field that suggests places (named groups of stops) while the rider types. */
function PlaceInput({ label, placeholder, value, onChange, onPick }: PlaceInputProps) {
  const id = useId()
  const [suggestions, setSuggestions] = useState<Place[]>([])
  const [focused, setFocused] = useState(false)
  const text = value.text.trim()
  const wanted = focused && !value.place && text.length >= 2 && text !== HERE

  useEffect(() => {
    if (!wanted) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/places?q=${encodeURIComponent(text)}&near=${NEAR}`, { signal: controller.signal })
        .then((res) => (res.ok ? (res.json() as Promise<Place[]>) : []))
        .then(setSuggestions)
        .catch(() => {})
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [wanted, text])

  const shown = wanted ? suggestions : []
  return (
    <div className="relative">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        value={value.text}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => onChange({ text: e.target.value, place: null })}
        onFocus={(e) => {
          setFocused(true)
          if (e.target.value === HERE) e.target.select()
        }}
        // Leave time for a tap on a suggestion to register before the list closes.
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        className="h-11 w-full min-w-0 rounded-xl bg-muted px-3 text-base outline-none focus:ring-2 focus:ring-passenger/30"
      />
      {shown.length > 0 && (
        <ul aria-label={`Gợi ý ${label.toLowerCase()}`} className="absolute inset-x-0 top-12 z-20 max-h-72 overflow-y-auto rounded-xl border bg-white py-1 shadow-lg">
          {shown.map((place) => (
            <li key={`${place.name}.${place.position.join(',')}`}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange({ text: place.name, place })
                  setFocused(false)
                  onPick?.(place)
                }}
                className="flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted"
              >
                <MapPin className="size-4 shrink-0 text-passenger" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{place.name}</span>
                  {place.detail && <span className="block truncate text-xs text-muted-foreground">{place.detail}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
