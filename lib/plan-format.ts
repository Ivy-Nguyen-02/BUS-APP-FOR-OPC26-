import type { GuideStep, Trip } from './bus-data'
import type { Place, PlanOption, PlanResult } from './plan-types'

/** 95 → "1 giờ 35 phút" */
export function minutesLabel(minutes: number) {
  if (minutes < 60) return `${minutes} phút`
  const rest = minutes % 60
  return rest ? `${Math.floor(minutes / 60)} giờ ${rest} phút` : `${Math.floor(minutes / 60)} giờ`
}

/** Metres on foot, rounded the way people say them. */
export function metersLabel(meters: number) {
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} mét`
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`
}

/** What is written under the name of a place: "Chùa · 103 Âu Cơ · cách trạm Chợ Tân Phước 90 mét". */
export const placeLine = (place: Place) =>
  [place.kind, place.detail, place.stop && (place.stop.meters < 30 ? `ngay trạm ${place.stop.name}` : `cách trạm ${place.stop.name} ${metersLabel(place.stop.meters)}`)].filter(Boolean).join(' · ')

/** What the voice guide calls a stop: its name alone. Some are named only by a house number, which says nothing without the street. */
export const stopLabel = (stop: { name: string; street?: string | null }) => (/^\d+$/.test(stop.name.trim()) && stop.street ? stop.street : stop.name)

/** The option as steps a person follows, in order. `streets` adds the address of each stop and how far it is as the crow flies, for those who see the map; the voice guide knows the way on foot. */
export function planSteps(option: PlanOption, destination: string, { streets }: { streets: boolean }): GuideStep[] {
  const steps: GuideStep[] = []
  option.legs.forEach((leg, i) => {
    const walk = option.walkMeters[i === 0 ? 0 : 1]
    const where = streets && leg.from.street ? `trạm ${leg.from.name}, ${leg.from.street}` : `trạm ${stopLabel(leg.from)}`
    if (i === 0) steps.push({ kind: 'walk', text: streets ? `Đi bộ ${metersLabel(walk)} đến ${where}.` : `Đi bộ đến ${where}.` })
    else steps.push({ kind: 'transfer', text: walk > 20 ? `Đổi xe: đi bộ ${metersLabel(walk)} đến ${where}.` : `Đổi xe ngay tại ${where}.` })
    steps.push({ kind: 'bus', text: `Đón xe buýt số ${leg.route} hướng ${leg.headsign}, đi ${leg.stopCount} trạm, xuống tại trạm ${stopLabel(leg.to)}.` })
  })
  const end = option.walkMeters[2]
  steps.push({ kind: 'arrive', text: end > 20 ? `Đi bộ ${metersLabel(end)} đến ${destination}.` : `Bạn đã đến ${destination}.` })
  return steps
}

/** The fastest option as a Trip for the voice guide. */
export function planToTrip(result: PlanResult): Trip | null {
  const option = result.options[0]
  if (!option) return null
  return {
    id: -1,
    name: `Đến ${result.to.name.replace(/^Gần /, 'gần ')}`,
    destination: result.to.name,
    route: option.legs[0].route,
    fromStopId: option.legs[0].from.id,
    duration: `khoảng ${minutesLabel(option.totalMinutes)}`,
    note: result.to.note,
    steps: planSteps(option, result.to.name, { streets: false }),
    legs: option.legs.map((leg) => ({
      route: leg.route,
      direction: leg.direction,
      fromStopId: leg.from.id,
      fromStopName: stopLabel(leg.from),
      toStopId: leg.to.id,
      toStopName: stopLabel(leg.to),
    })),
  }
}
