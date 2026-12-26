// The traffic layer on the riders' maps, shared by the web, the Android app and the server that fetches it.

/** Where the buses run. The layer is neither asked for nor served outside it. */
export const TRAFFIC_AREA = { south: 10.2, west: 106.2, north: 11.6, east: 107.7 }
/**
 * Zoom levels of the tiles, each drawn 512 px wide. The web map counts one more for the same view, MapLibre the same.
 * Closer in than the last one, that one is drawn larger; further out than the first, the traffic is hidden.
 */
export const TRAFFIC_MIN_ZOOM = 11
export const TRAFFIC_MAX_ZOOM = 14
export const TRAFFIC_REFRESH_MS = 3 * 60_000

/** The number in the address changes with every refresh, at the same moment for everyone. */
export const trafficTiles = (now: number) => `/api/traffic/{z}/{x}/{y}?v=${Math.floor(now / TRAFFIC_REFRESH_MS)}`

export const TRAFFIC_LEVELS = [
  { level: 'free', label: 'Thông thoáng' },
  { level: 'busy', label: 'Đông xe' },
  { level: 'jam', label: 'Ùn tắc' },
] as const

const MAIN_ROADS = ['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link']
const LARGER_ROADS = [...MAIN_ROADS, 'secondary', 'secondary_link']

/** The further out, the fewer roads: only main ones over the whole city, every one TomTom knows (null) in a neighbourhood. */
export const trafficRoads = (z: number) => (z >= 14 ? null : z === 13 ? LARGER_ROADS : MAIN_ROADS)

/** Names in the tiles. A speed is a share of the speed on the empty road. */
export const TRAFFIC_LAYER = 'Traffic flow'
export const TRAFFIC_TAGS = ['road_category', 'relative_speed', 'road_closure', 'part_of_two_way_road'] as const
export const BUSY_BELOW = 0.75
export const JAM_BELOW = 0.35

const column = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z)
const row = (lat: number, z: number) => {
  const rad = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * 2 ** z)
}

/** Whether the tile exists on our map: a whole number, a zoom level in use and inside the area. */
export function isTrafficTile(z: number, x: number, y: number) {
  if (![z, x, y].every(Number.isInteger) || z < TRAFFIC_MIN_ZOOM || z > TRAFFIC_MAX_ZOOM) return false
  const { south, west, north, east } = TRAFFIC_AREA
  return x >= column(west, z) && x <= column(east, z) && y >= row(north, z) && y <= row(south, z)
}
