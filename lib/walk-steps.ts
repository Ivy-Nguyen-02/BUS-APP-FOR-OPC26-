// Directions on foot to read on screen, for the web and the Android app. The voice guide of the blind mode is lib/walk.ts.

import type { LatLng } from './bus-data'
import { SAY, streetName } from './guide-script'
import { metersLabel } from './plan-format'
import type { PlanOption, PlanResult } from './plan-types'
import { locate, type Turn, type WalkRoute } from './walk'

const WALK_M_PER_MIN = 75
/** The next step is shown this long before its turn. */
const SOON_M = 10

export type WalkStep = { /** Metres along the way. */ at: number; turn: Turn | 'start' | 'there'; text: string }

export function walkSteps(route: WalkRoute, destination: string): WalkStep[] {
  const until = (i: number) => (route.turns[i]?.at ?? route.meters) - (route.turns[i - 1]?.at ?? 0)
  return [
    { at: 0, turn: 'start', text: `Đi thẳng ${metersLabel(until(0))}${route.street ? ` theo ${streetName(route.street)}` : ''}` },
    ...route.turns.map((t, i): WalkStep => ({ at: t.at, turn: t.turn, text: `${SAY.walkTurn(t.turn, t.street)}, đi ${metersLabel(until(i + 1))}` })),
    { at: route.meters, turn: 'there', text: `Tới ${destination}` },
  ]
}

/** Which step a walker who is `along` metres along the way is on. */
export const stepAt = (steps: WalkStep[], along: number) => Math.max(0, steps.findLastIndex((s) => s.at <= along + SOON_M))

/** Where on the way a position is, or null when it is not on it. */
export function alongWay(route: WalkRoute, at: LatLng, slack: number): number | null {
  const { along, off } = locate(route.points, at)
  return off <= slack ? along : null
}

export const walkLabel = (meters: number) => `${metersLabel(meters)} · khoảng ${Math.max(1, Math.round(meters / WALK_M_PER_MIN))} phút`

/** The three walks of a trip: to the first stop, between two buses, and from the last stop. Null where there is none. */
export function planWalks({ result, option }: { result: PlanResult; option: PlanOption }): ([LatLng, LatLng] | null)[] {
  const first = option.legs[0]
  const second = option.legs[1]
  const last = option.legs[option.legs.length - 1]
  const ends: ([LatLng, LatLng] | null)[] = [
    [result.from.position, first.from.position],
    second ? [first.to.position, second.from.position] : null,
    [last.to.position, result.to.position],
  ]
  return ends.map((pair, i) => (option.walkMeters[i] > 20 ? pair : null))
}

/** Which of these walks a step of the plan is about. */
export const WALK_OF_STEP = { walk: 0, transfer: 1, arrive: 2, bus: null } as const

/** The trip with the real distances on foot, where they are known, instead of those in a straight line. */
export const withWalks = (option: PlanOption, walks: (WalkRoute | null)[]): PlanOption => ({
  ...option,
  walkMeters: option.walkMeters.map((m, i) => walks[i]?.meters ?? m) as PlanOption['walkMeters'],
})
