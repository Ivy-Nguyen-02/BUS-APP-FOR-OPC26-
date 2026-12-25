/**
 * Bus reference data lives in data/bus/ as plain files that are easy to edit and review:
 *
 *   data/bus/stops.csv               one row per stop: id,code,name,street,lat,lng[,osm_node][,city_id]
 *   data/bus/routes/<number>.json    one file per route, with its stops in order for each direction
 *   data/bus/shapes/<number>-<d>.json  optional road geometry of direction d: [[lat, lng], ...]
 *
 * Files whose name starts with "_" are ignored (templates). See data/bus/README.md.
 * `loadBusData` reads and checks everything; `syncBusData` writes it to the database.
 */
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { eq, inArray, notInArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Db } from './index'
import { appMeta, routeDirections, routeStops, routes, stops, type LatLngTuple } from './schema'

export const BUS_DATA_DIR = path.join(process.cwd(), 'data', 'bus')

// Southern Vietnam: wide enough for routes that leave the city (Củ Chi, Tiền Giang, Bình Dương, Vũng Tàu)
// and for the island route on Côn Đảo.
const BOUNDS = { minLat: 8.5, maxLat: 11.8, minLng: 105.5, maxLng: 107.6 }
const inBounds = (lat: number, lng: number) =>
  lat >= BOUNDS.minLat && lat <= BOUNDS.maxLat && lng >= BOUNDS.minLng && lng <= BOUNDS.maxLng

