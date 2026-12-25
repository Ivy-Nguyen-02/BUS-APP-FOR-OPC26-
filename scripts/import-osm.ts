/**
 * Import bus routes from OpenStreetMap into data/bus/.
 *
 *   pnpm bus:osm --network                         the whole "Xe buýt Thành phố Hồ Chí Minh" network
 *   pnpm bus:osm --around 10.7929,106.6535,600     every route with a stop within 600 m of a point
 *   pnpm bus:osm 17376396 17376397                 specific route relations (one per direction)
 *   pnpm bus:osm --from-dir <folder>               Overpass JSON files saved earlier
 *
 * Downloads go in batches of 15 relations; with --cache <folder> each batch is saved and reused,
 * so an interrupted import can be resumed.
 *
 * Both directions of a route (same `ref`, or `156D` + `156V`) become one data/bus/routes/<ref>.json.
 * Road geometry is simplified (points closer than ~4 m to the line are dropped).
 * Stops already in stops.csv are matched by their OSM node id, so ids stay stable when re-importing.
 * Fields OSM does not have (fare, color) are kept from the existing route file.
 *
 * Map data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { BUS_DATA_DIR, parseCsv, toCsvField, type RouteFile, type StopRow } from '@/lib/db/bus-data'

const OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter'
const USER_AGENT = 'smartbus-bus-data-import/1.0'

type OsmNode = { type: 'node'; id: number; lat: number; lon: number; tags?: Record<string, string> }
type OsmMember = { type: 'node' | 'way' | 'relation'; ref: number; role: string; geometry?: { lat: number; lon: number }[] }
type OsmRelation = { type: 'relation'; id: number; tags: Record<string, string>; members: OsmMember[] }
type OsmWay = { type: 'way'; id: number; geometry?: { lat: number; lon: number }[] }
type OverpassResult = { elements: (OsmNode | OsmWay | OsmRelation)[] }

export const HCMC_NETWORK = 'Xe buýt Thành phố Hồ Chí Minh'
const HCMC_BBOX = '10.35,106.35,11.2,107.05'

async function overpass(query: string, attempts = 4): Promise<OverpassResult> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': USER_AGENT },
        body: new URLSearchParams({ data: query }),
        signal: AbortSignal.timeout(300_000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return (await res.json()) as OverpassResult
    } catch (error) {
      if (i >= attempts) throw error
      console.warn(`  Overpass lỗi (${(error as Error).message}), thử lại ${i}/${attempts - 1}…`)
      await new Promise((r) => setTimeout(r, 5000 * i))
    }
  }
}

/** Ways are output once per batch even when several routes share them, which keeps downloads small. */
const batchQuery = (ids: number[]) =>
  `[out:json][timeout:300];rel(id:${ids.join(',')})->.r;.r out body;way(r.r)->.w;.w out geom qt;node(r.r)->.n;.n out qt;`

async function fetchRelations(ids: number[], cacheDir?: string) {
  const results: OverpassResult[] = []
  if (cacheDir) mkdirSync(cacheDir, { recursive: true })
  const batches = Array.from({ length: Math.ceil(ids.length / 15) }, (_, i) => ids.slice(i * 15, i * 15 + 15))
  for (const [n, batch] of batches.entries()) {
    const file = cacheDir && path.join(cacheDir, `batch-${batch[0]}-${batch.length}.json`)
    if (file && existsSync(file)) {
      results.push(JSON.parse(readFileSync(file, 'utf8')) as OverpassResult)
      continue
    }
    console.info(`  tải lô ${n + 1}/${batches.length} (${batch.length} relation)…`)
    const result = await overpass(batchQuery(batch))
    if (file) writeFileSync(file, JSON.stringify(result))
    results.push(result)
  }
  return results
}

// ------------------------------------------------------------------ conversion helpers

const STOP_ROLES = /^(stop|platform)(_entry_only|_exit_only)?$/
const PALETTE = ['#16a34a', '#2563eb', '#ea580c', '#7c3aed', '#db2777', '#0891b2', '#ca8a04', '#dc2626', '#0d9488', '#4f46e5', '#65a30d', '#c026d3']

/** "Đại học Bách Khoa" → "dai-hoc-bach-khoa" */
export function slugify(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '')
}

