'use client'

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { BusFront, CheckCircle2, Footprints, Hand, Loader2, MapPinCheck, QrCode, Undo2, type LucideIcon } from 'lucide-react'
import type { LatLng, Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { distanceMeters } from '@/lib/route-geometry'
import type { HelpControls, Pickup } from '@/lib/use-assistance'
import { metersLabel } from '@/lib/plan-format'
import type { WalkFix } from '@/lib/walk'
import { TIME_SCALE, cityRide, hasArrived, isCityTrip, lineArrivals, rideStatus, tripDepartureMs, type Arrival } from '@/lib/live-arrivals'
import { buzz, isSpeaking, speak } from '@/lib/speech'
import { useBoarding } from '@/lib/use-boarding'
import { PASS_OPEN_MS } from '@/lib/boarding-pass'
import { useBoardingPass } from '@/lib/use-boarding-pass'
import { useCityFeeds } from '@/lib/use-city-feeds'
import { useCompass } from '@/lib/use-compass'
import type { GpsFix } from '@/lib/use-geolocation'
import { useNow } from '@/lib/use-now'
import { useStationsState } from '@/lib/use-stations'
import { useWalk } from '@/lib/use-walk'
import { cn } from '@/lib/utils'
import { interpretGuideCommand } from '@/lib/voice-command'
import { BoardingPassDialog } from '../boarding-pass-dialog'
import { useHeard, useVoiceInput } from './voice-input'

/** Minutes before the bus at which the rider is told again how long is left. */
const REMINDERS = [10, 5, 3, 2, 1]

type Phase =
  | { name: 'waiting' }
  /** On a simulated bus since `leftAt`, the moment it pulled away from the boarding stop. */
  | { name: 'riding'; leftAt: number }
  /** On a real bus (LiveBus.id), as far as the city's data can tell. */
  | { name: 'riding-real'; busId: string }
  | { name: 'done'; real: boolean }

/** The bus followed last, and when it was due at the stop, in ms. */
type Watched = { tripKey: string; busId: string; dueAt: number }
const watch = (a: Arrival, now: number): Watched => ({ tripKey: a.tripKey, busId: a.busId, dueAt: now + (a.status === 'at-stop' ? 0 : a.etaSec * 1000) })
/** A real bus that disappears this close to its time has most likely called at the stop; earlier, its signal was lost. */
const isDue = (w: Watched, now: number) => now >= w.dueAt - 60_000

/** Further than this from the stop, a bus pulling in there cannot be boarded: it is not announced or asked about. */
const TOO_FAR_M = 100
/** Once a real bus has left, a rider this far from the stop went with it; one still near after CHECK_MS did not. Nobody walks that far in the time. */
const MOVED_M = 150
const CHECK_MS = 120_000
/** Walking pace, in metres per minute, to tell which bus the rider can still reach. */
const WALK_PACE = 60
/** Told this late, the driver may not have seen it: such a bus is not taken to have left with the rider. */
const TOO_LATE_SEC = 30
/** Seconds until a bus comes, by the clock its minutes are shown in: the simulated one runs faster. */
const shownSec = (a: Arrival) => a.etaSec * (isCityTrip(a.tripKey) ? 1 : TIME_SCALE)
/** How often, and after how long, the driver is told again when that failed. */
const TELL_TRIES = 3
const TELL_AGAIN_MS = 4000
/** A position older than this no longer leads the way. */
const POSITION_MS = 60_000

const askTheWay = (from: LatLng, to: LatLng) => fetch('/api/walk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from, to }), signal: AbortSignal.timeout(8000) })

type Props = {
  trip: Trip
  /** The rider's position, followed by the whole page: a second watcher hears nothing until the rider moves. */
  gps: GpsFix | null
  /** The first position may still come. */
  locating: boolean
  /** Something to say from outside the guide, as soon as nothing else is being said or asked. */
  news: string | null
  onNewsSaid: () => void
  /** The stop and bus waited for now; null on the bus and after the trip. */
  onPickup: (pickup: Pickup | null) => void
  /** The request for help, asked for or called off by voice. */
  help: RefObject<HelpControls | null>
}

/**
 * Follows the trip for the rider and says what matters as it happens: how long until the bus,
 * that it is pulling in, each stop near the end of the ride, and when to get off.
 * Real buses are followed where the city reports them, otherwise the same simulation as on the station board.
 * A ride goes on as it began: stops are only counted on a simulated bus.
 */
export function JourneyGuide({ trip, gps, locating, news, onNewsSaid, onPickup, help }: Props) {
  const legs = trip.legs ?? []
  const [legIndex, setLegIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>({ name: 'waiting' })
  /** What to say about boarding a simulated bus, once the code to scan has been announced. */
  const intro = useRef<string | null>(null)
  /** The bus (trip key) the rider boards. The driver is told by default, without the rider asking. */
  const [confirmed, setConfirmed] = useState<string | null>(null)
  const latestConfirmed = useRef(confirmed)
  latestConfirmed.current = confirmed
  /** The bus whose driver knows it. */
  const [told, setTold] = useState<string | null>(null)
  /** The bus confirmed by default. The rider has said nothing about it, so it only counts when they are at the stop in time. */
  const byDefault = useRef<{ tripKey: string; late: boolean } | null>(null)
  /** The rider called it off, or the driver could not be told: from then on it is up to the rider. */
  const [declined, setDeclined] = useState(false)
  /** The real bus that has just left, while the rider's position shows whether they are on it. */
  const [leaving, setLeaving] = useState<{ busId: string; since: number } | null>(null)
  /** The rider has been at this stop. */
  const wasThere = useRef(false)
  const { hears, guiding } = useVoiceInput()
  const leg = legs[legIndex]

  const stationIds = useMemo(() => (leg ? [leg.fromStopId] : []), [leg])
  const { stations, failed } = useStationsState(stationIds, { city: true })
  const now = useNow(1000)
  const boarding = useBoarding(leg?.fromStopId ?? '')

  const loaded = leg ? stations[leg.fromStopId] : undefined
  const line = loaded?.lines.find((p) => p.key === `${leg?.route}.${leg?.direction}`)
  const from = line && leg ? line.line.stops.findIndex((s) => s.id === leg.fromStopId) : -1
  const to = line && leg?.toStopId ? line.line.stops.findIndex((s, i) => i > from && s.id === leg.toStopId) : -1

  const real = loaded?.real ?? false
  const arrivals = line && leg && now !== null && phase.name === 'waiting' && !loaded?.pending ? lineArrivals(line, leg.fromStopId, now) : []
  // Real buses can overtake each other, so the one the rider said yes to is followed until it is gone.
  const arrival: Arrival | undefined = arrivals.find((a) => a.tripKey === confirmed) ?? arrivals[0]
  const ride = line && now !== null && phase.name === 'riding' && to > from ? rideStatus(line, from, to, phase.leftAt, now) : undefined
  const toStopId = leg?.toStopId
  const rideIds = useMemo(() => (phase.name === 'riding-real' && toStopId ? [toStopId] : []), [phase.name, toStopId])
  const rideFeed = useCityFeeds(rideIds)[toStopId ?? '']
  const rideBus = line && toStopId && now !== null && phase.name === 'riding-real' ? cityRide(line, toStopId, rideFeed, phase.busId, now) : undefined
  const sourceUnknown = phase.name === 'waiting' && (!loaded || loaded.pending)
  const simulated = phase.name === 'waiting' ? !sourceUnknown && !real : phase.name === 'done' ? !phase.real : phase.name === 'riding'
  /** Said before anything about a simulated bus, so it is never taken for a real one. */
  const label = simulated ? 'Mô phỏng: ' : ''

  /** What is left of the way on foot, as of the last render. */
  const walkLeft = useRef<number | null>(null)
  const stopAt = phase.name === 'waiting' && line && from !== -1 ? line.line.stops[from].position : undefined

  // Without a way on foot the straight line will do, less what the position may be off by.
  // The rider's QR code opens by itself when the bus they said yes to is here. It closes by itself later, because a
  // rider who cannot see it would not know that it covers the buttons.
  const going = arrival !== undefined && confirmed === arrival.tripKey
  const metres = gps ? (walkLeft.current ?? (stopAt ? distanceMeters(gps.position, stopAt) - gps.accuracy : 0)) : 0
  // On a simulated bus the rider is taken along wherever they are.
  const farByDefault = real && metres > TOO_FAR_M && confirmed !== null && byDefault.current?.tripKey === confirmed
  const qr = useBoardingPass(going && !farByDefault ? { tripKey: `${leg?.fromStopId}:${arrival.tripKey}`, route: arrival.route, etaSec: arrival.etaSec, here: hasArrived(arrival), simulated: !real } : null)
  const qrOpen = qr.open !== null
  const qrSaid = useRef(false)
  useEffect(() => {
    if (!qrOpen) {
      qrSaid.current = false
      return
    }
    const timer = setTimeout(qr.close, PASS_OPEN_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrOpen])

  // The stop is tried again every few seconds.
  const offline = !loaded && failed.length > 0
  useEffect(() => {
    if (offline) speak(SAY.offlineRetrying)
  }, [offline])

  // Re-checked every few seconds, so an update held back while the voice was busy is said once it is free.
  const quietTick = now === null ? 0 : Math.floor(now / 3000)
  // What was last said, so each event is announced once.
  const said = useRef('')
  const watched = useRef<Watched | null>(null)
  const rideWatched = useRef<Watched | null>(null)
  /** The minutes-left figure said last, so the first announcement is not repeated as a reminder. */
  const minutesSaid = useRef<number | null>(null)
  /** Routine updates wait for the voice to finish (the trip's steps are read first); urgent ones cut in. True once said. */
  function announce(key: string, text: string, vibration?: number[]) {
    if (said.current === key) return false
    if (!vibration && (isSpeaking() || intro.current)) return false
    said.current = key
    intro.current = null
    if (vibration) buzz(vibration)
    speak(text)
    return true
  }

  useEffect(() => {
    if (!qrOpen || qrSaid.current || isSpeaking()) return
    // Said again when something more urgent cut it off.
    speak(qr.pass?.sample ? SAY.passSample : SAY.passOpen, { onEnd: () => (qrSaid.current = true) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrOpen, quietTick])

  useEffect(() => {
    if (!intro.current || isSpeaking() || (qrOpen && !qrSaid.current)) return
    speak(intro.current, { onEnd: () => (intro.current = null) })
  }, [phase.name, qrOpen, quietTick])

  const compass = useCompass(phase.name === 'waiting')
  // Standing still, a browser may send no new position for a while.
  const lost = gps !== null && now !== null && now - gps.timestamp > POSITION_MS
  const fix = useMemo<WalkFix | null>(() => {
    if (!gps || lost) return null
    const { position, accuracy, heading, speedKmh } = gps
    return { position, accuracy, course: (speedKmh ?? 0) >= 2 ? heading : null }
  }, [gps, lost])

  // On foot to the stop. Turns cut in on anything but a question, because a moment later they are missed.
  const target = phase.name === 'waiting' && leg && line && from !== -1 ? line.line.stops[from] : undefined
  const walk = useWalk({
    stop: target && leg && !leaving ? { key: `${legIndex}:${target.id}`, name: leg.fromStopName, position: target.position, quietIfThere: legIndex > 0 } : undefined,
    fix,
    compass,
    request: askTheWay,
    tick: quietTick,
    say: (advice) => {
      if (qrOpen || (!advice.urgent && isSpeaking())) return false
      if (advice.urgent) buzz([200, 100, 200])
      speak(advice.text)
      return true
    },
  })

  walkLeft.current = walk.left
  /** How far the rider is from the stop, in a straight line. An old position will do: someone standing still may send no new one. */
  const away = gps && stopAt ? distanceMeters(gps.position, stopAt) - gps.accuracy : null
  useEffect(() => {
    if (away !== null && away <= TOO_FAR_M) wasThere.current = true
  }, [away])

  // Looking for a way means taking that bus: its driver is told at once, for the first bus the rider can reach.
  const reachable =
    leaving || declined || confirmed !== null || sourceUnknown || (locating && !gps)
      ? undefined
      : arrivals.find((a) => shownSec(a) >= (metres > TOO_FAR_M ? (metres / WALK_PACE) * 60 : 0) || (metres <= TOO_FAR_M && a.status === 'at-stop'))
  useEffect(() => {
    if (!reachable) return
    const { tripKey, route } = reachable
    byDefault.current = { tripKey, late: shownSec(reachable) < TOO_LATE_SEC }
    setConfirmed(tripKey)
    void (async () => {
      for (let i = 0; i < TELL_TRIES; i++) {
        if (i > 0) await new Promise((resolve) => setTimeout(resolve, TELL_AGAIN_MS))
        if (i > 0 && latestConfirmed.current !== tripKey) return
        if (await boarding.confirm(route, tripKey, true, 'button')) {
          // Called off, or the trip was left, while the driver was being told.
          if (latestConfirmed.current !== tripKey) return void boarding.confirm(route, tripKey, false, 'button')
          return setTold(tripKey)
        }
      }
      if (latestConfirmed.current !== tripKey) return
      setConfirmed(null)
      setDeclined(true)
      speak(SAY.driverNotTold)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reachable?.tripKey])

  useEffect(() => {
    if (!news || isSpeaking()) return
    // Said again when something more urgent cut it off.
    speak(news, { onEnd: onNewsSaid })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [news, quietTick])

  /** Buses that left without the rider. */
  const [missed, setMissed] = useState(0)
  const waitingAt = phase.name === 'waiting' ? leg?.fromStopId : undefined
  useEffect(() => {
    onPickup(waitingAt && leg ? { stopId: waitingAt, route: leg.route, missed } : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingAt, leg?.route, missed])

  /** The rider said themselves that they board this bus. */
  function take(tripKey: string) {
    byDefault.current = null
    setDeclined(false)
    setConfirmed(tripKey)
    setTold(tripKey)
  }

  useEffect(() => {
    // Closing the page ends the trip too. When it comes back, the driver is told again.
    const leave = () => takeBack.current?.()
    const back = (event: PageTransitionEvent) => event.persisted && setConfirmed(null)
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', back)
    return () => {
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', back)
      takeBack.current?.()
      latestConfirmed.current = null
    }
  }, [])

  // Leaving the trip: the driver was told this rider boards, and would wait for them.
  const takeBack = useRef<(() => void) | null>(null)
  takeBack.current = phase.name === 'waiting' && confirmed && told === confirmed && leg ? () => void boarding.confirm(leg.route, confirmed, false, 'button') : null

  const nextBus = (wasReal: boolean) =>
    !leg || !arrival ? SAY.busNoOther(leg?.route ?? '') : wasReal && !real ? SAY.nowSimulated(leg.route, arrival.minutes) : SAY.busNext(arrival.minutes)

  function onRealBus(busId: string, message: string) {
    rideWatched.current = null
    setPhase(to > from ? { name: 'riding-real', busId } : { name: 'done', real: true })
    speak(message)
  }

  // Whether the rider is on the real bus that has just left.
  useEffect(() => {
    if (!leaving || !leg || now === null) return
    if (away !== null && away > MOVED_M) {
      setLeaving(null)
      onRealBus(leaving.busId, SAY.movingWithBus(leg.route, to > from ? leg.toStopName : undefined, hears))
    } else if (now - leaving.since > CHECK_MS) {
      setLeaving(null)
      if (away === null) return onRealBus(leaving.busId, to > from ? SAY.rideRealStart(leg.route, leg.toStopName ?? '', hears) : SAY.leftReal(leg.route, hears))
      setMissed((n) => n + 1)
      minutesSaid.current = arrival?.minutes ?? null
      speak(`${SAY.stillAtStop(leg.route)} ${nextBus(true)}`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving, away, quietTick])

  // Waiting at the stop.
  useEffect(() => {
    if (phase.name !== 'waiting' || !leg || !line || !loaded || loaded.pending || now === null) return
    const previous = watched.current
    watched.current = arrival ? watch(arrival, now) : null
    if (leaving) return

    // The bus waited for is gone: it has left, perhaps while the screen was off, or real and simulated buses changed places.
    if (previous && !arrivals.some((a) => a.tripKey === previous.tripKey)) {
      const wasReal = isCityTrip(previous.tripKey)
      const wasConfirmed = confirmed === previous.tripKey
      // A simulated bus takes the rider along. For a real one their position tells; without it, only a bus the driver knew of in time counts.
      const mine = wasConfirmed && (!wasReal || (away === null && !(byDefault.current?.tripKey === previous.tripKey && byDefault.current.late)))
      if (wasConfirmed) setConfirmed(null)
      said.current = `gone:${previous.tripKey}`
      minutesSaid.current = arrival?.minutes ?? null
      const next = nextBus(wasReal)

      if (!wasReal && real) {
        if (wasConfirmed) void boarding.confirm(leg.route, previous.tripKey, false, 'button')
        speak(`${SAY.nowReal} ${next}`)
      } else if (wasReal && !isDue(previous, now)) {
        speak(`${SAY.busLost(leg.route)} ${next}`)
      } else if (wasReal && wasConfirmed && away !== null && wasThere.current) {
        setLeaving({ busId: previous.busId, since: now })
        speak(SAY.leftChecking(leg.route))
      } else if (!mine) {
        setMissed((n) => n + 1)
        speak(`${SAY.busGone(leg.route, wasReal)} ${next}`)
      } else if (wasReal) {
        onRealBus(previous.busId, to > from ? SAY.rideRealStart(leg.route, leg.toStopName ?? '', hears) : SAY.leftReal(leg.route, hears))
      } else if (to <= from) {
        setPhase({ name: 'done', real: false })
        intro.current = `${SAY.boardedSimulated(leg.route)} ${SAY.goodbye}`
      } else {
        setPhase({ name: 'riding', leftAt: tripDepartureMs(line, leg.fromStopId, previous.tripKey) ?? now })
        intro.current = SAY.rideStart(leg.route, leg.toStopName ?? '', hears)
      }
      return
    }
    if (!arrival) {
      announce('none', SAY.busNone(leg.route, leg.fromStopName))
      return
    }

    // About to be confirmed by default: the bus followed may become a later one.
    if (reachable) return

    const tooFar = (confirmed !== arrival.tripKey || farByDefault) && metres > TOO_FAR_M
    if (tooFar && arrival.status === 'at-stop') return

    if (arrival.status === 'at-stop') {
      announce(`${arrival.tripKey}:here`, SAY.busHere(leg.route, real, leg.fromStopName), [400, 150, 400, 150, 400])
    } else if (arrival.status === 'approaching') {
      announce(`${arrival.tripKey}:near`, SAY.busNear(leg.route), [200, 100, 200])
    } else if (said.current === '' || said.current === 'none' || said.current.startsWith('leg:')) {
      if (announce(`${arrival.tripKey}:first`, SAY.busFirst(leg.route, real, arrival.headsign, arrival.minutes))) minutesSaid.current = arrival.minutes
    } else if (REMINDERS.includes(arrival.minutes) && arrival.minutes < (minutesSaid.current ?? Infinity)) {
      if (announce(`${arrival.tripKey}:${arrival.minutes}`, SAY.busMinutes(leg.route, arrival.minutes))) minutesSaid.current = arrival.minutes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival?.tripKey, arrival?.status, arrival?.minutes, real, loaded?.pending, phase.name, quietTick])

  /** The ride is over: on to the next bus of the trip, or done. */
  function finishRide(opening: string, wasReal: boolean) {
    if (!leg) return
    intro.current = null
    wasThere.current = false
    const more = legs[legIndex + 1]
    if (more) {
      said.current = `leg:${legIndex + 1}`
      watched.current = null
      setDeclined(false)
      speak(`${opening} ${SAY.changeBus(more.fromStopName, more.route)}`)
      setLegIndex(legIndex + 1)
      setPhase({ name: 'waiting' })
    } else {
      const last = trip.steps.at(-1)
      said.current = 'arrived'
      // Planned trips end with the walk to the destination; say it, but not a step that only repeats the stop.
      speak(`${opening}${last?.kind === 'arrive' && last.text.startsWith('Đi bộ') ? ` ${last.text}` : ''}`)
      setPhase({ name: 'done', real: wasReal })
    }
  }

  // On a simulated bus.
  useEffect(() => {
    if (phase.name !== 'riding' || !ride || !line || !leg) return
    const next = line.line.stops[Math.min(ride.at + 1, to)]?.name
    if (ride.arrived) {
      buzz([600, 200, 600, 200, 600])
      finishRide(SAY.rideArrived(leg.toStopName ?? ''), false)
    } else if (ride.remaining === 1) {
      announce(`r:${ride.at}`, SAY.rideNextIsYours(leg.toStopName ?? ''), [300, 150, 300])
    } else if (ride.remaining <= 3) {
      announce(`r:${ride.at}`, SAY.rideCloser(next ?? '', ride.remaining))
    } else if (ride.remaining % 5 === 0) {
      announce(`r:${ride.at}`, SAY.rideStops(ride.remaining, ride.minutes))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride?.at, ride?.arrived, phase.name, quietTick])

  // On a real bus: only what the city reports about it at the stop where the rider gets off. That is up to a couple of
  // minutes old, so the driver is always named as the one to ask, and the rider says when they are off.
  useEffect(() => {
    if (phase.name !== 'riding-real' || !leg || rideFeed === undefined || now === null) return
    const previous = rideWatched.current
    if (!rideBus) {
      if (previous && isDue(previous, now)) announce('real:passed', SAY.rideRealPassed(leg.toStopName ?? ''), [600, 200, 600, 200, 600])
      else announce('real:none', SAY.rideRealUnknown(leg.toStopName ?? ''))
      return
    }
    rideWatched.current = watch(rideBus, now)
    if (rideBus.status === 'at-stop') {
      announce('real:here', SAY.rideRealHere(leg.toStopName ?? ''), [600, 200, 600, 200, 600])
    } else if (rideBus.status === 'approaching') {
      announce('real:near', SAY.rideRealNear(leg.toStopName ?? ''), [300, 150, 300])
    } else if (!said.current.startsWith('real:') || said.current === 'real:none' || (REMINDERS.includes(rideBus.minutes) && rideBus.minutes < (minutesSaid.current ?? Infinity))) {
      if (announce(`real:${rideBus.minutes}`, SAY.rideRealMinutes(leg.toStopName ?? '', rideBus.minutes))) minutesSaid.current = rideBus.minutes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rideBus?.status, rideBus?.minutes, rideFeed, phase.name, quietTick])

  const canGoBack = leaving !== null || phase.name === 'riding' || phase.name === 'riding-real' || (phase.name === 'done' && phase.real && to <= from)
  useEffect(() => {
    guiding.current = phase.name !== 'done'
    return () => {
      guiding.current = false
    }
  }, [guiding, phase.name])

  // The buttons below, by voice.
  useHeard((text) => {
    const command = interpretGuideCommand(text, {
      route: leg?.route ?? '',
      atStop: phase.name === 'waiting',
      waiting: phase.name === 'waiting' && arrival !== undefined && !leaving,
      boarded: going,
      canGoBack,
      ridingReal: phase.name === 'riding-real',
      passOpen: qrOpen,
    })
    if (command === 'close-pass') {
      qr.close()
      speak(SAY.passClosed, { remember: false })
    } else if (command === 'board' || command === 'cancel') void confirm()
    else if (command === 'not-boarded') notBoarded()
    else if (command === 'got-off') gotOff()
    else if (command === 'way') speak(walk.now() ?? (gps ? SAY.walkNone : SAY.walkNoGps))
    else if (command === 'help-ask') help.current?.ask()
    else if (command === 'help-cancel') help.current?.cancel()
    else if (command === 'status') speak(spokenStatus())
    return command !== null
  })

  if (!leg) return null
  // Nothing to follow for this trip (route data missing): the written steps below still apply.
  if (loaded && (!line || from === -1)) return null

  let status: { icon: LucideIcon; tone: string; title: string; detail: string }
  if (phase.name === 'done') {
    status = { icon: MapPinCheck, tone: 'bg-a11y-green text-white', title: to > from ? 'Đã đến nơi' : phase.real ? 'Xe có lẽ đã rời trạm' : 'Bạn đã lên xe', detail: to > from ? `Bạn đã xuống tại trạm ${leg.toStopName}.` : 'Chúc bạn đi đường an toàn.' }
  } else if (phase.name === 'riding' && ride) {
    status = {
      icon: BusFront,
      tone: 'bg-a11y-blue text-white',
      title: ride.remaining === 1 ? 'Trạm kế tiếp: xuống xe' : `Còn ${ride.remaining} trạm`,
      detail: `Đang trên xe số ${leg.route}. Xuống tại trạm ${leg.toStopName}, khoảng ${ride.minutes} phút nữa.`,
    }
  } else if (phase.name === 'riding-real') {
    const near = rideBus && rideBus.status !== 'scheduled'
    status = {
      icon: BusFront,
      tone: 'bg-a11y-blue text-white',
      title: !rideBus ? 'Hãy hỏi tài xế trạm xuống' : near ? 'Sắp đến trạm xuống' : `Còn khoảng ${rideBus.minutes} phút`,
      detail: `Đang trên xe số ${leg.route}. Xuống tại trạm ${leg.toStopName}.${rideBus ? ' Hãy hỏi tài xế trước khi xuống.' : ' Chưa có dữ liệu thật về xe này.'}`,
    }
  } else if (leaving) {
    status = { icon: Loader2, tone: 'bg-foreground text-white', title: `Xe ${leg.route} vừa rời trạm`, detail: 'Đang xem vị trí để biết bạn đã lên xe chưa.' }
  } else if (arrival) {
    status = {
      icon: arrival.status === 'scheduled' ? Loader2 : BusFront,
      tone: arrival.status === 'at-stop' ? 'bg-a11y-green text-white' : arrival.status === 'approaching' ? 'bg-a11y-orange text-foreground' : 'bg-foreground text-white',
      title: arrival.status === 'at-stop' ? `Xe ${leg.route} đã đến` : arrival.status === 'approaching' ? `Xe ${leg.route} sắp vào trạm` : `Xe ${leg.route}: ${arrival.minutes} phút nữa`,
      detail: `Đón tại trạm ${leg.fromStopName}, hướng ${arrival.headsign}.`,
    }
  } else if (loaded && !loaded.pending) {
    status = { icon: BusFront, tone: 'bg-foreground text-white', title: `Chưa có xe ${leg.route}`, detail: `Hệ thống xe buýt thành phố chưa báo xe nào đang đến trạm ${leg.fromStopName}.` }
  } else {
    status = { icon: Loader2, tone: 'bg-foreground text-white', title: offline ? 'Chưa tải được giờ xe' : 'Đang tìm xe…', detail: offline ? 'Hãy kiểm tra mạng. Đang thử lại.' : `Trạm ${leg.fromStopName}.` }
  }
  const StatusIcon = status.icon
  const willBoard = arrival && confirmed === arrival.tripKey

  async function confirm() {
    if (!arrival || !leg) return
    buzz()
    const { tripKey } = arrival
    if (willBoard) {
      setConfirmed(null)
      setDeclined(true)
      // Without boarding there is nothing to help with.
      help.current?.cancel(true)
      // Still being told: that takes itself back.
      const ok = told !== tripKey || (await boarding.confirm(leg.route, tripKey, false, 'button'))
      speak(ok ? SAY.driverUntold : SAY.driverUntoldFailed)
      return
    }
    // Kept at once, so the guide goes on even when the bus leaves before the server answers.
    take(tripKey)
    help.current?.ask(true)
    const ok = await boarding.confirm(leg.route, tripKey, true, 'button')
    speak(
      ok
        ? SAY.driverTold(leg.route, leg.fromStopName)
        : SAY.driverNotTold,
    )
  }

  function gotOff() {
    buzz()
    finishRide(SAY.gotOff, true)
  }

  /** The same as the box shows, in the guide's own words. */
  function spokenStatus() {
    if (leg && phase.name === 'riding' && ride) return ride.remaining === 1 ? SAY.rideNextIsYours(leg.toStopName ?? '') : SAY.rideStops(ride.remaining, ride.minutes)
    if (leg && phase.name === 'riding-real') {
      if (!rideBus) return SAY.rideRealUnknown(leg.toStopName ?? '')
      if (rideBus.status === 'at-stop') return SAY.rideRealHere(leg.toStopName ?? '')
      return rideBus.status === 'approaching' ? SAY.rideRealNear(leg.toStopName ?? '') : SAY.rideRealMinutes(leg.toStopName ?? '', rideBus.minutes)
    }
    if (leg && leaving) return SAY.leftChecking(leg.route)
    if (leg && phase.name === 'waiting' && arrival) {
      if (arrival.status === 'at-stop') return SAY.busHere(leg.route, real, leg.fromStopName)
      return arrival.status === 'approaching' ? SAY.busNear(leg.route) : SAY.busStatus(leg.route, real, arrival.headsign, arrival.minutes)
    }
    if (leg && phase.name === 'waiting' && !sourceUnknown) return SAY.busNone(leg.route, leg.fromStopName)
    if (phase.name === 'waiting') return offline ? SAY.offlineRetrying : SAY.arrivalsLoading
    return `${label}${status.title}. ${status.detail}`
  }

  function notBoarded() {
    buzz()
    said.current = ''
    watched.current = null
    intro.current = null
    if (leaving) setMissed((n) => n + 1)
    setLeaving(null)
    qr.close()
    setPhase({ name: 'waiting' })
    speak(SAY.backToWaiting(leg!.route, leg!.fromStopName))
  }

  return (
    <section aria-label="Theo dõi chuyến đi" className="flex flex-col gap-3">
      {qr.pass && qr.open !== null && <BoardingPassDialog large pass={qr.pass} route={qr.open} onClose={qr.close} />}
      <button
        type="button"
        onClick={() => speak(spokenStatus())}
        aria-label={`${label}${status.title}. ${status.detail} Chạm để nghe lại.`}
        className={cn('flex w-full items-center gap-4 rounded-3xl border-4 border-foreground p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30', status.tone)}
      >
        <StatusIcon className={cn('size-14 shrink-0', status.icon === Loader2 && 'animate-spin')} strokeWidth={2.4} aria-hidden="true" />
        <span>
          <span className="block text-3xl font-extrabold leading-tight">{status.title}</span>
          <span className="block text-lg font-bold leading-snug">{status.detail}</span>
        </span>
      </button>

      {walk.left !== null && walk.left > 0 && (
        <button
          type="button"
          onClick={() => speak(walk.now() ?? SAY.walkNone)}
          aria-label={`Đi bộ đến trạm, còn ${metersLabel(walk.left)}. Chạm để nghe chỉ đường.`}
          className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
        >
          <Footprints className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          <span className="text-2xl font-extrabold leading-tight">Đi bộ đến trạm: còn {metersLabel(walk.left)}</span>
        </button>
      )}

      {phase.name === 'waiting' && arrival && !leaving && (
        <button
          type="button"
          onClick={confirm}
          aria-pressed={Boolean(willBoard)}
          className={cn(
            'flex w-full items-center gap-4 rounded-3xl border-4 border-foreground p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30',
            willBoard ? 'bg-a11y-green text-white' : 'bg-a11y-yellow text-foreground',
          )}
        >
          {willBoard && told !== confirmed ? (
            <Loader2 className="size-12 shrink-0 animate-spin" strokeWidth={2.4} aria-hidden="true" />
          ) : willBoard ? (
            <CheckCircle2 className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          ) : (
            <Hand className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          )}
          <span className="text-2xl font-extrabold leading-tight">
            {!willBoard ? 'Tôi sẽ lên xe này' : told === confirmed ? 'Đã báo tài xế: tôi sẽ lên xe' : 'Đang báo tài xế: tôi sẽ lên xe…'}
          </span>
        </button>
      )}

      {going && qr.pass && (
        <button
          type="button"
          onClick={() => qr.show(leg.route)}
          className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
        >
          <QrCode className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          <span className="text-2xl font-extrabold leading-tight">Mở mã QR lên xe</span>
        </button>
      )}

      {phase.name === 'riding-real' && (
        <button
          type="button"
          onClick={gotOff}
          className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
        >
          <MapPinCheck className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          <span className="text-2xl font-extrabold leading-tight">Tôi đã xuống xe</span>
        </button>
      )}

      {canGoBack && (
        <button
          type="button"
          onClick={notBoarded}
          className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
        >
          <Undo2 className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          <span className="text-2xl font-extrabold leading-tight">Tôi chưa lên xe</span>
        </button>
      )}
      <p className="text-base font-medium text-muted-foreground">
        {sourceUnknown ? '' : simulated ? 'Vị trí xe đang được mô phỏng, chưa phải GPS thật.' : 'Giờ đến theo hệ thống xe buýt thành phố, có thể trễ 1–2 phút.'}
      </p>
    </section>
  )
}
