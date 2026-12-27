/**
 * Import places people go to (pagodas, churches, malls, cinemas, parks, hospitals, schools…), streets and house numbers
 * from OpenStreetMap into data/places/, for the search of the trip planner.
 *
 *   pnpm places:osm                      download and write data/places/
 *   pnpm places:osm --cache .osm-cache   keep the downloads and reuse them
 *
 * Only what is within 1.5 km of a bus stop in data/bus/stops.csv is kept: farther away the planner finds no bus.
 * The addresses of the bus stops themselves are used as house numbers too.
 *
 * Map data © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { BUS_DATA_DIR, parseCsv } from '@/lib/db/bus-data'
import { normalize, streetKey, type PlaceKind, type PlaceRow, type StreetRow } from '@/lib/place-names'

const OVERPASS = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter'
const OUT_DIR = path.join(process.cwd(), 'data', 'places')
const NEAR_STOP_M = 1500
const HEAD = '[out:json][timeout:250][bbox:10.3,106.3,11.3,107.45];'

/** Well-known places that OpenStreetMap names or tags in a way riders would not find; null leaves one out. */
const CORRECTIONS: Record<string, [name: string, kind: PlaceKind, aka?: string] | null> = {
  node13196968687: ['Vincom Landmark 81', 'mall', 'Tòa nhà Landmark 81'],
  node4516349194: ['Takashimaya', 'mall', 'Saigon Centre'],
  way1217481835: ['Vincom Center Đồng Khởi', 'mall'],
  relation20675274: ['AEON Mall Tân Phú Celadon', 'mall', 'AEON Tân Phú'],
  way1214094911: ['Thiso Mall Trường Chinh', 'mall', 'Thiso Mall Phan Huy Ích'],
  way255284647: ['Ga Sài Gòn', 'station', 'Ga Hòa Hưng | Ga xe lửa Sài Gòn'],
  node10591979655: null,
  way196966091: ['Sân bay Tân Sơn Nhất - Ga T1', 'airport', 'Nhà ga Nội địa T1'],
  way196966087: ['Sân bay Tân Sơn Nhất - Ga quốc tế T2', 'airport', 'Nhà ga Quốc tế T2'],
  way1240951104: ['Sân bay Tân Sơn Nhất - Ga T3', 'airport', 'Nhà ga Nội địa T3'],
  way1161155796: ['Sân bay Long Thành', 'airport'],
  way1570396623: null,
  node2941526103: null,
  way39514793: ['Bưu điện Trung tâm Sài Gòn', 'post', 'Bưu điện Thành phố Hồ Chí Minh'],
  way516946765: ['Trường Phổ thông Đặc biệt Nguyễn Đình Chiểu', 'school', 'Trường Nguyễn Đình Chiểu | Trường khiếm thị Nguyễn Đình Chiểu | Trường mù Nguyễn Đình Chiểu'],
  way372139571: ['IDECAF', 'theatre', 'Sân khấu kịch IDECAF | Viện Trao đổi Văn hóa với Pháp'],
}

const QUERIES = {
  places: `${HEAD}(
    nwr[name][amenity~"^(place_of_worship|cinema|theatre|marketplace|hospital|clinic|university|college|school|library|arts_centre|community_centre|townhall|courthouse|social_facility|post_office|events_venue|conference_centre|exhibition_centre)$"];
    nwr[name][shop~"^(mall|department_store|supermarket|books)$"];
    nwr[name][tourism~"^(museum|attraction|zoo|theme_park|gallery|aquarium|viewpoint)$"];
    nwr[name][leisure~"^(park|water_park|stadium|sports_centre|amusement_arcade|bowling_alley|ice_rink|swimming_pool)$"];
    nwr[name][railway=station];
    nwr[name][aeroway=terminal];
    nwr[name][historic][historic!~"^(tomb|grave|wayside_shrine|milestone|boundary_stone)$"];
    nwr[name][place=square];
    ${['node', 'way', 'relation'].map((type) => `${type}(id:${Object.keys(CORRECTIONS).filter((id) => id.startsWith(type)).map((id) => id.slice(type.length)).join(',')});`).join('')}
  );out center tags qt;`,
  addresses: `${HEAD}nwr["addr:housenumber"]["addr:street"];out center qt;`,
  streets: `${HEAD}way[highway][name][highway!~"^(footway|path|steps|cycleway|platform|bus_stop|construction|proposed)$"];out center tags qt;`,
}

type Element = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags: Record<string, string> }
type Point = { lat: number; lng: number }