/** "Mo-Su 04:30-22:00" → ["04:30", "22:00"] */
function parseHours(value?: string): [string, string] | null {
  const m = value && /(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/.exec(value)
  if (!m) return null
  const pad = (h: string) => h.padStart(2, '0')
  const last = Number(m[3]) >= 24 ? '23:59' : `${pad(m[3])}:${m[4]}`
  return [`${pad(m[1])}:${m[2]}`, last]
}

/** "00:04-00:15", "00:10", "10", "10-15" → minutes [min, max] */
function parseInterval(value?: string): [number, number] | null {
  if (!value) return null
  const toMin = (s: string) => {
    const parts = s.trim().split(':').map(Number)
    return parts.length === 1 ? parts[0] : parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0] * 60 + parts[1] + parts[2] / 60
  }
  const [a, b = a] = value.split(/\s*-\s*/)
  const lo = Math.round(toMin(a))
  const hi = Math.round(toMin(b))
  return lo > 0 && hi >= lo ? [lo, hi] : null
}

function parseFare(charge?: string) {
  const m = charge && /([\d.,]+)\s*(VND|đ|₫)?/i.exec(charge)
  if (!m) return undefined
  const value = Number(m[1].replace(/[.,]/g, ''))
  return Number.isFinite(value) && value > 0 && value < 1_000_000 ? value : undefined
}

type Pt = [number, number]
const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7
const round = (p: Pt): Pt => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]

