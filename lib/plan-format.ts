import type { GuideStep, Trip } from './bus-data'
import type { PlanOption, PlanResult } from './plan-types'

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

/** The option as steps a person follows, in order. */
export function planSteps(option: PlanOption, destination: string): GuideStep[] {
  const steps: GuideStep[] = []
  option.legs.forEach((leg, i) => {
    const walk = option.walkMeters[i === 0 ? 0 : 1]
    const where = `trạm ${leg.from.name}${leg.from.street ? `, ${leg.from.street}` : ''}`
    if (i === 0) steps.push({ kind: 'walk', text: `Đi bộ ${metersLabel(walk)} đến ${where}.` })
    else steps.push({ kind: 'transfer', text: walk > 20 ? `Đổi xe: đi bộ ${metersLabel(walk)} đến ${where}.` : `Đổi xe ngay tại ${where}.` })
    steps.push({ kind: 'bus', text: `Đón xe buýt số ${leg.route} hướng ${leg.headsign}, đi ${leg.stopCount} trạm, xuống tại trạm ${leg.to.name}.` })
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
    name: `Đến ${result.to.name}`,
    destination: result.to.name,
    route: option.legs[0].route,
    fromStopId: option.legs[0].from.id,
    duration: `khoảng ${minutesLabel(option.totalMinutes)}`,
    steps: planSteps(option, result.to.name),
    legs: option.legs.map((leg) => ({
      route: leg.route,
      direction: leg.direction,
      fromStopId: leg.from.id,
      fromStopName: leg.from.name,
      toStopId: leg.to.id,
      toStopName: leg.to.name,
    })),
  }
}
