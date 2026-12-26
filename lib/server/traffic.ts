import 'server-only'
import { TRAFFIC_TAGS, trafficRoads } from '@/lib/traffic'

const TIMEOUT_MS = 6000
export const VECTOR_TILE = 'application/vnd.mapbox-vector-tile'

/** Without a TomTom key there is no traffic data, and the maps do not offer the layer. */
export const hasTraffic = () => Boolean(process.env.TOMTOM_API_KEY)

/** The roads in one tile and how freely the traffic flows on them, as a vector tile from TomTom. Null when it does not answer with one. */
export async function trafficTile(z: number, x: number, y: number) {
  const key = process.env.TOMTOM_API_KEY
  if (!key) return null
  const roads = trafficRoads(z)
  const attributes = `tags(${TRAFFIC_TAGS.join()})${roads ? `,roadCategories(${roads.join()})` : ''}`
  const url = `https://api.tomtom.com/maps/orbis/traffic/flow/vector/tile/${z}/${x}/${y}?apiVersion=2&attributes=${encodeURIComponent(attributes)}`
  try {
    // The key goes in a header, so that it is in no address, log or error message.
    const res = await fetch(url, { headers: { 'TomTom-Api-Key': key, Accept: VECTOR_TILE }, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok || !res.headers.get('content-type')?.startsWith(VECTOR_TILE)) {
      console.error(`[traffic] TomTom answered ${res.status}`)
      return null
    }
    return { tile: await res.arrayBuffer(), cacheControl: keepAsAllowed(res.headers.get('cache-control')) }
  } catch (error) {
    console.error('[traffic] TomTom did not answer:', error instanceof Error ? error.name : 'unknown error')
    return null
  }
}

/** Kept exactly as long as TomTom says, and not at all when it does not say. */
function keepAsAllowed(header: string | null) {
  const maxAge = Number(/(?:^|[\s,])max-age=(\d+)/i.exec(header ?? '')?.[1] ?? 0)
  if (!maxAge || /no-store|no-cache|private/i.test(header ?? '')) return 'no-store'
  return `public, max-age=${maxAge}, s-maxage=${maxAge}`
}
