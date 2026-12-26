import { useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { BusFront, CheckCircle2, Hand, MapPinCheck, QrCode, Undo2, type LucideIcon } from 'lucide-react-native'
import { VIBRATE_NO, VIBRATE_YES, interpretHeardAnswer, shouldAsk, startBoardingDialogue, type DialogueStage } from '@/lib/boarding-dialogue'
import { PASS_OPEN_MS } from '@/lib/boarding-pass'
import type { Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { cityRide, hasArrived, isCityTrip, lineArrivals, rideStatus, tripDepartureMs, type Arrival } from '@/lib/live-arrivals'
import { interpretGuideCommand } from '@/lib/voice-command'
import { BoardingPassDialog } from '~/components/boarding-pass-dialog'
import { Button, T } from '~/components/ui'
import { useBoardingPass } from '~/lib/boarding-pass'
import { useBoarding, useCityFeeds, useNow, useStations } from '~/lib/hooks'
import { buzz, dialogueVoice, isSpeaking, prepareMicrophone, speak } from '~/lib/speech'
import { C } from '~/lib/theme'
import { BoardingQuestion } from './boarding-question'
import { BigRow, Spinner } from './controls'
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

/**
 * Follows the trip for the rider and says what matters as it happens: how long until the bus,
 * that it is pulling in, each stop near the end of the ride, and when to get off.
 * Real buses are followed where the city reports them, otherwise simulated ones; a ride goes on as it began.
 * The same guide as components/passenger/accessible/journey-guide.tsx on the web; keep their sentences alike.
 */
export function JourneyGuide({ trip }: { trip: Trip }) {
  // Android stops the app's clock once the screen turns off, and with it the announcements.
  useKeepAwake()
  const legs = trip.legs ?? []
  const [legIndex, setLegIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>({ name: 'waiting' })
  /** The bus (trip key) the rider told the driver they will board. */
  const [confirmed, setConfirmed] = useState<string | null>(null)
  /** The buses the rider chose not to take; the guide follows the next one. */
  const [skipped, setSkipped] = useState<string[]>([])
  const [question, setQuestion] = useState<{ tripKey: string; stage: DialogueStage } | null>(null)
  const dialogue = useRef<ReturnType<typeof startBoardingDialogue> | null>(null)
  /** The buses asked about: each is asked about once. */
  const askedFor = useRef(new Set<string>())
  const { hears, guiding } = useVoiceInput()
  /** The dialogue has the voice, so the guide's own announcements wait. */
  const asking = useRef(false)
  const leg = legs[legIndex]

  const stationIds = useMemo(() => (leg ? [leg.fromStopId] : []), [leg])
  const { stations, failed, retry } = useStations(stationIds, { city: true })
  const now = useNow(1000)
  const boarding = useBoarding(leg?.fromStopId ?? '')

  const loaded = leg ? stations[leg.fromStopId] : undefined
  const line = loaded?.lines.find((p) => p.key === `${leg?.route}.${leg?.direction}`)
  const from = line && leg ? line.line.stops.findIndex((s) => s.id === leg.fromStopId) : -1
  const to = line && leg?.toStopId ? line.line.stops.findIndex((s, i) => i > from && s.id === leg.toStopId) : -1

  const real = loaded?.real ?? false
  const arrivals = line && leg && phase.name === 'waiting' && !loaded?.pending ? lineArrivals(line, leg.fromStopId, now) : []
  // Real buses can overtake each other, so the one the rider said yes to is followed until it is gone.
  const arrival: Arrival | undefined = arrivals.find((a) => a.tripKey === confirmed) ?? arrivals.find((a) => !skipped.includes(a.tripKey))
  const ride = line && phase.name === 'riding' && to > from ? rideStatus(line, from, to, phase.leftAt, now) : undefined
  const toStopId = leg?.toStopId
  const rideIds = useMemo(() => (phase.name === 'riding-real' && toStopId ? [toStopId] : []), [phase.name, toStopId])
  const rideFeed = useCityFeeds(rideIds)[toStopId ?? '']
  const rideBus = line && toStopId && phase.name === 'riding-real' ? cityRide(line, toStopId, rideFeed, phase.busId, now) : undefined
  const sourceUnknown = phase.name === 'waiting' && (!loaded || loaded.pending)
  const simulated = phase.name === 'waiting' ? !sourceUnknown && !real : phase.name === 'done' ? !phase.real : phase.name === 'riding'
  /** Said before anything about a simulated bus, so it is never taken for a real one. */
  const label = simulated ? 'Mô phỏng: ' : ''

  // The rider's QR code opens by itself when the bus they said yes to is here. It closes by itself later, because a
  // rider who cannot see it would not know that it covers the buttons.
  const going = arrival !== undefined && confirmed === arrival.tripKey
  const qr = useBoardingPass(going ? { tripKey: `${leg?.fromStopId}:${arrival.tripKey}`, route: arrival.route, here: hasArrived(arrival) } : null)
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

  // Re-checked every few seconds, so an update held back while the voice was busy is said once it is free.
  const quietTick = Math.floor(now / 3000)
  // What was last said, so each event is announced once.
  const said = useRef('')
  const watched = useRef<Watched | null>(null)
  const rideWatched = useRef<Watched | null>(null)
  /** The minutes-left figure said last, so the first announcement is not repeated as a reminder. */
  const minutesSaid = useRef<number | null>(null)
  /** Routine updates wait for the voice to finish (the trip's steps are read first); urgent ones cut in. True once said. */
  function announce(key: string, text: string, vibration?: number[]) {
    if (said.current === key || asking.current) return false
    if (!vibration && isSpeaking()) return false
    said.current = key
    if (vibration) buzz(vibration)
    speak(text)
    return true
  }

  useEffect(() => {
    if (!qrOpen || qrSaid.current || asking.current || isSpeaking()) return
    // Said again when something more urgent cut it off.
    speak(SAY.passOpen, { onEnd: () => (qrSaid.current = true) })
  }, [qrOpen, quietTick])

  /** Asks by voice, with two half-screen buttons as the other way to answer. */
  function askToBoard(a: Arrival) {
    askedFor.current.add(a.tripKey)
    asking.current = true
    dialogue.current = startBoardingDialogue({
      route: a.route,
      atStop: a.status === 'at-stop',
      simulated: !isCityTrip(a.tripKey),
      voice: dialogueVoice,
      onStage: (stage) => {
        asking.current = stage !== 'buttons'
        setQuestion({ tripKey: a.tripKey, stage })
      },
      onAnswer: (answer, method) => {
        asking.current = true
        setQuestion(null)
        if (answer === 'yes') {
          buzz(VIBRATE_YES)
          setConfirmed(a.tripKey)
          void boarding.confirm(a.route, a.tripKey, true, method).then((ok) => {
            if (!ok) speak(SAY.driverNotTold)
          })
        } else {
          buzz(VIBRATE_NO)
          watched.current = null
          said.current = ''
          setSkipped((previous) => [...previous, a.tripKey])
        }
      },
      onEnd: () => {
        asking.current = false
      },
    })
  }

  function stopAsking() {
    dialogue.current?.cancel()
    dialogue.current = null
    asking.current = false
    setQuestion(null)
  }

  useEffect(() => {
    void prepareMicrophone()
    return () => dialogue.current?.cancel()
  }, [])

  // Waiting at the stop.
  useEffect(() => {
    if (phase.name !== 'waiting' || !leg || !line || !loaded || loaded.pending) return
    const previous = watched.current
    watched.current = arrival ? watch(arrival, now) : null

    // The bus waited for is gone: it has left, perhaps while the screen was off, or real and simulated buses changed places.
    if (previous && !arrivals.some((a) => a.tripKey === previous.tripKey)) {
      stopAsking()
      const wasReal = isCityTrip(previous.tripKey)
      const mine = confirmed === previous.tripKey
      if (mine) setConfirmed(null)
      said.current = `gone:${previous.tripKey}`
      minutesSaid.current = arrival?.minutes ?? null
      const next = !arrival
        ? SAY.busNoOther(leg.route)
        : wasReal && !real
          ? SAY.nowSimulated(leg.route, arrival.minutes)
          : SAY.busNext(arrival.minutes)
      const askAgain = mine ? ` ${SAY.willAskAgain}` : ''

      if (!wasReal && real) {
        if (mine) void boarding.confirm(leg.route, previous.tripKey, false, 'button')
        speak(`${SAY.nowReal} ${next}${askAgain}`)
      } else if (wasReal && !isDue(previous, now)) {
        speak(`${SAY.busLost(leg.route)} ${next}${askAgain}`)
      } else if (!mine) {
        speak(`${SAY.busGone(leg.route, wasReal)} ${next}`)
      } else if (to <= from) {
        setPhase({ name: 'done', real: wasReal })
        speak(wasReal ? SAY.leftReal(leg.route, hears) : `${SAY.busGone(leg.route, false)} ${SAY.goodbye}`)
      } else if (wasReal) {
        rideWatched.current = null
        setPhase({ name: 'riding-real', busId: previous.busId })
        speak(SAY.rideRealStart(leg.route, leg.toStopName ?? '', hears))
      } else {
        setPhase({ name: 'riding', leftAt: tripDepartureMs(line, leg.fromStopId, previous.tripKey) ?? now })
        speak(SAY.rideStart(leg.route, leg.toStopName ?? '', hears))
      }
      return
    }
    if (!arrival) {
      announce('none', SAY.busNone(leg.route, leg.fromStopName))
      return
    }

    // Cuts in on a long message only when little time is left to answer.
    if (confirmed !== arrival.tripKey && !askedFor.current.has(arrival.tripKey) && shouldAsk(arrival)) {
      if (!isSpeaking() || arrival.etaSec <= 15) askToBoard(arrival)
      return
    }

    if (arrival.status === 'at-stop') {
      const here = SAY.busHere(leg.route, real, leg.fromStopName)
      announce(`${arrival.tripKey}:here`, `${here}${confirmed === arrival.tripKey ? '' : ` ${hears ? SAY.sayToBoard : SAY.pressToBoard}`}`, [400, 150, 400, 150, 400])
    } else if (arrival.status === 'approaching') {
      announce(`${arrival.tripKey}:near`, SAY.busNear(leg.route, real), [200, 100, 200])
    } else if (said.current === '' || said.current === 'none' || said.current.startsWith('leg:')) {
      if (announce(`${arrival.tripKey}:first`, SAY.busFirst(leg.route, real, arrival.headsign, leg.fromStopName, arrival.minutes))) minutesSaid.current = arrival.minutes
    } else if (REMINDERS.includes(arrival.minutes) && arrival.minutes < (minutesSaid.current ?? Infinity)) {
      if (announce(`${arrival.tripKey}:${arrival.minutes}`, SAY.busMinutes(leg.route, real, arrival.minutes))) minutesSaid.current = arrival.minutes
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival?.tripKey, arrival?.status, arrival?.minutes, real, loaded?.pending, phase.name, quietTick])

  /** The ride is over: on to the next bus of the trip, or done. */
  function finishRide(opening: string, wasReal: boolean) {
    if (!leg) return
    const more = legs[legIndex + 1]
    if (more) {
      said.current = `leg:${legIndex + 1}`
      watched.current = null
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
    if (phase.name !== 'riding-real' || !leg || rideFeed === undefined) return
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

  const canGoBack = phase.name === 'riding' || phase.name === 'riding-real' || (phase.name === 'done' && phase.real && to <= from)
  useEffect(() => {
    guiding.current = phase.name !== 'done'
    return () => {
      guiding.current = false
    }
  }, [guiding, phase.name])

  // The buttons below, by voice.
  useHeard((text) => {
    if (question && !qrOpen) {
      const answer = interpretHeardAnswer(text)
      if (answer) dialogue.current?.answer(answer)
      return answer !== null
    }
    const command = interpretGuideCommand(text, {
      route: leg?.route ?? '',
      waiting: phase.name === 'waiting' && arrival !== undefined,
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
    else if (command === 'status') speak(spokenStatus())
    return command !== null
  })

  if (!leg) return null
  if (!loaded && failed) {
    return (
      <View style={{ gap: 10 }}>
        <T size={19} weight={700} accessibilityLiveRegion="assertive">
          Chưa tải được giờ xe đến. Hãy kiểm tra mạng.
        </T>
        <Button label="Thử lại" tone="dark" onPress={retry} />
      </View>
    )
  }
  // Nothing to follow for this trip (route data missing): the written steps below still apply.
  if (loaded && (!line || from === -1)) return null

  let status: { icon: LucideIcon | null; bg: string; title: string; detail: string }
  if (phase.name === 'done') {
    status = { icon: MapPinCheck, bg: C.green, title: to > from ? 'Đã đến nơi' : phase.real ? 'Xe có lẽ đã rời trạm' : 'Xe đã rời trạm', detail: to > from ? `Bạn đã xuống tại trạm ${leg.toStopName}.` : 'Chúc bạn đi đường an toàn.' }
  } else if (phase.name === 'riding' && ride) {
    status = {
      icon: BusFront,
      bg: C.blue,
      title: ride.remaining === 1 ? 'Trạm kế tiếp: xuống xe' : `Còn ${ride.remaining} trạm`,
      detail: `Đang trên xe số ${leg.route}. Xuống tại trạm ${leg.toStopName}, khoảng ${ride.minutes} phút nữa.`,
    }
  } else if (phase.name === 'riding-real') {
    const near = rideBus && rideBus.status !== 'scheduled'
    status = {
      icon: BusFront,
      bg: C.blue,
      title: !rideBus ? 'Hãy hỏi tài xế trạm xuống' : near ? 'Sắp đến trạm xuống' : `Còn khoảng ${rideBus.minutes} phút`,
      detail: `Đang trên xe số ${leg.route}. Xuống tại trạm ${leg.toStopName}.${rideBus ? ' Hãy hỏi tài xế trước khi xuống.' : ' Chưa có dữ liệu thật về xe này.'}`,
    }
  } else if (arrival) {
    const here = arrival.status === 'at-stop'
    const soon = arrival.status === 'approaching'
    status = {
      icon: BusFront,
      bg: here ? C.green : soon ? C.orange : C.foreground,
      title: here ? `Xe ${leg.route} đã đến` : soon ? `Xe ${leg.route} sắp vào trạm` : `Xe ${leg.route}: ${arrival.minutes} phút nữa`,
      detail: `Đón tại trạm ${leg.fromStopName}, hướng ${arrival.headsign}.`,
    }
  } else if (loaded && !loaded.pending) {
    status = { icon: BusFront, bg: C.foreground, title: `Chưa có xe ${leg.route}`, detail: `Hệ thống xe buýt thành phố chưa báo xe nào đang đến trạm ${leg.fromStopName}.` }
  } else {
    status = { icon: null, bg: C.foreground, title: 'Đang tìm xe…', detail: `Trạm ${leg.fromStopName}.` }
  }
  const StatusIcon = status.icon

  async function confirm() {
    if (!arrival || !leg) return
    const { tripKey } = arrival
    if (going) {
      setConfirmed(null)
      const ok = await boarding.confirm(leg.route, tripKey, false, 'button')
      return speak(ok ? SAY.driverUntold : SAY.driverUntoldFailed)
    }
    // Kept at once, so the guide goes on even when the bus leaves before the server answers.
    setConfirmed(tripKey)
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
    if (leg && phase.name === 'waiting' && arrival) {
      if (arrival.status === 'at-stop') return SAY.busHere(leg.route, real, leg.fromStopName)
      return arrival.status === 'approaching' ? SAY.busNear(leg.route, real) : SAY.busStatus(leg.route, real, arrival.headsign, arrival.minutes)
    }
    if (leg && phase.name === 'waiting' && !sourceUnknown) return SAY.busNone(leg.route, leg.fromStopName)
    return `${label}${status.title}. ${status.detail}`
  }

  function notBoarded() {
    if (!leg) return
    said.current = ''
    watched.current = null
    setPhase({ name: 'waiting' })
    speak(SAY.backToWaiting(leg.route, leg.fromStopName))
  }

  return (
    <View style={{ gap: 12 }}>
      {qr.pass && qr.open !== null && <BoardingPassDialog large pass={qr.pass} route={qr.open} onClose={qr.close} />}
      {question && question.tripKey === arrival?.tripKey && (
        <BoardingQuestion route={leg.route} stage={question.stage} simulated={simulated} onAnswer={(answer) => dialogue.current?.answer(answer)} />
      )}
      <BigRow bg={status.bg} label={`${label}${status.title}. ${status.detail} Chạm để nghe lại.`} onPress={() => speak(spokenStatus())}>
        {StatusIcon ? <StatusIcon size={52} strokeWidth={2.4} color={C.white} /> : <Spinner color={C.white} />}
        <View style={{ flex: 1 }}>
          <T size={26} weight={800} color={C.white}>
            {status.title}
          </T>
          <T size={17} weight={700} color={C.white}>
            {status.detail}
          </T>
        </View>
      </BigRow>

      {phase.name === 'waiting' && arrival && (
        <BigRow bg={going ? C.green : C.yellow} selected={going} label={going ? 'Đã báo tài xế: tôi sẽ lên xe. Chạm để huỷ.' : 'Tôi sẽ lên xe này'} onPress={() => void confirm()}>
          {going ? <CheckCircle2 size={46} strokeWidth={2.4} color={C.white} /> : <Hand size={46} strokeWidth={2.4} color={C.foreground} />}
          <T size={22} weight={800} color={going ? C.white : C.foreground} style={{ flex: 1 }}>
            {going ? 'Đã báo tài xế: tôi sẽ lên xe' : 'Tôi sẽ lên xe này'}
          </T>
        </BigRow>
      )}
      {going && qr.pass && (
        <BigRow label="Mở mã QR lên xe" onPress={() => qr.show(leg.route)}>
          <QrCode size={46} strokeWidth={2.4} color={C.foreground} />
          <T size={22} weight={800} style={{ flex: 1 }}>
            Mở mã QR lên xe
          </T>
        </BigRow>
      )}
      {phase.name === 'riding-real' && (
        <BigRow label="Tôi đã xuống xe" onPress={gotOff}>
          <MapPinCheck size={46} strokeWidth={2.4} color={C.foreground} />
          <T size={22} weight={800} style={{ flex: 1 }}>
            Tôi đã xuống xe
          </T>
        </BigRow>
      )}
      {canGoBack && (
        <BigRow label="Tôi chưa lên xe" onPress={notBoarded}>
          <Undo2 size={46} strokeWidth={2.4} color={C.foreground} />
          <T size={22} weight={800} style={{ flex: 1 }}>
            Tôi chưa lên xe
          </T>
        </BigRow>
      )}
      <T size={15} weight={500} color={C.mutedForeground}>
        {sourceUnknown ? '' : simulated ? 'Vị trí xe đang được mô phỏng, chưa phải GPS thật.' : 'Giờ đến theo hệ thống xe buýt thành phố, có thể trễ 1–2 phút.'} Hãy giữ màn hình sáng để nghe báo.
      </T>
    </View>
  )
}