function metersBetween(a: LatLngTuple, b: LatLngTuple) {
  const toRad = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(toRad(b[0] - a[0]) / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(toRad(b[1] - a[1]) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'giờ phải có dạng HH:MM')

export const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const
/** Every departure from the first stop on the given days, in order. */
const timetable = z.object({ days: z.array(z.enum(WEEKDAYS)).min(1), departures: z.array(time).min(1) })
export type Timetable = z.infer<typeof timetable>

const routeFile = z
  .object({
    number: z.string().regex(/^[0-9A-Za-z-]{1,10}$/, 'số tuyến chỉ gồm chữ, số và dấu -'),
    name: z.string().min(3),
    operator: z.string().min(1).optional(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'màu phải có dạng #rrggbb').optional(),
    firstDeparture: time.optional(),
    lastDeparture: time.optional(),
    headwayMinutes: z.tuple([z.number().int().positive(), z.number().int().positive()]).optional(),
    fareVnd: z.number().int().nonnegative().optional(),
    /** Where the data came from, e.g. an OpenStreetMap relation. Not stored. */
    source: z.string().optional(),
    directions: z
      .array(
        z.object({
          headsign: z.string().min(1),
          stops: z.array(z.string().min(1)).min(2, 'cần ít nhất 2 trạm'),
          timetables: z.array(timetable).optional(),
        }),
      )
      .max(2, 'tối đa 2 chiều: lượt đi và lượt về'),
  })
  .strict()

export type RouteFile = z.infer<typeof routeFile>
export type StopRow = {
  id: string
  code: string | null
  name: string
  street: string | null
  lat: number
  lng: number
  /** Node id on OpenStreetMap, so `pnpm bus:osm` recognises the stop. */
  osmNode: string | null
  /** Stop id in the city's bus system, so `pnpm bus:city` recognises the stop. */
  cityId: string | null
}
export type BusData = {
  /** SHA-256 of every file read, to skip the database sync when nothing changed. */
  hash: string
  stops: StopRow[]
  routes: RouteFile[]
  /** key "<number>-<direction>" */
  shapes: Map<string, LatLngTuple[]>
}
export type BusDataReport = { data: BusData; errors: string[]; warnings: string[] }

/** Minimal CSV reader: comma separated, double quotes for fields containing commas or quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') row.push(field), (field = '')
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field), rows.push(row), (row = []), (field = '')
    } else field += c
  }
  if (field || row.length) row.push(field), rows.push(row)
  return rows.filter((r) => r.some((f) => f.trim() !== ''))
}

export function toCsvField(value: string | number | null | undefined) {
  if (value == null) return ''
  const s = String(value)
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function readStops(dir: string, errors: string[]): StopRow[] {
  const file = path.join(dir, 'stops.csv')
  if (!existsSync(file)) {
    errors.push('Thiếu file data/bus/stops.csv')
    return []
  }
  const [header, ...rows] = parseCsv(readFileSync(file, 'utf8'))
  const col = (name: string) => header.indexOf(name)
  for (const required of ['id', 'name', 'lat', 'lng']) {
    if (col(required) === -1) errors.push(`stops.csv: thiếu cột "${required}"`)
  }
  if (errors.length) return []

  const seen = new Set<string>()
  const result: StopRow[] = []
  rows.forEach((r, i) => {
    const line = i + 2
    const get = (name: string) => (col(name) === -1 ? '' : (r[col(name)] ?? '').trim())
    const id = get('id')
    const lat = Number(get('lat'))
    const lng = Number(get('lng'))
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) return errors.push(`stops.csv dòng ${line}: id "${id}" chỉ được gồm chữ thường không dấu, số và dấu -`)
    if (seen.has(id)) return errors.push(`stops.csv dòng ${line}: trùng id "${id}"`)
    if (!get('name')) return errors.push(`stops.csv dòng ${line}: thiếu tên trạm`)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inBounds(lat, lng)) {
      return errors.push(`stops.csv dòng ${line}: toạ độ (${get('lat')}, ${get('lng')}) không nằm ở khu vực TP.HCM và lân cận`)
    }
    seen.add(id)
    result.push({ id, code: get('code') || null, name: get('name'), street: get('street') || null, lat, lng, osmNode: get('osm_node') || null, cityId: get('city_id') || null })
  })
  return result
}

function hashDirectory(dir: string) {
  const hash = createHash('sha256')
  const walk = (folder: string) => {
    if (!existsSync(folder)) return
    for (const entry of readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(folder, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (!entry.name.startsWith('_') && /\.(csv|json)$/.test(entry.name)) hash.update(path.relative(dir, full)).update('\0').update(readFileSync(full)).update('\0')
    }
  }
  walk(dir)
  return hash.digest('hex')
}

/** Read and check data/bus/. Never throws for bad data: problems are returned as errors and warnings. */
export function loadBusData(dir = BUS_DATA_DIR): BusDataReport {
  const errors: string[] = []
  const warnings: string[] = []
  const stopList = readStops(dir, errors)
  const stopIds = new Set(stopList.map((s) => s.id))

  const routeList: RouteFile[] = []
  const routesDir = path.join(dir, 'routes')
  const files = existsSync(routesDir) ? readdirSync(routesDir).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort() : []
  if (files.length === 0) warnings.push('Chưa có tuyến nào trong data/bus/routes/')

  for (const file of files) {
    let raw: unknown
    try {
      raw = JSON.parse(readFileSync(path.join(routesDir, file), 'utf8'))
    } catch (e) {
      errors.push(`routes/${file}: JSON không hợp lệ (${(e as Error).message})`)
      continue
    }
    const parsed = routeFile.safeParse(raw)
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errors.push(`routes/${file}: ${issue.path.join('.') || '(gốc)'}: ${issue.message}`)
      continue
    }
    const route = parsed.data
    if (file !== `${route.number}.json`) errors.push(`routes/${file}: tên file phải là "${route.number}.json" theo số tuyến`)
    if (routeList.some((r) => r.number === route.number)) errors.push(`routes/${file}: trùng số tuyến ${route.number}`)
    if (route.headwayMinutes && route.headwayMinutes[0] > route.headwayMinutes[1]) errors.push(`routes/${file}: headwayMinutes phải là [ít nhất, nhiều nhất]`)
    if (route.directions.length === 0) warnings.push(`Tuyến ${route.number}: chưa có danh sách trạm`)
    route.directions.forEach((d, di) => {
      const unknown = [...new Set(d.stops.filter((id) => !stopIds.has(id)))]
      if (unknown.length) errors.push(`routes/${file}: chiều ${di} có trạm chưa khai báo trong stops.csv: ${unknown.join(', ')}`)
      d.stops.forEach((id, i) => {
        if (i > 0 && d.stops[i - 1] === id) errors.push(`routes/${file}: chiều ${di} lặp trạm "${id}" liền nhau`)
      })
    })
    routeList.push(route)
  }

  const shapes = new Map<string, LatLngTuple[]>()
  const shapesDir = path.join(dir, 'shapes')
  if (existsSync(shapesDir)) {
    for (const file of readdirSync(shapesDir).filter((f) => f.endsWith('.json') && !f.startsWith('_'))) {
      const key = file.replace(/\.json$/, '')
      const match = /^(.+)-([01])$/.exec(key)
      const route = match && routeList.find((r) => r.number === match[1])
      if (!match || !route || !route.directions[Number(match[2])]) {
        errors.push(`shapes/${file}: không có tuyến/chiều tương ứng (tên file phải là <số tuyến>-<0|1>.json)`)
        continue
      }
      try {
        const points = JSON.parse(readFileSync(path.join(shapesDir, file), 'utf8')) as unknown
        if (
          !Array.isArray(points) ||
          points.length < 2 ||
          !points.every((p) => Array.isArray(p) && p.length === 2 && inBounds(Number(p[0]), Number(p[1])))
        ) {
          errors.push(`shapes/${file}: phải là mảng các điểm [lat, lng] trong khu vực TP.HCM`)
          continue
        }
        const line = points as LatLngTuple[]
        const gaps = line.slice(1).filter((p, i) => metersBetween(line[i], p) > 1000).length
        if (gaps) warnings.push(`shapes/${file}: ${gaps} đoạn hở dài hơn 1 km (dữ liệu đường đi bị thiếu)`)
        shapes.set(key, line)
      } catch (e) {
        errors.push(`shapes/${file}: JSON không hợp lệ (${(e as Error).message})`)
      }
    }
  }

  const used = new Set(routeList.flatMap((r) => r.directions.flatMap((d) => d.stops)))
  const unused = stopList.filter((s) => !used.has(s.id)).length
  if (unused) warnings.push(`${unused} trạm trong stops.csv chưa thuộc tuyến nào`)
  const noShape = routeList.flatMap((r) => r.directions.map((_, d) => `${r.number}-${d}`)).filter((k) => !shapes.has(k))
  if (noShape.length) warnings.push(`Chưa có đường đi (shapes) cho: ${noShape.join(', ')} — bản đồ sẽ nối thẳng giữa các trạm`)

  return { data: { hash: hashDirectory(dir), stops: stopList, routes: routeList, shapes }, errors, warnings }
}

function chunks<T>(items: T[], size = 500) {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

const HASH_KEY = 'bus_data_hash'

/**
 * Make the database match the files. Routes and stops that disappeared from the
 * files are marked inactive instead of deleted, because buses, cameras and history refer to them.
 * Skipped when the files are exactly the ones loaded last time, unless `force`.
 * Returns whether anything was written.
 */
export async function syncBusData(db: Db, data: BusData, { force = false } = {}) {
  if (!force) {
    const [loaded] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, HASH_KEY)).limit(1)
    if (loaded?.value === data.hash) return false
  }
  await db.transaction(async (tx) => {
    for (const batch of chunks(data.stops)) {
      await tx
        .insert(stops)
        .values(batch.map(({ osmNode: _osm, cityId: _city, ...s }) => ({ ...s, active: true })))
        .onConflictDoUpdate({
          target: stops.id,
          set: { code: sqlExcluded('code'), name: sqlExcluded('name'), street: sqlExcluded('street'), lat: sqlExcluded('lat'), lng: sqlExcluded('lng'), active: true },
        })
    }
    const stopIds = data.stops.map((s) => s.id)
    await tx.update(stops).set({ active: false }).where(stopIds.length ? notInArray(stops.id, stopIds) : undefined)

    const routeRows = data.routes.map((r) => ({
      number: r.number,
      name: r.name,
      operator: r.operator ?? null,
      color: r.color ?? null,
      firstDeparture: r.firstDeparture ?? null,
      lastDeparture: r.lastDeparture ?? null,
      headwayMinMinutes: r.headwayMinutes?.[0] ?? null,
      headwayMaxMinutes: r.headwayMinutes?.[1] ?? null,
      fareVnd: r.fareVnd ?? null,
      active: true,
    }))
    if (routeRows.length) {
      await tx
        .insert(routes)
        .values(routeRows)
        .onConflictDoUpdate({
          target: routes.number,
          set: {
            name: sqlExcluded('name'),
            operator: sqlExcluded('operator'),
            color: sqlExcluded('color'),
            firstDeparture: sqlExcluded('first_departure'),
            lastDeparture: sqlExcluded('last_departure'),
            headwayMinMinutes: sqlExcluded('headway_min_minutes'),
            headwayMaxMinutes: sqlExcluded('headway_max_minutes'),
            fareVnd: sqlExcluded('fare_vnd'),
            active: true,
          },
        })
    }
    const numbers = data.routes.map((r) => r.number)
    await tx.update(routes).set({ active: false }).where(numbers.length ? notInArray(routes.number, numbers) : undefined)

    // Directions and their stop lists are replaced wholesale (route_stops cascade).
    if (numbers.length) await tx.delete(routeDirections).where(inArray(routeDirections.routeNumber, numbers))
    const directionRows = data.routes.flatMap((r) =>
      r.directions.map((d, direction) => ({ routeNumber: r.number, direction, headsign: d.headsign, shape: data.shapes.get(`${r.number}-${direction}`) ?? null, timetables: d.timetables ?? null })),
    )
    for (const batch of chunks(directionRows, 50)) await tx.insert(routeDirections).values(batch)
    const stopRows = data.routes.flatMap((r) =>
      r.directions.flatMap((d, direction) => d.stops.map((stopId, sequence) => ({ routeNumber: r.number, direction, sequence, stopId }))),
    )
    for (const batch of chunks(stopRows)) await tx.insert(routeStops).values(batch)

    await tx
      .insert(appMeta)
      .values({ key: HASH_KEY, value: data.hash })
      .onConflictDoUpdate({ target: appMeta.key, set: { value: data.hash, updatedAt: new Date() } })
  })
  return true
}

/** `excluded.<column>` in an upsert: the value that was about to be inserted. */
function sqlExcluded(column: string) {
  return sql.raw(`excluded."${column}"`)
}