const args = process.argv.slice(2)
const cacheDir = args.includes('--cache') ? args[args.indexOf('--cache') + 1] : undefined

async function download(name: keyof typeof QUERIES): Promise<Element[]> {
  const file = cacheDir && path.join(cacheDir, `${name}.json`)
  if (file && existsSync(file)) return (JSON.parse(readFileSync(file, 'utf8')) as { elements: Element[] }).elements
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(OVERPASS, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'osm-places-import/1.0' },
        body: new URLSearchParams({ data: QUERIES[name] }),
        signal: AbortSignal.timeout(300_000),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const text = await res.text()
      const { elements, remark } = JSON.parse(text) as { elements: Element[]; remark?: string }
      if (remark) throw new Error(remark)
      if (file) {
        mkdirSync(cacheDir, { recursive: true })
        writeFileSync(file, text)
      }
      return elements
    } catch (error) {
      if (i >= 4) throw error
      console.warn(`  Overpass lỗi (${(error as Error).message}), thử lại ${i}/3…`)
      await new Promise((r) => setTimeout(r, 5000 * i))
    }
  }
}

// ------------------------------------------------------------------ geometry

const M_PER_LAT = 110_540
const M_PER_LNG = 111_320 * Math.cos((10.8 * Math.PI) / 180)
const gap = (a: Point, b: Point) => Math.hypot((a.lat - b.lat) * M_PER_LAT, (a.lng - b.lng) * M_PER_LNG)
const round = (n: number) => Math.round(n * 1e5) / 1e5

/** Answers "is anything within `radius` of this point?" quickly. */
function grid(points: Point[], radius: number) {
  const size = radius / M_PER_LNG
  const cells = new Map<string, Point[]>()
  const key = (a: number, b: number) => `${a}:${b}`
  for (const p of points) {
    const k = key(Math.floor(p.lat / size), Math.floor(p.lng / size))
    cells.set(k, [...(cells.get(k) ?? []), p])
  }
  return (p: Point) => {
    const a = Math.floor(p.lat / size)
    const b = Math.floor(p.lng / size)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (cells.get(key(a + i, b + j))?.some((q) => gap(p, q) <= radius)) return true
    return false
  }
}

const at = (e: Element): Point => ({ lat: e.lat ?? e.center!.lat, lng: e.lon ?? e.center!.lon })
/** Icelandic Ð is often typed for Vietnamese Đ. */
const tidy = (text: string) => text.normalize('NFC').replace(/Ð/g, 'Đ').replace(/\s+/g, ' ').trim()

// ------------------------------------------------------------------ places

/** Shops tagged as something bigger than they are. */
const SMALL_SHOP = /^(shop|tạp ho|tạp hó|cửa hàng|thế giới di động|htx|điện máy|đại lý|phố thương mại|street market)/i
const BIG_STORE = /co\.? ?op ?mart|lotte ?mart|big ?c\b|^go!|(aeon|æon)|mega ?market|emart|vincom|parkson|takashimaya|nguyễn kim|diamond|satramart|siêu thị (co|big|go|lotte|satra|tops|aeon|emart|mega|vin|win)/i

const NOT_A_PLACE = /điểm đón trả|nhà đậu xe|bãi xe|^vòng xoay|^quảng trường$|storie/i
/** Some names carry pieces of other tags: "office_ Ủy ban … stories 5", "Fahasa;387-389 Hai Bà Trưng". */
const clean = (text: string) => tidy(text.split(';')[0].replace(/^\w+_ /, '').replace(/stories \d+$/, ''))

