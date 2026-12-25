'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { BusFront, CheckCircle2, Hand, Loader2, MapPinCheck, Undo2, type LucideIcon } from 'lucide-react'
import { VIBRATE_NO, VIBRATE_YES, shouldAsk, startBoardingDialogue, type DialogueStage } from '@/lib/boarding-dialogue'
import type { Trip } from '@/lib/bus-data'
import { lineArrivals, rideStatus, tripDepartureMs, type Arrival } from '@/lib/live-arrivals'
import { buzz, dialogueVoice, isSpeaking, prepareMicrophone, speak } from '@/lib/speech'
import { useBoarding } from '@/lib/use-boarding'
import { useNow } from '@/lib/use-now'
import { useStations } from '@/lib/use-stations'
import { cn } from '@/lib/utils'
import { BoardingQuestion } from './boarding-question'

/** Minutes before the bus at which the rider is told again how long is left. */
const REMINDERS = [10, 5, 3, 2, 1]

type Phase =
  | { name: 'waiting' }
  /** On the bus since `leftAt`, the moment it pulled away from the boarding stop. */
  | { name: 'riding'; leftAt: number }
  | { name: 'done' }

/**
 * Follows the trip for the rider and says what matters as it happens: how long until the bus,
 * that it is pulling in, each stop near the end of the ride, and when to get off.
 * Bus positions come from the same simulation as the station board, so the announcements match it.
 */
