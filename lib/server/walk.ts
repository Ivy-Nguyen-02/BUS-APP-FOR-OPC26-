import 'server-only'
import type { LatLng } from '@/lib/bus-data'
import { turnFrom, type WalkRoute } from '@/lib/walk'

const TIMEOUT_MS = 6000

type Instruction = { routeOffsetInMeters: number; instructionType?: string; maneuver?: string; turnAngleInDecimalDegrees?: number; street?: string }
type Answer = {
  routes?: { summary: { lengthInMeters: number }; legs: { points: { latitude: number; longitude: number }[] }[]; guidance?: { instructions: Instruction[] } }[]
}

/** The way on foot between two points, from TomTom. Null when there is none, no key, or no answer. */
export async function walkRoute(from: LatLng, to: LatLng): Promise<WalkRoute | null> {
  const key = process.env.TOMTOM_API_KEY
  if (!key) return null
  // This API takes the key only in the address, so the address is never logged.
  const query = new URLSearchParams({ key, travelMode: 'pedestrian', routeType: 'shortest', instructionsType: 'coded' })
  try {
    const ask = () => fetch(`https://api.tomtom.com/routing/1/calculateRoute/${from.join(',')}:${to.join(',')}/json?${query}`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    let res = await ask()
    // Only a few questions a second are allowed.
    if (res.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1000))
      res = await ask()
    }
    if (!res.ok) {
      console.error(`[walk] TomTom answered ${res.status}`)
      return null
    }
    const route = ((await res.json()) as Answer).routes?.[0]
    if (!route) return null
    return {
      meters: route.summary.lengthInMeters,
      points: route.legs.flatMap((leg) => leg.points.map((p): LatLng => [p.latitude, p.longitude])),
      turns: (route.guidance?.instructions ?? []).flatMap((i) => {
        const turn = turnFrom(i.maneuver, i.turnAngleInDecimalDegrees)
        return turn ? [{ at: i.routeOffsetInMeters, turn, street: i.street || null }] : []
      }),
      street: route.guidance?.instructions[0]?.street || null,
    }
  } catch (error) {
    console.error('[walk] TomTom did not answer:', error instanceof Error ? error.name : 'unknown error')
    return null
  }
}