function kindOf(t: Record<string, string>, name: string): PlaceKind | null {
  const n = normalize(name)
  const starts = (...words: string[]) => words.some((w) => n === w || n.startsWith(`${w} `))
  if (t.amenity === 'place_of_worship' || t.historic || t.tourism === 'attraction') {
    if (starts('nha tho', 'giao xu', 'giao ho', 'den thanh', 'hoi thanh', 'nha nguyen', 'vuong cung thanh duong')) return 'church'
    if (starts('chua', 'tinh xa', 'thien vien', 'tinh that', 'to dinh') || (t.amenity === 'place_of_worship' && / tu$/.test(n))) return 'pagoda'
    if (starts('thanh that', 'dien tho phat mau')) return 'caodai'
    // With its marks: "Đình" is a temple, "Dinh" a palace.
    if (/^(đình|đền|miếu|miễu|lăng|hội quán) /i.test(name)) return 'temple'
  }
  switch (t.amenity) {
    case 'place_of_worship':
      return ({ buddhist: 'pagoda', christian: 'church', caodaism: 'caodai', muslim: 'mosque' } as Record<string, PlaceKind>)[t.religion] ?? 'temple'
    case 'marketplace':
      return SMALL_SHOP.test(name) ? null : 'market'
    case 'cinema':
    case 'theatre':
    case 'hospital':
    case 'clinic':
    case 'school':
    case 'library':
      return t.amenity
    case 'university':
    case 'college':
      return 'university'
    case 'community_centre':
      return /văn h|trung tâm|ttvh|cung |thiếu nhi|hội trường|thanh niên|phụ nữ/i.test(name) ? 'culture' : null
    case 'arts_centre':
    case 'events_venue':
    case 'conference_centre':
    case 'exhibition_centre':
      return 'culture'
    case 'townhall':
    case 'courthouse':
      return 'office'
    case 'post_office':
      return 'post'
    case 'social_facility':
      return 'social'
  }
  if (t.shop === 'mall') return starts('cho') ? 'market' : SMALL_SHOP.test(name) ? null : 'mall'
  if (t.shop === 'department_store' || t.shop === 'supermarket') return !BIG_STORE.test(name) || SMALL_SHOP.test(name) ? null : /vincom|parkson|takashimaya|diamond/i.test(name) ? 'mall' : 'supermarket'
  if (t.shop === 'books') return /nhà sách|đường sách|fahasa|phương nam/i.test(name) ? 'bookshop' : null
  if (t.railway === 'station') return 'station'
  if (t.aeroway === 'terminal') return 'airport'
  if (t.tourism === 'museum') return 'museum'
  if (['zoo', 'theme_park', 'aquarium'].includes(t.tourism) || ['water_park', 'amusement_arcade', 'bowling_alley', 'ice_rink'].includes(t.leisure)) return 'fun'
  if (t.leisure === 'park') return 'park'
  if (['stadium', 'sports_centre', 'swimming_pool'].includes(t.leisure)) return 'sport'
  return 'sight'
}

function readPlaces(elements: Element[], nearStop: (p: Point) => boolean): PlaceRow[] {
  const kept: { row: PlaceRow; key: string; p: Point; score: number }[] = []
  const byKey = new Map<string, typeof kept>()
  for (const e of elements) {
    const t = e.tags
    const p = at(e)
    const fixed = CORRECTIONS[`${e.type}${e.id}`]
    if (fixed === null || !nearStop(p)) continue
    let name = fixed?.[0] ?? clean(t['name:vi'] ?? t.name)
    // Stations are mapped by the name of the area alone.
    if (!fixed && t.railway === 'station' && !/^(ga|bến xe) /i.test(name)) name = `Ga ${name}`
    if (normalize(name).length < 2 || name.length > 90 || NOT_A_PLACE.test(name)) continue
    name = name[0].toUpperCase() + name.slice(1)
    const kind = fixed?.[1] ?? kindOf(t, name)
    if (!kind) continue
    const street = t['addr:street'] && tidy(t['addr:street']).split(/,| - /)[0].replace(/^Đường (?!số |[A-Z]?\d)/i, '')
    const address = street ? [t['addr:housenumber'], street].filter(Boolean).join(' ') : null
    const others = [fixed?.[2]?.replaceAll(' | ', ';'), t.name, t.alt_name, t.old_name, t.short_name, t.official_name, t['name:en'], t.brand].flatMap((v) => v?.split(';') ?? []).map(clean)
    const aka = [...new Set(others)].filter((v) => v && normalize(v) !== normalize(name)).join(' | ') || null
    const key = `${kind}.${normalize(name)}`
    const entry = { row: [name, kind, round(p.lat), round(p.lng), address, aka] as PlaceRow, key, p, score: (address ? 2 : 0) + (e.type === 'node' ? 0 : 1) }
    // The same place is often mapped twice, as a point and as a building.
    const twin = byKey.get(key)?.find((o) => gap(o.p, p) < 400)
    if (twin) {
      if (entry.score > twin.score) Object.assign(twin, entry)
      continue
    }
    kept.push(entry)
    byKey.set(key, [...(byKey.get(key) ?? []), entry])
  }
  return kept.map((k) => k.row).sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0], 'vi') || a[2] - b[2])
}

// ------------------------------------------------------------------ streets and house numbers

