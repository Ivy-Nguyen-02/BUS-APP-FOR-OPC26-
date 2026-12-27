'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeftRight, ArrowUpDown, BusFront, ChevronDown, ChevronRight, Clock, Footprints, LocateFixed, MapPin, MapPinCheck, Ticket, type LucideIcon } from 'lucide-react'
import type { GuideStep, LatLng } from '@/lib/bus-data'
import { useCrowdClock } from '@/lib/crowd-sim'
import type { LiveSnapshot, LiveVehicle } from '@/lib/live-types'
import { metersLabel, minutesLabel, placeLine, planSteps } from '@/lib/plan-format'
import { WALK_OF_STEP, walkLabel, withWalks } from '@/lib/walk-steps'
import type { WalkRoute } from '@/lib/walk'
import type { Place, PlanOption, PlanResult } from '@/lib/plan-types'
import { cn } from '@/lib/utils'
import { BusLoadPanel } from './bus-load-panel'
import { PlaceList, usePlaceSuggestions } from './place-suggestions'
import { RouteBadge } from './route-badge'
import { WalkSteps } from './walk-panel'

const HERE = 'Vị trí của bạn'

/** The emptiest bus of a route whose onboard camera is reporting. */
function reportingBus(live: LiveSnapshot | null, route: string): LiveVehicle | undefined {
  return Object.values(live?.vehicles ?? {})
    .filter((v) => v.routeNumber === route)
    .sort((a, b) => a.passengers / a.capacity - b.passengers / b.capacity)[0]
}

const STEP_ICON: Record<GuideStep['kind'], LucideIcon> = { walk: Footprints, bus: BusFront, transfer: ArrowLeftRight, arrive: MapPinCheck }

/** What one end of the trip is: the rider's position, a place picked from the list, or words still to look up. */
type End = { text: string; place: Place | null }

export type ShownPlan = { result: PlanResult; option: PlanOption }

type Props = {
  /** The rider's position, or the default area when `fromGps` is false. */
  here: LatLng
  fromGps: boolean
  live: LiveSnapshot | null
  initialDestination: string
  /** The place itself, when the destination was picked from the suggestions. */
  initialPlace: Place | null
  /** Draw this option on the map; null clears it. */
  onShow: (plan: ShownPlan | null) => void
  /** The ways on foot of the option on the map, as far as they are known. */
  walks: (WalkRoute | null)[]
  onOpenStop: (stopId: string) => void
}

function endParams(end: End, key: 'from' | 'to', near: string) {
  if (end.place) return `${key}=${end.place.position.join(',')}&${key}Name=${encodeURIComponent(end.place.name)}`
  if (key === 'from' && (end.text.trim() === '' || end.text.trim() === HERE)) return `from=${near}`
  return `${key}q=${encodeURIComponent(end.text.trim())}`
}