export function JourneyGuide({ trip }: { trip: Trip }) {
  const legs = trip.legs ?? []
  const [legIndex, setLegIndex] = useState(0)
  const [phase, setPhase] = useState<Phase>({ name: 'waiting' })
  /** The bus (trip key) the rider told the driver they will board. */
  const [confirmed, setConfirmed] = useState<string | null>(null)
  /** The bus the rider chose not to take; the guide follows the next one. */
  const [skipped, setSkipped] = useState<string | null>(null)
  const [question, setQuestion] = useState<{ tripKey: string; stage: DialogueStage } | null>(null)
  const dialogue = useRef<ReturnType<typeof startBoardingDialogue> | null>(null)
  /** The bus asked about last: each is asked about once. */
  const askedFor = useRef('')
  /** The dialogue has the voice, so the guide's own announcements wait. */
  const asking = useRef(false)
  const leg = legs[legIndex]

  const stationIds = useMemo(() => (leg ? [leg.fromStopId] : []), [leg])
  const stations = useStations(stationIds)
  const now = useNow(1000)
  const boarding = useBoarding(leg?.fromStopId ?? '')

  const loaded = leg ? stations[leg.fromStopId] : undefined
  const line = loaded?.lines.find((p) => p.key === `${leg?.route}.${leg?.direction}`)
  const from = line && leg ? line.line.stops.findIndex((s) => s.id === leg.fromStopId) : -1
  const to = line && leg?.toStopId ? line.line.stops.findIndex((s, i) => i > from && s.id === leg.toStopId) : -1

  const arrival: Arrival | undefined = line && leg && now !== null && phase.name === 'waiting' ? lineArrivals(line, leg.fromStopId, now).find((a) => a.tripKey !== skipped) : undefined
  const ride = line && now !== null && phase.name === 'riding' && to > from ? rideStatus(line, from, to, phase.leftAt, now) : undefined

  // Re-checked every few seconds, so an update held back while the voice was busy is said once it is free.
  const quietTick = now === null ? 0 : Math.floor(now / 3000)
  // What was last said, so each event is announced once.
  const said = useRef('')
  const watched = useRef<string | null>(null)
  /** The minutes-left figure said last, so the first announcement is not repeated as a reminder. */
  const minutesSaid = useRef<number | null>(null)
  /** Routine updates wait for the voice to finish (the trip's steps are read first); urgent ones cut in. */
  function announce(key: string, text: string, vibration?: number[]) {
    if (said.current === key || asking.current) return
    if (!vibration && isSpeaking()) return
    said.current = key
    if (vibration) buzz(vibration)
    speak(text)
  }

  /** Asks by voice, with two half-screen buttons as the other way to answer. */
  function askToBoard(a: Arrival) {
    askedFor.current = a.tripKey
    asking.current = true
    dialogue.current = startBoardingDialogue({
      route: a.route,
      atStop: a.status === 'at-stop',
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
            if (!ok) speak(`Chưa báo được cho tài xế, nhưng ứng dụng vẫn sẽ dẫn tiếp khi xe số ${a.route} rời trạm.`)
          })
        } else {
          buzz(VIBRATE_NO)
          watched.current = null
          said.current = ''
          setSkipped(a.tripKey)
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
    if (phase.name !== 'waiting' || !leg || !line || !arrival || now === null) return
    const previous = watched.current
    // Another bus is now the next one: the one waited for has left, perhaps while the tab was hidden.
    if (previous && previous !== arrival.tripKey) {
      watched.current = arrival.tripKey
      stopAsking()
      if (confirmed === previous) {
        setConfirmed(null)
        if (to > from) {
          setPhase({ name: 'riding', leftAt: tripDepartureMs(line, leg.fromStopId, previous) ?? now })
          announce(`ride:${previous}`, `Xe số ${leg.route} đã rời trạm. Ứng dụng sẽ đếm trạm và báo khi sắp đến trạm ${leg.toStopName}. Nếu bạn chưa lên xe, nhấn nút Tôi chưa lên xe.`)
        } else {
          setPhase({ name: 'done' })
          announce(`done:${previous}`, `Xe số ${leg.route} đã rời trạm. Chúc bạn đi đường an toàn.`)
        }
      } else {
        said.current = `missed:${previous}`
        speak(`Xe số ${leg.route} đã rời trạm. Xe tiếp theo đến sau ${arrival.minutes} phút.`)
      }
      return
    }
    watched.current = arrival.tripKey

    // Cuts in on a long message only when little time is left to answer.
    if (confirmed !== arrival.tripKey && askedFor.current !== arrival.tripKey && shouldAsk(arrival)) {
      if (!isSpeaking() || arrival.etaSec <= 15) askToBoard(arrival)
      return
    }

    if (arrival.status === 'at-stop') {
      announce(
        `${arrival.tripKey}:here`,
        `Xe buýt số ${leg.route} đã đến trạm ${leg.fromStopName}. Xin mời lên xe.${confirmed === arrival.tripKey ? '' : ' Nhấn nút vàng Tôi sẽ lên xe này để ứng dụng dẫn tiếp.'}`,
        [400, 150, 400, 150, 400],
      )
    } else if (arrival.status === 'approaching') {
      announce(`${arrival.tripKey}:near`, `Xe buýt số ${leg.route} sắp vào trạm. Hãy chuẩn bị.`, [200, 100, 200])
    } else if (said.current === '' || said.current.startsWith('leg:')) {
      minutesSaid.current = arrival.minutes
      announce(`${arrival.tripKey}:first`, `Xe buýt số ${leg.route} hướng ${arrival.headsign} sẽ đến trạm ${leg.fromStopName} sau ${arrival.minutes} phút. Ứng dụng sẽ báo khi xe đến.`)
    } else if (REMINDERS.includes(arrival.minutes) && minutesSaid.current !== arrival.minutes) {
      minutesSaid.current = arrival.minutes
      announce(`${arrival.tripKey}:${arrival.minutes}`, `Xe số ${leg.route} còn ${arrival.minutes} phút nữa.`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrival?.tripKey, arrival?.status, arrival?.minutes, phase.name, quietTick])

  // On the bus.
  useEffect(() => {
    if (phase.name !== 'riding' || !ride || !line || !leg) return
    const next = line.line.stops[Math.min(ride.at + 1, to)]?.name
    if (ride.arrived) {
      const more = legs[legIndex + 1]
      buzz([600, 200, 600, 200, 600])
      if (more) {
        said.current = `leg:${legIndex + 1}`
        watched.current = null
        speak(`Đã đến trạm ${leg.toStopName}. Xin mời xuống xe. Tiếp theo, đến trạm ${more.fromStopName} để đón xe buýt số ${more.route}.`)
        setLegIndex(legIndex + 1)
        setPhase({ name: 'waiting' })
      } else {
        const last = trip.steps.at(-1)
        said.current = 'arrived'
        // Planned trips end with the walk to the destination; say it, but not a step that only repeats the stop.
        speak(`Đã đến trạm ${leg.toStopName}. Xin mời xuống xe.${last?.kind === 'arrive' && last.text.startsWith('Đi bộ') ? ` ${last.text}` : ''}`)
        setPhase({ name: 'done' })
      }
    } else if (ride.remaining === 1) {
      announce(`r:${ride.at}`, `Trạm kế tiếp là ${leg.toStopName}, trạm bạn xuống. Hãy chuẩn bị và báo tài xế nếu cần hỗ trợ.`, [300, 150, 300])
    } else if (ride.remaining <= 3) {
      announce(`r:${ride.at}`, `Trạm kế tiếp: ${next}. Còn ${ride.remaining} trạm nữa đến trạm xuống.`)
    } else if (ride.remaining % 5 === 0) {
      announce(`r:${ride.at}`, `Còn ${ride.remaining} trạm nữa, khoảng ${ride.minutes} phút.`)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ride?.at, ride?.arrived, phase.name, quietTick])

  if (!leg) return null
  // Nothing to follow for this trip (route data missing): the written steps below still apply.
  if (loaded && (!line || from === -1)) return null

  let status: { icon: LucideIcon; tone: string; title: string; detail: string }
  if (phase.name === 'done') {
    status = { icon: MapPinCheck, tone: 'bg-a11y-green text-white', title: 'Đã đến nơi', detail: to > from ? `Bạn đã xuống tại trạm ${leg.toStopName}.` : 'Chúc bạn đi đường an toàn.' }
  } else if (phase.name === 'riding' && ride) {
    status = {
      icon: BusFront,
      tone: 'bg-a11y-blue text-white',
      title: ride.remaining === 1 ? 'Trạm kế tiếp: xuống xe' : `Còn ${ride.remaining} trạm`,
      detail: `Đang trên xe số ${leg.route}. Xuống tại trạm ${leg.toStopName}, khoảng ${ride.minutes} phút nữa.`,
    }
  } else if (arrival) {
    status = {
      icon: arrival.status === 'scheduled' ? Loader2 : BusFront,
      tone: arrival.status === 'at-stop' ? 'bg-a11y-green text-white' : arrival.status === 'approaching' ? 'bg-a11y-orange text-white' : 'bg-foreground text-white',
      title: arrival.status === 'at-stop' ? `Xe ${leg.route} đã đến` : arrival.status === 'approaching' ? `Xe ${leg.route} sắp vào trạm` : `Xe ${leg.route}: ${arrival.minutes} phút nữa`,
      detail: `Đón tại trạm ${leg.fromStopName}, hướng ${arrival.headsign}.`,
    }
  } else {
    status = { icon: Loader2, tone: 'bg-foreground text-white', title: 'Đang tìm xe…', detail: `Trạm ${leg.fromStopName}.` }
  }
  const StatusIcon = status.icon
  const willBoard = arrival && confirmed === arrival.tripKey

  async function confirm() {
    if (!arrival || !leg) return
    buzz()
    if (willBoard) {
      await boarding.confirm(leg.route, arrival.tripKey, false, 'button')
      setConfirmed(null)
      speak('Đã huỷ. Tài xế không còn được báo bạn lên xe này.')
      return
    }
    const ok = await boarding.confirm(leg.route, arrival.tripKey, true, 'button')
    setConfirmed(arrival.tripKey)
    speak(
      ok
        ? `Đã báo tài xế xe số ${leg.route}: bạn sẽ lên xe tại trạm ${leg.fromStopName}. Khi xe rời trạm, ứng dụng sẽ dẫn tiếp.`
        : `Chưa báo được cho tài xế, nhưng ứng dụng vẫn sẽ dẫn tiếp khi xe số ${leg.route} rời trạm.`,
    )
  }

  function notBoarded() {
    buzz()
    said.current = ''
    watched.current = null
    setPhase({ name: 'waiting' })
    speak(`Đã quay lại chờ xe số ${leg!.route} tại trạm ${leg!.fromStopName}.`)
  }

  return (
    <section aria-label="Theo dõi chuyến đi" className="flex flex-col gap-3">
      {question && question.tripKey === arrival?.tripKey && (
        <BoardingQuestion route={leg.route} stage={question.stage} onAnswer={(answer) => dialogue.current?.answer(answer)} />
      )}
      <button
        type="button"
        onClick={() => speak(`${status.title}. ${status.detail}`)}
        aria-label={`${status.title}. ${status.detail} Chạm để nghe lại.`}
        className={cn('flex w-full items-center gap-4 rounded-3xl border-4 border-foreground p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30', status.tone)}
      >
        <StatusIcon className={cn('size-14 shrink-0', status.icon === Loader2 && 'animate-spin')} strokeWidth={2.4} aria-hidden="true" />
        <span>
          <span className="block text-3xl font-extrabold leading-tight">{status.title}</span>
          <span className="block text-lg font-bold leading-snug">{status.detail}</span>
        </span>
      </button>

      {phase.name === 'waiting' && arrival && (
        <button
          type="button"
          onClick={confirm}
          aria-pressed={Boolean(willBoard)}
          className={cn(
            'flex w-full items-center gap-4 rounded-3xl border-4 border-foreground p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30',
            willBoard ? 'bg-a11y-green text-white' : 'bg-a11y-yellow text-foreground',
          )}
        >
          {willBoard ? <CheckCircle2 className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" /> : <Hand className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />}
          <span className="text-2xl font-extrabold leading-tight">{willBoard ? 'Đã báo tài xế: tôi sẽ lên xe' : 'Tôi sẽ lên xe này'}</span>
        </button>
      )}

      {phase.name === 'riding' && (
        <button
          type="button"
          onClick={notBoarded}
          className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
        >
          <Undo2 className="size-12 shrink-0" strokeWidth={2.4} aria-hidden="true" />
          <span className="text-2xl font-extrabold leading-tight">Tôi chưa lên xe</span>
        </button>
      )}
      <p className="text-base font-medium text-muted-foreground">Vị trí xe đang được mô phỏng, chưa phải GPS thật.</p>
    </section>
  )
}