const ALLEY = /^(?:Hẻm|Hẽm|Ngõ|Kiệt)\s+(?:số\s+)?(\d\S*)\s+(.+)$/i
const HOUSE = /^(\d+[A-Za-z]{0,2}(?:\/\d+[A-Za-z]{0,2})*)$/

function readStreets(ways: Element[], houses: Element[], stops: Record<string, string>[], nearStop: (p: Point) => boolean): StreetRow[] {
  type Street = { names: Map<string, number>; points: Point[]; numbers: Map<string, Point[]> }
  const streets = new Map<string, Street>()
  const street = (name: string) => {
    const key = streetKey(name)
    if (key.length < 1) return null
    let s = streets.get(key)
    if (!s) streets.set(key, (s = { names: new Map(), points: [], numbers: new Map() }))
    const shown = tidy(name).replace(/^(Đường|Phố) (?!số |[A-Z]{0,3}\d|[A-Z]$)/i, '')
    s.names.set(shown, (s.names.get(shown) ?? 0) + 1)
    return s
  }
  const addNumber = (name: string, number: string, p: Point) => {
    const s = street(name)
    if (!s) return
    const known = s.numbers.get(number) ?? []
    if (!known.some((q) => gap(q, p) < 150)) s.numbers.set(number, [...known, p])
  }

  for (const w of ways) {
    const p = at(w)
    const name = tidy(w.tags.name)
    if (!nearStop(p) || /^(cầu|vòng xoay|nút giao|hầm|lối|ngã tư|ngã ba|gom) /i.test(name)) continue
    const alley = ALLEY.exec(name)
    if (alley) addNumber(alley[2], `h${alley[1].toUpperCase()}`, p)
    else street(name)?.points.push(p)
  }
  for (const h of houses) {
    const p = at(h)
    if (!nearStop(p)) continue
    // "92,94" and "12-14" are one building with several numbers.
    for (const part of h.tags['addr:housenumber'].split(/[,;&]|\s*-\s*/)) {
      const number = HOUSE.exec(part.trim())
      if (number) addNumber(tidy(h.tags['addr:street']), number[1].toUpperCase(), p)
    }
  }
  for (const s of stops) {
    const m = /^(\d+[A-Za-z]{0,2}(?:\/\d+[A-Za-z]{0,2})*)\s+([^,(]+)/.exec(s.street ?? '')
    if (m && streets.has(streetKey(m[2]))) addNumber(m[2], m[1].toUpperCase(), { lat: Number(s.lat), lng: Number(s.lng) })
  }

  const rows: StreetRow[] = []
  for (const s of streets.values()) {
    const points: Point[] = []
    for (const p of s.points) if (!points.some((q) => gap(p, q) < 700)) points.push(p)
    if (points.length === 0 && s.numbers.size === 0) continue
    const name = [...s.names].sort((a, b) => b[1] - a[1])[0][0]
    const numbers = [...s.numbers].flatMap(([n, list]) => list.map((p) => [n, round(p.lat), round(p.lng)] as [string, number, number]))
    numbers.sort((a, b) => parseInt(a[0].replace('h', '')) - parseInt(b[0].replace('h', '')) || a[0].localeCompare(b[0]) || a[1] - b[1])
    rows.push([name, points.flatMap((p) => [round(p.lat), round(p.lng)]), numbers])
  }
  return rows.sort((a, b) => a[0].localeCompare(b[0], 'vi'))
}

// ------------------------------------------------------------------

/** One row per line, so that a new import shows up as a readable diff. */
const lines = (rows: unknown[]) => `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]\n`

async function main() {
  const [header, ...body] = parseCsv(readFileSync(path.join(BUS_DATA_DIR, 'stops.csv'), 'utf8'))
  const stops = body.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i] ?? ''])))
  const nearStop = grid(stops.map((s) => ({ lat: Number(s.lat), lng: Number(s.lng) })), NEAR_STOP_M)
  console.info('Tải dữ liệu OpenStreetMap…')
  const places = readPlaces(await download('places'), nearStop)
  const streets = readStreets(await download('streets'), await download('addresses'), stops, nearStop)
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(path.join(OUT_DIR, 'places.json'), lines(places))
  writeFileSync(path.join(OUT_DIR, 'streets.json'), lines(streets))
  const kinds = new Map<string, number>()
  for (const p of places) kinds.set(p[1], (kinds.get(p[1]) ?? 0) + 1)
  console.info(`${places.length} địa điểm: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}`)
  console.info(`${streets.length} đường, ${streets.reduce((n, s) => n + s[2].length, 0)} số nhà và hẻm`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