export function PlannerTab({ here, fromGps, live, initialDestination, initialPlace, onShow, walks, onOpenStop }: Props) {
  const near = here.join(',')
  const crowdNow = useCrowdClock()
  const [from, setFrom] = useState<End>({ text: HERE, place: null })
  const [to, setTo] = useState<End>({ text: initialDestination, place: initialPlace })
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
      const res = await fetch(`/api/plan?${endParams(fromEnd, 'from', near)}&${endParams(toEnd, 'to', near)}`)
      const body = (await res.json()) as PlanResult & { error?: string }
      if (id !== request.current) return
      if (!res.ok) return setState({ status: 'error', error: body.error ?? 'Không tìm được đường. Hãy thử lại.' })
      // The server is only given the name and position of a place that was picked.
      if (toEnd.place) body.to = toEnd.place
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
    if (initialDestination.trim()) void search({ text: HERE, place: null }, { text: initialDestination, place: initialPlace })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Planned from the sample area because the position was not known yet: plan again from the real one.
  const plannedFromGps = useRef(fromGps)
  useEffect(() => {
    if (!fromGps || plannedFromGps.current) return
    plannedFromGps.current = true
    if (state.status !== 'idle' && !from.place && from.text === HERE) void search(from, to)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromGps])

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
          // Closes the suggestions and the phone's keyboard, which cover the results.
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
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
            <PlaceInput label="Điểm đi" near={near} placeholder={HERE} value={from} onChange={setFrom} />
            <PlaceInput
              label="Điểm đến"
              near={near}
              placeholder="Địa chỉ, tên nơi hoặc trạm…"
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
        {!fromGps && from.text === HERE && (
          <p className="mt-2 text-xs text-amber-700">Chưa có GPS: “{HERE}” đang tạm lấy khu vực ĐH Bách khoa.</p>
        )}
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
              Từ {!fromGps && result.from.name === HERE ? 'khu vực ĐH Bách khoa (chưa có GPS)' : result.from.name}
              {placeLine({ ...result.to, stop: undefined }) && ` · ${placeLine({ ...result.to, stop: undefined })}`}
            </p>

            {result.walkOnlyMinutes !== null && (
              <p className="mb-3 flex items-center gap-2 rounded-2xl bg-passenger-soft px-4 py-3 text-sm font-medium text-passenger">
                <Footprints className="size-4 shrink-0" aria-hidden="true" />
                Điểm đến ở gần: đi bộ khoảng {minutesLabel(result.walkOnlyMinutes)}.
              </p>
            )}

            {result.stopsNearby && result.stopsNearby.length > 0 && (
              <div className="mb-3 rounded-2xl border bg-white p-4 shadow-sm">
                <h3 className="text-sm font-semibold">Trạm gần điểm đến</h3>
                <ul className="mt-1 divide-y">
                  {result.stopsNearby.map((stop) => (
                    <li key={stop.id}>
                      <button type="button" onClick={() => onOpenStop(stop.id)} className="flex min-h-11 w-full items-center gap-2.5 py-2 text-left text-sm hover:text-passenger">
                        <MapPin className="size-4 shrink-0 text-passenger" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{stop.name}</span>
                          {stop.street && <span className="block truncate text-xs text-muted-foreground">{stop.street}</span>}
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">{metersLabel(stop.meters)}</span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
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
                              {planSteps(withWalks(option, walks), result.to.name, { streets: true }).map((step, i) => {
                                const Icon = STEP_ICON[step.kind]
                                const walkIndex = WALK_OF_STEP[step.kind]
                                const way = walkIndex === null ? null : walks[walkIndex]
                                const goal = walkIndex === 2 ? result.to.name : `trạm ${option.legs[walkIndex ?? 0]?.from.name}`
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
                                    <div className="min-w-0 flex-1 pt-1.5">
                                      {step.text}
                                      {way && (
                                        <details className="group mt-1">
                                          <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-passenger">
                                            Chỉ đường đi bộ: {walkLabel(way.meters)}
                                            <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
                                          </summary>
                                          <WalkSteps route={way} destination={goal} />
                                        </details>
                                      )}
                                    </div>
                                  </li>
                                )
                              })}
                            </ol>
                            <p className="mt-3 text-xs text-muted-foreground">
                              {option.legs.map((leg) => `Xe ${leg.route}: chờ khoảng ${leg.waitMinutes} phút, đi khoảng ${leg.rideMinutes} phút`).join(' · ')}
                            </p>
                            {crowdNow !== null &&
                              option.legs.map((leg) => (
                                <BusLoadPanel
                                  key={`${leg.route}.${leg.from.id}`}
                                  routeRef={leg.route.replace(/^0+(?=\d)/, '')}
                                  routeDisplay={leg.route}
                                  directionKey={`${leg.route}.${leg.direction}`}
                                  stopId={leg.from.id}
                                  vehicle={reportingBus(live, leg.route)}
                                  now={crowdNow}
                                />
                              ))}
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
  /** Suggestions close to this point come first. */
  near: string
  label: string
  placeholder: string
  value: End
  onChange: (end: End) => void
  /** Called when a suggestion is chosen, after onChange. */
  onPick?: (place: Place) => void
}

/** A text field that suggests places, addresses and stops while the rider types. */
function PlaceInput({ near, label, placeholder, value, onChange, onPick }: PlaceInputProps) {
  const id = useId()
  const [focused, setFocused] = useState(false)
  const text = value.text.trim()
  const shown = usePlaceSuggestions(text, near, focused && !value.place && text !== HERE)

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
      <PlaceList
        label={`Gợi ý ${label.toLowerCase()}`}
        places={shown}
        onPick={(place) => {
          onChange({ text: place.name, place })
          setFocused(false)
          onPick?.(place)
        }}
      />
    </div>
  )
}
