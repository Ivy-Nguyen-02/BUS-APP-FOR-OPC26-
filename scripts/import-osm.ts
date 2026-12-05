/**
 * Import bus routes from OpenStreetMap into data/bus/.
 *
 *   pnpm bus:osm --around 10.7929,106.6535,600     every route with a stop within 600 m of a point
 *   pnpm bus:osm 17376396 17376397                 specific route relations (one per direction)
 *   pnpm bus:osm --from-dir <folder>               Overpass JSON files saved earlier (one relation each)
 *
 * Both directions of a route (same `ref`) become one data/bus/routes/<ref>.json.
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
type OverpassResult = { elements: (OsmNode | OsmRelation)[] }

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

const relationQuery = (id: number) => `[out:json][timeout:180];rel(id:${id})->.r;.r out geom;node(r.r)->.n;.n out;`

async function fetchRelations(ids: number[]) {
  const results: OverpassResult[] = []
  for (const id of ids) {
    console.info(`  tải relation ${id}…`)
    results.push(await overpass(relationQuery(id)))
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
function stitchWays(members: OsmMember[]): Pt[] {
  const ways = members
    .filter((m) => m.type === 'way' && !STOP_ROLES.test(m.role) && m.geometry?.length)
    .map((m) => m.geometry!.map((g) => [g.lat, g.lon] as Pt))
  if (ways.length === 0) return []
  let line = [...ways[0]]
  if (ways[1] && !(same(line.at(-1)!, ways[1][0]) || same(line.at(-1)!, ways[1].at(-1)!))) line.reverse()
  for (const way of ways.slice(1)) {
    const end = line.at(-1)!
    if (same(end, way[0])) line.push(...way.slice(1))
    else if (same(end, way.at(-1)!)) line.push(...[...way].reverse().slice(1))
    else {
      // Gap in the OSM data: continue from whichever end of the way is closer.
      const d = (p: Pt) => (p[0] - end[0]) ** 2 + (p[1] - end[1]) ** 2
      line.push(...(d(way[0]) <= d(way.at(-1)!) ? way : [...way].reverse()))
    }
  }
  const out: Pt[] = []
  for (const p of line.map(round)) if (!out.length || !same(out.at(-1)!, p)) out.push(p)
  return out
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
  }))
}

function writeStopsCsv(rows: StopRow[]) {
  const lines = ['id,code,name,street,lat,lng,osm_node']
  for (const s of rows) lines.push([s.id, s.code, s.name, s.street, s.lat, s.lng, s.osmNode].map(toCsvField).join(','))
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

export function importOverpassResults(results: OverpassResult[]) {
  mkdirSync(path.join(BUS_DATA_DIR, 'routes'), { recursive: true })
  mkdirSync(path.join(BUS_DATA_DIR, 'shapes'), { recursive: true })

  const nodes = new Map<number, OsmNode>()
  const relations = new Map<number, OsmRelation>()
  for (const r of results) {
    for (const e of r.elements) {
      if (e.type === 'node') nodes.set(e.id, e)
      else if (e.type === 'relation' && e.tags?.type === 'route' && e.tags.ref) relations.set(e.id, e)
    }
  }

  const stopRows = readStopsCsv()
  const byOsm = new Map(stopRows.filter((s) => s.osmNode).map((s) => [s.osmNode!, s]))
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
    const row: StopRow = { id, code: node.tags?.ref ?? node.tags?.local_ref ?? null, name, street, lat, lng, osmNode: String(node.id) }
    stopRows.push(row)
    byOsm.set(row.osmNode!, row)
    return id
  }

  const byRef = new Map<string, OsmRelation[]>()
  for (const rel of [...relations.values()].sort((a, b) => a.id - b.id)) {
    byRef.set(rel.tags.ref, [...(byRef.get(rel.tags.ref) ?? []), rel])
  }

  const summary: string[] = []
  for (const [ref, rels] of byRef) {
    const number = ref.replace(/[^0-9A-Za-z-]/g, '')
    const previous = readRouteFile(number)
    const main = rels[0]
    const directions: RouteFile['directions'] = []
    for (const rel of rels.slice(0, 2)) {
      const stops = rel.members
        .filter((m) => m.type === 'node' && STOP_ROLES.test(m.role) && nodes.has(m.ref))
        .map((m) => stopIdFor(nodes.get(m.ref)!))
        .filter((id, i, all) => i === 0 || all[i - 1] !== id)
      if (stops.length < 2) continue
      const direction = directions.length
      directions.push({ headsign: rel.tags.to ?? rel.tags.name ?? `Chiều ${direction + 1}`, stops })
      const shape = stitchWays(rel.members)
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
      source: `OpenStreetMap relation ${rels.map((r) => r.id).join(', ')} (© OpenStreetMap contributors, ODbL)`,
      directions,
    }
    writeRouteFile(route)
    summary.push(`${number.padEnd(5)} ${directions.map((d) => d.stops.length).join(' + ')} trạm · ${route.name}`)
  }

  writeStopsCsv(stopRows)
  return summary
}

async function main() {
  const args = process.argv.slice(2)
  let results: OverpassResult[]
  if (args[0] === '--from-dir') {
    const dir = path.resolve(args[1] ?? '')
    results = []
    for (const f of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
      try {
        results.push(JSON.parse(readFileSync(path.join(dir, f), 'utf8')) as OverpassResult)
      } catch {
        console.warn(`  bỏ qua ${f}: không phải JSON của Overpass (tải lỗi?)`)
      }
    }
  } else if (args[0] === '--around') {
    const [lat, lng, radius = '600'] = (args[1] ?? '').split(',')
    if (!lat || !lng) throw new Error('Dùng: --around <lat>,<lng>[,<bán kính mét>]')
    console.info(`Tìm tuyến buýt trong ${radius} m quanh ${lat},${lng}…`)
    const list = await overpass(`[out:json][timeout:60];rel(around:${radius},${lat},${lng})[type=route][route=bus];out ids;`)
    const ids = list.elements.map((e) => e.id)
    console.info(`  thấy ${ids.length} relation`)
    results = await fetchRelations(ids)
  } else if (args.length && args.every((a) => /^\d+$/.test(a))) {
    results = await fetchRelations(args.map(Number))
  } else {
    console.error('Dùng: pnpm bus:osm --around <lat>,<lng>[,<m>] | <relation id>… | --from-dir <thư mục>')
    process.exit(1)
  }
  const summary = importOverpassResults(results)
  console.info(`Đã ghi ${summary.length} tuyến vào data/bus/:`)
  for (const line of summary) console.info(`  ${line}`)
  console.info('Kiểm tra lại bằng: pnpm bus:check')
}

if (process.argv[1]?.endsWith('import-osm.ts')) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