/** Join the route's ways end to end, flipping each one as needed, into a single line. */
function metersBetween(a: Pt, b: Pt) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(toRad(b[0] - a[0]) / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(toRad(b[1] - a[1]) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

const lengthOf = (line: Pt[]) => line.reduce((sum, p, i) => (i ? sum + metersBetween(line[i - 1], p) : 0), 0)

/** Pieces further apart than this are separate clusters; a cluster shorter than STRAY_MAX_METERS is dropped. */
const STRAY_JUMP_METERS = 2_000
const STRAY_MAX_METERS = 5_000

/**
 * Join the route's ways, in relation order, into one line. Ways that touch are chained; where
 * they do not, a new piece starts. Short pieces far away from the rest (spurs into a depot,
 * ways added out of order) are dropped instead of being joined with a long straight line.
 */
function stitchWays(members: OsmMember[], wayGeometry: Map<number, Pt[]>): Pt[] {
  const ways = members
    .filter((m) => m.type === 'way' && !STOP_ROLES.test(m.role))
    .map((m) => (m.geometry?.length ? m.geometry.map((g) => [g.lat, g.lon] as Pt) : wayGeometry.get(m.ref)))
    .filter((w): w is Pt[] => Boolean(w && w.length))
  if (ways.length === 0) return []

  const pieces: Pt[][] = []
  let line = [...ways[0]]
  if (ways[1] && !(same(line.at(-1)!, ways[1][0]) || same(line.at(-1)!, ways[1].at(-1)!))) {
    if (same(line[0], ways[1][0]) || same(line[0], ways[1].at(-1)!)) line.reverse()
  }
  for (const way of ways.slice(1)) {
    const end = line.at(-1)!
    if (same(end, way[0])) line.push(...way.slice(1))
    else if (same(end, way.at(-1)!)) line.push(...[...way].reverse().slice(1))
    else {
      // Not connected: start a new piece from whichever end of the way is closer.
      pieces.push(line)
      line = metersBetween(end, way[0]) <= metersBetween(end, way.at(-1)!) ? [...way] : [...way].reverse()
    }
  }
  pieces.push(line)

  // Pieces close to each other form one cluster; a short cluster far from the rest is stray.
  const clusters: Pt[][][] = []
  for (const piece of pieces) {
    const last = clusters.at(-1)
    if (last && metersBetween(last.at(-1)!.at(-1)!, piece[0]) <= STRAY_JUMP_METERS) last.push(piece)
    else clusters.push([piece])
  }
  const clusterLength = (c: Pt[][]) => c.reduce((sum, piece) => sum + lengthOf(piece), 0)
  const longest = Math.max(...clusters.map(clusterLength))
  const kept = clusters.filter((c) => clusters.length === 1 || clusterLength(c) >= Math.min(STRAY_MAX_METERS, longest)).flat(2)

  const out: Pt[] = []
  for (const p of kept.map(round)) if (!out.length || !same(out.at(-1)!, p)) out.push(p)
  return out
}

/**
 * Ways in a relation are sometimes listed against the direction of travel. Reverse the line when
 * walking the stops in order mostly moves backwards along it.
 */
function orientAlong(line: Pt[], stopsInOrder: { lat: number; lng: number }[]): Pt[] {
  if (line.length < 2 || stopsInOrder.length < 2) return line
  const nearest = stopsInOrder.map((stop) => {
    let best = 0
    let bestDistance = Infinity
    line.forEach((p, i) => {
      const d = (p[0] - stop.lat) ** 2 + (p[1] - stop.lng) ** 2
      if (d < bestDistance) (best = i), (bestDistance = d)
    })
    return best
  })
  let forward = 0
  let backward = 0
  for (let i = 1; i < nearest.length; i++) {
    if (nearest[i] > nearest[i - 1]) forward++
    else if (nearest[i] < nearest[i - 1]) backward++
  }
  return backward > forward ? [...line].reverse() : line
}

/** Douglas–Peucker: drop points within `toleranceMeters` of the simplified line, keeping pieces under 500 m. */
function simplify(points: Pt[], toleranceMeters: number): Pt[] {
  if (points.length < 3) return points
  const kx = 111_320 * Math.cos((points[0][0] * Math.PI) / 180)
  const ky = 110_540
  const xy = points.map((p) => [p[1] * kx, p[0] * ky])
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const [ax, ay] = xy[a]
    const [bx, by] = xy[b]
    const len = Math.hypot(bx - ax, by - ay) || 1
    let worst = -1
    let worstDistance = 0
    for (let i = a + 1; i < b; i++) {
      // A closed loop (both ends the same point) measures distance to that point instead of to a line.
      const d = Math.hypot(bx - ax, by - ay) < 1
        ? Math.hypot(xy[i][0] - ax, xy[i][1] - ay)
        : Math.abs((bx - ax) * (ay - xy[i][1]) - (ax - xy[i][0]) * (by - ay)) / len
      if (d > worstDistance) (worst = i), (worstDistance = d)
    }
    // Also split long pieces, so a gap warning in bus:check means data really is missing.
    if (worst !== -1 && (worstDistance > toleranceMeters || len > 500)) {
      if (worstDistance <= toleranceMeters) worst = Math.floor((a + b) / 2)
      keep[worst] = 1
      stack.push([a, worst], [worst, b])
    }
  }
  return points.filter((_, i) => keep[i])
}

// ------------------------------------------------------------------ data/bus files

function readStopsCsv(): StopRow[] {
  const file = path.join(BUS_DATA_DIR, 'stops.csv')
  if (!existsSync(file)) return []
  const [header, ...rows] = parseCsv(readFileSync(file, 'utf8'))
  const get = (r: string[], name: string) => (header.indexOf(name) === -1 ? '' : (r[header.indexOf(name)] ?? '').trim())
  return rows.map((r) => ({
    id: get(r, 'id'),
    code: get(r, 'code') || null,
    name: get(r, 'name'),
    street: get(r, 'street') || null,
    lat: Number(get(r, 'lat')),
    lng: Number(get(r, 'lng')),
    osmNode: get(r, 'osm_node') || null,
    cityId: get(r, 'city_id') || null,
  }))
}

function writeStopsCsv(rows: StopRow[]) {
  const lines = ['id,code,name,street,lat,lng,osm_node,city_id']
  for (const s of rows) lines.push([s.id, s.code, s.name, s.street, s.lat, s.lng, s.osmNode, s.cityId].map(toCsvField).join(','))
  writeFileSync(path.join(BUS_DATA_DIR, 'stops.csv'), lines.join('\n') + '\n')
}

function readRouteFile(number: string): Partial<RouteFile> {
  const file = path.join(BUS_DATA_DIR, 'routes', `${number}.json`)
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Partial<RouteFile>) : {}
}

function writeRouteFile(route: RouteFile) {
  // Short arrays on one line keep the files readable.
  const json = JSON.stringify(route, null, 2).replace(/\[\n\s+(\d+),\n\s+(\d+)\n\s+\]/g, '[$1, $2]')
  writeFileSync(path.join(BUS_DATA_DIR, 'routes', `${route.number}.json`), json + '\n')
}

