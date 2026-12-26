import { trafficTile, VECTOR_TILE } from '@/lib/server/traffic'
import { isTrafficTile } from '@/lib/traffic'

/** The traffic on the roads of one map tile, as a vector tile. Fetched here so that the TomTom key stays on the server. */
export async function GET(_request: Request, { params }: { params: Promise<{ z: string; x: string; y: string }> }) {
  const { z, x, y } = await params
  if (![z, x, y].every((n) => /^\d{1,6}$/.test(n)) || !isTrafficTile(Number(z), Number(x), Number(y))) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'public, max-age=86400' } })
  }
  const found = await trafficTile(Number(z), Number(x), Number(y))
  if (!found) return new Response(null, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  return new Response(found.tile, { headers: { 'Content-Type': VECTOR_TILE, 'Cache-Control': found.cacheControl } })
}
