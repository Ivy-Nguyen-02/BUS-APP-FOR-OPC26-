import { useEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { BusFront, CheckCircle2, Hand, MapPinCheck, Undo2, type LucideIcon } from 'lucide-react-native'
import { VIBRATE_NO, VIBRATE_YES, shouldAsk, startBoardingDialogue, type DialogueStage } from '@/lib/boarding-dialogue'
import type { Trip } from '@/lib/bus-data'
import { lineArrivals, rideStatus, tripDepartureMs, type Arrival } from '@/lib/live-arrivals'
import { Button, T } from '~/components/ui'
import { useBoarding, useNow, useStations } from '~/lib/hooks'
import { buzz, dialogueVoice, isSpeaking, prepareMicrophone, speak } from '~/lib/speech'
import { C } from '~/lib/theme'
import { BoardingQuestion } from './boarding-question'
import { BigRow, Spinner } from './controls'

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
  const { stations, failed, retry } = useStations(stationIds)
  const now = useNow(1000)
  const boarding = useBoarding(leg?.fromStopId ?? '')

  const loaded = leg ? stations[leg.fromStopId] : undefined
  const line = loaded?.lines.find((p) => p.key === `${leg?.route}.${leg?.direction}`)
  const from = line && leg ? line.line.stops.findIndex((s) => s.id === leg.fromStopId) : -1
  const to = line && leg?.toStopId ? line.line.stops.findIndex((s, i) => i > from && s.id === leg.toStopId) : -1

  const arrival: Arrival | undefined = line && leg && phase.name === 'waiting' ? lineArrivals(line, leg.fromStopId, now).find((a) => a.tripKey !== skipped) : undefined
  const ride = line && phase.name === 'riding' && to > from ? rideStatus(line, from, to, phase.leftAt, now) : undefined

  // Re-checked every few seconds, so an update held back while the voice was busy is said once it is free.
  const quietTick = Math.floor(now / 3000)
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
    if (phase.name !== 'waiting' || !leg || !line || !arrival) return
    const previous = watched.current
    watched.current = arrival.tripKey
    // Another bus is now the next one: the one waited for has left, perhaps while the phone was locked.
    if (previous && previous !== arrival.tripKey) {
      stopAsking()
      if (confirmed !== previous) {
        said.current = `missed:${previous}`
        speak(`Xe số ${leg.route} đã rời trạm. Xe tiếp theo đến sau ${arrival.minutes} phút.`)
      } else if (to > from) {
        setConfirmed(null)
        setPhase({ name: 'riding', leftAt: tripDepartureMs(line, leg.fromStopId, previous) ?? now })
        said.current = `ride:${previous}`
        speak(`Xe số ${leg.route} đã rời trạm. Ứng dụng sẽ đếm trạm và báo khi sắp đến trạm ${leg.toStopName}. Nếu bạn chưa lên xe, nhấn nút Tôi chưa lên xe.`)
      } else {
        setConfirmed(null)
        setPhase({ name: 'done' })
        said.current = `done:${previous}`
        speak(`Xe số ${leg.route} đã rời trạm. Chúc bạn đi đường an toàn.`)
      }
      return
    }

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
    } else if (REMINDERS.includes(arrival.minutes) && minutesSaid.current !== arrival.minutes && !isSpeaking()) {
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
    status = { icon: MapPinCheck, bg: C.green, title: to > from ? 'Đã đến nơi' : 'Xe đã rời trạm', detail: to > from ? `Bạn đã xuống tại trạm ${leg.toStopName}.` : 'Chúc bạn đi đường an toàn.' }
  } else if (phase.name === 'riding' && ride) {
    status = {
      icon: BusFront,
      bg: C.blue,
      title: ride.remaining === 1 ? 'Trạm kế tiếp: xuống xe' : `Còn ${ride.remaining} trạm`,
      detail: `Đang trên xe số ${leg.route}. Xuống tại trạm ${leg.toStopName}, khoảng ${ride.minutes} phút nữa.`,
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
  } else {
    status = { icon: null, bg: C.foreground, title: 'Đang tìm xe…', detail: `Trạm ${leg.fromStopName}.` }
  }
  const StatusIcon = status.icon
  const willBoard = arrival !== undefined && confirmed === arrival.tripKey

  async function confirm() {
    if (!arrival || !leg) return
    const { tripKey } = arrival
    if (willBoard) {
      setConfirmed(null)
      const ok = await boarding.confirm(leg.route, tripKey, false, 'button')
      return speak(ok ? 'Đã huỷ. Tài xế không còn được báo bạn lên xe này.' : 'Đã huỷ trên điện thoại, nhưng chưa báo được cho tài xế.')
    }
    // Kept at once, so the guide goes on even when the bus leaves before the server answers.
    setConfirmed(tripKey)
    const ok = await boarding.confirm(leg.route, tripKey, true, 'button')
    speak(
      ok
        ? `Đã báo tài xế xe số ${leg.route}: bạn sẽ lên xe tại trạm ${leg.fromStopName}. Khi xe rời trạm, ứng dụng sẽ dẫn tiếp.`
        : `Chưa báo được cho tài xế, nhưng ứng dụng vẫn sẽ dẫn tiếp khi xe số ${leg.route} rời trạm.`,
    )
  }

  function notBoarded() {
    if (!leg) return
    said.current = ''
    watched.current = null
    setPhase({ name: 'waiting' })
    speak(`Đã quay lại chờ xe số ${leg.route} tại trạm ${leg.fromStopName}.`)
  }

  return (
    <View style={{ gap: 12 }}>
      {question && question.tripKey === arrival?.tripKey && (
        <BoardingQuestion route={leg.route} stage={question.stage} onAnswer={(answer) => dialogue.current?.answer(answer)} />
      )}
      <BigRow bg={status.bg} label={`${status.title}. ${status.detail} Chạm để nghe lại.`} onPress={() => speak(`${status.title}. ${status.detail}`)}>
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
        <BigRow bg={willBoard ? C.green : C.yellow} selected={willBoard} label={willBoard ? 'Đã báo tài xế: tôi sẽ lên xe. Chạm để huỷ.' : 'Tôi sẽ lên xe này'} onPress={() => void confirm()}>
          {willBoard ? <CheckCircle2 size={46} strokeWidth={2.4} color={C.white} /> : <Hand size={46} strokeWidth={2.4} color={C.foreground} />}
          <T size={22} weight={800} color={willBoard ? C.white : C.foreground} style={{ flex: 1 }}>
            {willBoard ? 'Đã báo tài xế: tôi sẽ lên xe' : 'Tôi sẽ lên xe này'}
          </T>
        </BigRow>
      )}
      {phase.name === 'riding' && (
        <BigRow label="Tôi chưa lên xe" onPress={notBoarded}>
          <Undo2 size={46} strokeWidth={2.4} color={C.foreground} />
          <T size={22} weight={800} style={{ flex: 1 }}>
            Tôi chưa lên xe
          </T>
        </BigRow>
      )}
      <T size={15} weight={500} color={C.mutedForeground}>
        Vị trí xe đang được mô phỏng, chưa phải GPS thật. Hãy giữ màn hình sáng để nghe báo.
      </T>
    </View>
  )
}
