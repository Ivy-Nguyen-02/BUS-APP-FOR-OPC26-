/**
 * Import routes, stops, road geometry and timetables from the city's own bus information system
 * (Trung tâm Quản lý Giao thông công cộng TP.HCM, the data behind buyttphcm.com.vn) into data/bus/.
 *
 *   pnpm bus:city --cache .city-cache     every route
 *   pnpm bus:city --cache .city-cache 08 19 150   only these routes
 *
 * With --cache each answer is stored, so a second run does not ask the server again
 * (do not commit the cache folder; delete it to fetch fresh data).
 *
 * Stop ids already used in data/bus/stops.csv are kept: a city stop is matched to an existing row
 * by its city id, else by position and name. Routes the city no longer lists are left as they are.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { BUS_DATA_DIR, WEEKDAYS, parseCsv, toCsvField, type RouteFile, type StopRow, type Timetable } from '@/lib/db/bus-data'
import { slugify } from './import-osm'

const API = process.env.CITY_BUS_API ?? 'https://apicms.ebms.vn/businfo'
const USER_AGENT = 'smartbus-bus-data-import/1.0'
const CONCURRENCY = 4
const PALETTE = ['#16a34a', '#2563eb', '#ea580c', '#7c3aed', '#db2777', '#0891b2', '#ca8a04', '#dc2626', '#0d9488', '#4f46e5', '#65a30d', '#c026d3']
/** Not buses: the metro line and the waterbus. */
const NOT_BUS = /^(MRT|SWB)/
/** Extra-service copies of a route ("08_TC" = tăng cường): same stops, so not a route of their own. */
const VARIANT_COPY = /_/

type CityRoute = { RouteId: number; RouteNo: string; RouteName: string }
type CityRouteDetail = CityRoute & { Color?: string; Orgs?: string; Headway?: string; OperationTime?: string; Tickets?: string }
type CityVar = { RouteId: number; RouteVarId: number; RouteVarShortName?: string; EndStop?: string; Outbound: boolean }
type CityStop = { StopId: number; Code?: string; Name: string; AddressNo?: string | null; Street?: string | null; Lat: number; Lng: number }
type CityPath = { lat: number[]; lng: number[] }
type CityTimetable = { RouteVarId: number; TimeTableId: number; IsCurrent: boolean; StartDate?: string; EndDate?: string; Headway?: string; ApplyDates?: string }
type CityTrip = { StartTime: string }
type Pt = [number, number]

let cacheDir: string | undefined