function writeShape(key: string, points: Pt[]) {
  writeFileSync(path.join(BUS_DATA_DIR, 'shapes', `${key}.json`), '[\n' + points.map((p) => `  [${p[0]}, ${p[1]}]`).join(',\n') + '\n]\n')
}

// ------------------------------------------------------------------ main

export function importOverpassResults(results: OverpassResult[], network?: string) {
  mkdirSync(path.join(BUS_DATA_DIR, 'routes'), { recursive: true })
  mkdirSync(path.join(BUS_DATA_DIR, 'shapes'), { recursive: true })

  const nodes = new Map<number, OsmNode>()
  const ways = new Map<number, Pt[]>()
  const relations = new Map<number, OsmRelation>()
  for (const r of results) {
    for (const e of r.elements) {
      if (e.type === 'node') nodes.set(e.id, e)
      else if (e.type === 'way' && e.geometry?.length) ways.set(e.id, e.geometry.map((g) => [g.lat, g.lon] as Pt))
      else if (e.type === 'relation' && e.tags?.type === 'route' && e.tags.ref && (!network || e.tags.network === network)) relations.set(e.id, e)
    }
  }

  const stopRows = readStopsCsv()
  const byOsm = new Map(stopRows.filter((s) => s.osmNode).map((s) => [s.osmNode!, s]))
  const stopById = new Map(stopRows.map((s) => [s.id, s]))
  const usedIds = new Set(stopRows.map((s) => s.id))

  function stopIdFor(node: OsmNode) {
    const existing = byOsm.get(String(node.id))
    const name = node.tags?.name?.trim() || `Trạm ${node.id}`
    const street = node.tags?.['addr:street']?.trim() || null
    if (existing) {
      // Refresh name and position from OSM but keep the id.
      Object.assign(existing, { name, street: existing.street ?? street, lat: round([node.lat, node.lon])[0], lng: round([node.lat, node.lon])[1] })
      return existing.id
    }
    const base = slugify(name) || `tram-${node.id}`
    let id = base
    for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`
    usedIds.add(id)
    const [lat, lng] = round([node.lat, node.lon])
    const row: StopRow = { id, code: node.tags?.ref ?? node.tags?.local_ref ?? null, name, street, lat, lng, osmNode: String(node.id), cityId: null }
    stopRows.push(row)
    stopById.set(row.id, row)
    byOsm.set(row.osmNode!, row)
    return id
  }

  // "156D" (đi) and "156V" (về) are one route; other refs group as they are.
  const refs = new Set([...relations.values()].map((r) => r.tags.ref))
  const routeKey = (ref: string) => {
    const m = /^(\d+)([DV])$/.exec(ref)
    return m && refs.has(`${m[1]}D`) && refs.has(`${m[1]}V`) ? m[1] : ref
  }
  const byRef = new Map<string, OsmRelation[]>()
  for (const rel of [...relations.values()].sort((a, b) => (a.tags.ref.endsWith('V') ? 1 : 0) - (b.tags.ref.endsWith('V') ? 1 : 0) || a.id - b.id)) {
    const key = routeKey(rel.tags.ref)
    byRef.set(key, [...(byRef.get(key) ?? []), rel])
  }

  /** Direction 0 is the first relation; direction 1 the one running back (its `from` is direction 0's `to`). */
  function pickDirections(rels: OsmRelation[]) {
    const [first, ...rest] = rels
    const back = rest.find((r) => r.tags.from && r.tags.from === first.tags.to) ?? rest[0]
    return back ? [first, back] : [first]
  }

  const summary: string[] = []
  const skipped: string[] = []
  for (const [ref, rels] of byRef) {
    const number = ref.replace(/[^0-9A-Za-z-]/g, '')
    const previous = readRouteFile(number)
    const picked = pickDirections(rels)
    const main = picked[0]
    const directions: RouteFile['directions'] = []
    for (const rel of picked) {
      const stops = rel.members
        .filter((m) => m.type === 'node' && STOP_ROLES.test(m.role) && nodes.has(m.ref))
        .map((m) => stopIdFor(nodes.get(m.ref)!))
        .filter((id, i, all) => i === 0 || all[i - 1] !== id)
      if (stops.length < 2) continue
      const direction = directions.length
      directions.push({ headsign: rel.tags.to ?? rel.tags.name ?? `Chiều ${direction + 1}`, stops })
      const shape = simplify(orientAlong(stitchWays(rel.members, ways), stops.map((id) => stopById.get(id)!)), 4)
      if (shape.length >= 2) writeShape(`${number}-${direction}`, shape)
    }
    const hours = parseHours(main.tags.opening_hours)
    const interval = parseInterval(main.tags.interval)
    const route: RouteFile = {
      number,
      name: main.tags.name ?? [main.tags.from, main.tags.to].filter(Boolean).join(' – '),
      ...(main.tags.operator ? { operator: main.tags.operator } : previous.operator ? { operator: previous.operator } : {}),
      color: previous.color ?? PALETTE[[...byRef.keys()].indexOf(ref) % PALETTE.length],
      ...(hours ? { firstDeparture: hours[0], lastDeparture: hours[1] } : {}),
      ...(interval ? { headwayMinutes: interval } : {}),
      ...((parseFare(main.tags.charge) ?? previous.fareVnd) !== undefined ? { fareVnd: parseFare(main.tags.charge) ?? previous.fareVnd } : {}),
      source: `OpenStreetMap relation ${picked.map((r) => r.id).join(', ')} (© OpenStreetMap contributors, ODbL)`,
      directions,
    }
    if (directions.length === 0) {
      skipped.push(number)
      continue
    }
    writeRouteFile(route)
    summary.push(`${number.padEnd(5)} ${directions.map((d) => d.stops.length).join(' + ')} trạm · ${route.name}`)
  }

  writeStopsCsv(stopRows)
  if (skipped.length) summary.push(`(bỏ qua ${skipped.length} tuyến không có danh sách trạm trên OSM: ${skipped.join(', ')})`)
  return summary
}

function option(args: string[], name: string) {
  const i = args.indexOf(name)
  return i === -1 ? undefined : args[i + 1]
}

async function main() {
  const args = process.argv.slice(2)
  const cache = option(args, '--cache')
  // Bình Dương / Đồng Nai buses reuse HCMC route numbers, so only the HCMC network is kept by default.
  const network = args.includes('--any-network') ? undefined : HCMC_NETWORK
  let results: OverpassResult[]

  if (args.includes('--from-dir')) {
    const dir = path.resolve(option(args, '--from-dir') ?? '')
    results = []
    for (const f of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
      try {
        results.push(JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as OverpassResult)
      } catch {
        console.warn(`  bỏ qua ${f}: không phải JSON của Overpass (tải lỗi?)`)
      }
    }
  } else if (args.includes('--network')) {
    console.info(`Tìm mọi tuyến thuộc "${HCMC_NETWORK}"…`)
    const list = await overpass(`[out:json][timeout:180][bbox:${HCMC_BBOX}];rel[type=route][route=bus][network="${HCMC_NETWORK}"];out ids;`)
    const ids = list.elements.map((e) => e.id).sort((x, y) => x - y)
    console.info(`  thấy ${ids.length} relation`)
    results = await fetchRelations(ids, cache)
  } else if (args.includes('--around')) {
    const [lat, lng, radius = '600'] = (option(args, '--around') ?? '').split(',')
    if (!lat || !lng) throw new Error('Dùng: --around <lat>,<lng>[,<bán kính mét>]')
    console.info(`Tìm tuyến buýt trong ${radius} m quanh ${lat},${lng}…`)
    const list = await overpass(`[out:json][timeout:60];rel(around:${radius},${lat},${lng})[type=route][route=bus];out ids;`)
    const ids = list.elements.map((e) => e.id)
    console.info(`  thấy ${ids.length} relation`)
    results = await fetchRelations(ids, cache)
  } else if (args.length && args.every((a) => /^\d+$/.test(a))) {
    results = await fetchRelations(args.map(Number), cache)
  } else {
    console.error('Dùng: pnpm bus:osm --network | --around <lat>,<lng>[,<m>] | <relation id>… | --from-dir <thư mục>  [--cache <thư mục>] [--any-network]')
    process.exit(1)
  }
  const summary = importOverpassResults(results, network)
  console.info(`Đã ghi vào data/bus/:`)
  for (const line of summary) console.info(`  ${line}`)
  console.info('Kiểm tra lại bằng: pnpm bus:check')
}

if (process.argv[1]?.endsWith('import-osm.ts')) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