async function get<T>(resource: string): Promise<T> {
  const file = cacheDir && path.join(cacheDir, resource.replaceAll('/', '_') + '.json')
  if (file && existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as T
  let lastError: unknown
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${API}/${resource}`, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const text = await res.text()
      const json = JSON.parse(text) as T
      if (file) writeFileSync(file, text)
      return json
    } catch (error) {
      lastError = error
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)))
    }
  }
  throw new Error(`Không tải được ${resource}: ${(lastError as Error).message}`)
}

async function inParallel<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await work(items[i])
      }
    }),
  )
  return out
}

const round = (n: number) => Math.round(n * 1e5) / 1e5
const clean = (s?: string | null) => (s ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;?/g, ' ').replace(/¿/g, '').replace(/\s+/g, ' ').trim()

function metersBetween(a: Pt, b: Pt) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(toRad(b[0] - a[0]) / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(toRad(b[1] - a[1]) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

const hhmm = (s: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(s.trim())
  return m && Number(m[1]) < 24 ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

/** "25/11/2026" → "2026-11-25" */
const isoDate = (s?: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec((s ?? '').trim())
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null
}

/** "04:30 - 22:00" → ["04:30", "22:00"] */
function parseHours(value?: string): [string, string] | null {
  const [a, b] = (value ?? '').split(/\s+-\s+/).map((s) => hhmm(s))
  return a && b ? [a, b] : null
}

/** "4 - 15" → [4, 15]; the city writes "0 - 15" when buses may leave back to back. */
function parseHeadway(value?: string): [number, number] | null {
  const m = /(\d+)\s*-\s*(\d+)/.exec(value ?? '') ?? /(\d+)()/.exec(value ?? '')
  if (!m) return null
  const lo = Math.max(1, Number(m[1]))
  const hi = Math.max(lo, Number(m[2] || m[1]))
  return hi > 0 && hi < 600 ? [lo, hi] : null
}

/** The ordinary single-ride fare: "Vé lượt trợ giá: 7,000 VNĐ". */
function parseFare(tickets?: string) {
  const m = /Vé lượt[^:<]*:\s*([\d.,]+)/i.exec(clean(tickets))
  const value = m ? Number(m[1].replace(/[.,]/g, '')) : NaN
  return Number.isFinite(value) && value > 0 && value < 1_000_000 ? value : undefined
}

function parseDays(value?: string): Timetable['days'] {
  const found: string[] = (value ?? '').toUpperCase().match(/T[2-7]|CN/g) ?? []
  return WEEKDAYS.filter((d) => found.includes(d))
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

function writeRouteFile(route: RouteFile) {
  // Lists of times, weekdays and the two headway numbers stay on one line to keep the files readable.
  const json = JSON.stringify(route, null, 2)
    .replace(/\[\n\s+(\d+),\n\s+(\d+)\n\s+\]/g, '[$1, $2]')
    .replace(/\[\s*((?:"(?:\d\d:\d\d|T[2-7]|CN)",?\s*)+)\]/g, (_, items: string) => `[${items.split(/,\s*/).map((s) => s.trim()).join(', ')}]`)
  writeFileSync(path.join(BUS_DATA_DIR, 'routes', `${route.number}.json`), json + '\n')
}

/** City ids for live arrivals (lib/server/city-arrivals.ts): our stop id to the city's, and its "route/variant" to our line. */
function writeCityIds(rows: StopRow[], variants: Record<string, string>, stillUsed: (route: string) => boolean) {
  const file = path.join(BUS_DATA_DIR, 'city-ids.json')
  const old: Record<string, string> = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).variants : {}
  const rewritten = new Set(Object.values(variants).map((key) => key.slice(0, key.lastIndexOf('.'))))
  const kept = Object.entries(old).filter(([, key]) => {
    const route = key.slice(0, key.lastIndexOf('.'))
    return !rewritten.has(route) && stillUsed(route)
  })
  const stops = Object.fromEntries(rows.filter((s) => s.cityId).map((s) => [s.id, s.cityId]))
  const sorted = Object.fromEntries([...kept, ...Object.entries(variants)].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })))
  writeFileSync(file, JSON.stringify({ variants: sorted, stops }, null, 1) + '\n')
}

function writeShape(key: string, points: Pt[]) {
  writeFileSync(path.join(BUS_DATA_DIR, 'shapes', `${key}.json`), '[\n' + points.map((p) => `  [${p[0]}, ${p[1]}]`).join(',\n') + '\n]\n')
}

// ------------------------------------------------------------------ main

type Side = { route: CityRoute; variant: CityVar }
type Loaded = { stops: CityStop[]; path: Pt[]; timetables: Timetable[]; headway: [number, number] | null }

async function loadSide({ route, variant }: Side, timetables: CityTimetable[]): Promise<Loaded> {
  const [stops, rawPath] = await Promise.all([
    get<CityStop[]>(`getstopsbyvar/${route.RouteId}/${variant.RouteVarId}`),
    get<CityPath>(`getpathsbyvar/${route.RouteId}/${variant.RouteVarId}`),
  ])
  const line: Pt[] = []
  for (let i = 0; i < Math.min(rawPath.lat?.length ?? 0, rawPath.lng?.length ?? 0); i++) {
    const p: Pt = [round(rawPath.lat[i]), round(rawPath.lng[i])]
    if (!line.length || metersBetween(line[line.length - 1], p) >= 3) line.push(p)
  }

  // "IsCurrent" only marks the timetable that applies today (weekday or weekend), so every
  // timetable in force is kept; a newer one replaces an older one on the days they share.
  const today = new Date().toISOString().slice(0, 10)
  const inForce = timetables
    .filter((t) => t.RouteVarId === variant.RouteVarId)
    .filter((t) => (isoDate(t.StartDate) ?? '') <= today && (isoDate(t.EndDate) ?? '9999') >= today)
    .sort((a, b) => (isoDate(b.StartDate) ?? '').localeCompare(isoDate(a.StartDate) ?? '') || b.TimeTableId - a.TimeTableId)
  const taken = new Set<string>()
  const tables: Timetable[] = []
  for (const t of inForce) {
    const days = parseDays(t.ApplyDates).filter((d) => !taken.has(d))
    if (!days.length) continue
    const trips = await get<CityTrip[]>(`gettripsbytimetable/${route.RouteId}/${t.TimeTableId}`)
    const departures = [...new Set(trips.map((trip) => hhmm(trip.StartTime)).filter((x): x is string => x !== null))].sort()
    if (!departures.length) continue
    days.forEach((d) => taken.add(d))
    tables.push({ days, departures })
  }
  tables.sort((a, b) => WEEKDAYS.indexOf(a.days[0]) - WEEKDAYS.indexOf(b.days[0]))
  const weekday = inForce.find((t) => parseDays(t.ApplyDates).includes('T2')) ?? inForce[0]
  return { stops, path: line, timetables: tables, headway: parseHeadway(weekday?.Headway) }
}

async function main() {
  const args = process.argv.slice(2)
  const cacheAt = args.indexOf('--cache')
  if (cacheAt !== -1) {
    cacheDir = path.resolve(args[cacheAt + 1] ?? '.city-cache')
    mkdirSync(cacheDir, { recursive: true })
    args.splice(cacheAt, 2)
  }
  const only = new Set(args)
  mkdirSync(path.join(BUS_DATA_DIR, 'routes'), { recursive: true })
  mkdirSync(path.join(BUS_DATA_DIR, 'shapes'), { recursive: true })

  console.info(`Lấy danh sách tuyến từ ${API}…`)
  const all = await get<CityRoute[]>('getallroute')
  const listed = all.filter((r) => !NOT_BUS.test(r.RouteNo) && !VARIANT_COPY.test(r.RouteNo))
  const skippedKinds = all.filter((r) => !listed.includes(r)).map((r) => r.RouteNo)

  // "156D" (đi) and "156V" (về) are the two directions of route 156.
  const numbers = new Set(listed.map((r) => r.RouteNo))
  const keyOf = (no: string) => {
    const m = /^(\d+)([DV])$/.exec(no)
    return m && numbers.has(`${m[1]}D`) && numbers.has(`${m[1]}V`) ? m[1] : no
  }
  const groups = new Map<string, CityRoute[]>()
  for (const r of listed) {
    const key = keyOf(r.RouteNo)
    if (only.size && !only.has(key)) continue
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  console.info(`  ${all.length} tuyến trong hệ thống, nhập ${groups.size} tuyến xe buýt`)

  const stopRows = readStopsCsv()
  const byCity = new Map(stopRows.filter((s) => s.cityId).map((s) => [s.cityId!, s]))
  const usedIds = new Set(stopRows.map((s) => s.id))
  const claimed = new Set(byCity.values())
  const touched = new Set<StopRow>()

  function stopIdFor(stop: CityStop) {
    const cityId = String(stop.StopId)
    const at: Pt = [round(stop.Lat), round(stop.Lng)]
    const name = clean(stop.Name) || `Trạm ${cityId}`
    const number = clean(stop.AddressNo)
    const road = clean(stop.Street)
    const street = [/^\d/.test(number) ? number : '', road].filter(Boolean).join(' ') || null

    let row = byCity.get(cityId)
    if (!row) {
      // First import over existing data: adopt the row for the same physical stop, so its id survives.
      const slug = slugify(name)
      let best: StopRow | undefined
      let bestScore = Infinity
      for (const candidate of stopRows) {
        if (claimed.has(candidate)) continue
        const meters = metersBetween(at, [candidate.lat, candidate.lng])
        const sameName = slugify(candidate.name) === slug
        if (meters > (sameName ? 80 : 20)) continue
        const score = meters + (sameName ? 0 : 1000)
        if (score < bestScore) (best = candidate), (bestScore = score)
      }
      row = best
    }
    if (!row) {
      const base = slug(name, cityId)
      let id = base
      for (let n = 2; usedIds.has(id); n++) id = `${base}-${n}`
      usedIds.add(id)
      row = { id, code: null, name, street, lat: at[0], lng: at[1], osmNode: null, cityId }
      stopRows.push(row)
    }
    Object.assign(row, { code: clean(stop.Code) || row.code, name, street: street ?? row.street, lat: at[0], lng: at[1], cityId })
    byCity.set(cityId, row)
    claimed.add(row)
    touched.add(row)
    return row.id
  }
  const slug = (name: string, cityId: string) => slugify(name) || `tram-${cityId}`

  const written: string[] = []
  const cityVariants: Record<string, string> = {}
  const empty: string[] = []
  const keys = [...groups.keys()].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }))
  let done = 0

  const loaded = await inParallel(keys, async (key) => {
    const members = groups.get(key)!.sort((a, b) => a.RouteNo.localeCompare(b.RouteNo))
    const perRoute = await Promise.all(
      members.map(async (route) => ({
        route,
        detail: await get<CityRouteDetail>(`getroutebyid/${route.RouteId}`),
        variants: await get<CityVar[]>(`getvarsbyroute/${route.RouteId}`),
        timetables: await get<CityTimetable[]>(`gettimetablebyroute/${route.RouteId}`),
      })),
    )
    // One route: its outbound and inbound variants. A D/V pair: the main variant of each.
    const sides: (Side & { timetables: CityTimetable[] })[] = []
    if (perRoute.length === 1) {
      const { route, variants, timetables } = perRoute[0]
      const outbound = variants.find((v) => v.Outbound)
      const inbound = variants.find((v) => !v.Outbound)
      for (const variant of [outbound, inbound]) if (variant) sides.push({ route, variant, timetables })
    } else {
      for (const { route, variants, timetables } of perRoute) if (variants[0]) sides.push({ route, variant: variants[0], timetables })
    }
    const data = await Promise.all(sides.slice(0, 2).map((side) => loadSide(side, side.timetables)))
    if (++done % 20 === 0) console.info(`  đã tải ${done}/${keys.length} tuyến`)
    return { key, perRoute, sides: sides.slice(0, 2), data }
  })

  // Files are written one route at a time, in route order, so stop ids come out the same on every run.
  for (const { key, perRoute, sides, data } of loaded) {
    const detail = perRoute[0].detail
    const directions: RouteFile['directions'] = []
    const shapes: Pt[][] = []
    sides.forEach((side, i) => {
      const ids = data[i].stops.map(stopIdFor).filter((id, k, list) => k === 0 || list[k - 1] !== id)
      if (ids.length < 2) return
      const headsign = clean(side.variant.RouteVarShortName) || clean(side.variant.EndStop) || clean(data[i].stops.at(-1)?.Name)
      cityVariants[`${side.route.RouteId}/${side.variant.RouteVarId}`] = `${key}.${directions.length}`
      directions.push({ headsign, stops: ids, ...(data[i].timetables.length ? { timetables: data[i].timetables } : {}) })
      shapes.push(data[i].path)
    })
    if (directions.length === 0) {
      empty.push(key)
      continue
    }

    const hours = parseHours(detail.OperationTime)
    const headway = data[0]?.headway ?? parseHeadway(detail.Headway)
    const fare = parseFare(detail.Tickets)
    const operator = clean(detail.Orgs).split(/,\s*ĐT/)[0].trim()
    const name = perRoute.length === 1 ? clean(detail.RouteName) : clean(detail.RouteName).replace(/\s*\((lượt )?(đi|về)\)\s*$/i, '')
    const color = /^#[0-9a-fA-F]{6}$/.test(detail.Color ?? '') ? detail.Color! : PALETTE[written.length % PALETTE.length]
    const route: RouteFile = {
      number: key,
      name,
      ...(operator ? { operator } : {}),
      color,
      ...(hours ? { firstDeparture: hours[0], lastDeparture: hours[1] } : {}),
      ...(headway ? { headwayMinutes: headway } : {}),
      ...(fare !== undefined ? { fareVnd: fare } : {}),
      source: `Hệ thống thông tin xe buýt TP.HCM (${new URL(API).host}), route id ${perRoute.map((p) => p.route.RouteId).join(', ')}`,
      directions,
    }
    writeRouteFile(route)
    for (const d of [0, 1]) {
      const file = path.join(BUS_DATA_DIR, 'shapes', `${key}-${d}.json`)
      if (shapes[d] && shapes[d].length >= 2) writeShape(`${key}-${d}`, shapes[d])
      else if (existsSync(file)) rmSync(file)
    }
    written.push(key)
  }

  // Keep the stops of routes this run did not rewrite; drop rows no route uses any more.
  const stillUsed = new Set<string>()
  const kept: string[] = []
  for (const file of readdirSync(path.join(BUS_DATA_DIR, 'routes')).filter((f) => f.endsWith('.json') && !f.startsWith('_'))) {
    const route = JSON.parse(readFileSync(path.join(BUS_DATA_DIR, 'routes', file), 'utf8')) as RouteFile
    for (const d of route.directions) for (const id of d.stops) stillUsed.add(id)
    if (!written.includes(route.number) && !only.size) kept.push(route.number)
  }
  const before = stopRows.length
  const finalRows = stopRows.filter((s) => stillUsed.has(s.id))
  writeStopsCsv(finalRows)
  writeCityIds(finalRows, cityVariants, (route) => existsSync(path.join(BUS_DATA_DIR, 'routes', `${route}.json`)))

  const adopted = [...touched].filter((s) => s.osmNode).length
  console.info('Đã ghi vào data/bus/:')
  console.info(`  ${written.length} tuyến, ${finalRows.length} trạm (${touched.size} trạm của thành phố, giữ id cũ cho ${adopted} trạm; bỏ ${before - finalRows.length} trạm không còn tuyến nào dùng)`)
  if (skippedKinds.length) console.info(`  bỏ qua (không phải tuyến buýt riêng): ${skippedKinds.join(', ')}`)
  if (empty.length) console.info(`  không có danh sách trạm: ${empty.join(', ')}`)
  if (kept.length) console.info(`  giữ nguyên ${kept.length} tuyến không còn trong danh sách của thành phố: ${kept.join(', ')}`)
  console.info('Kiểm tra lại bằng: pnpm bus:check')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
