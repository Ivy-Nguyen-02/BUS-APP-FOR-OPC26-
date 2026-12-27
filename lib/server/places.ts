import 'server-only'

import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { LatLng } from '@/lib/bus-data'
import { normalize, PLACE_KINDS, streetKey, type PlaceKind, type PlaceRow, type StreetRow } from '@/lib/place-names'
import type { Place } from '@/lib/plan-types'
import { distanceMeters } from '@/lib/route-geometry'

/**
 * Places, streets and house numbers for the search of the planner, from data/places/ (made by `pnpm places:osm`).
 * Everything is looked up here on the server: what a rider searches for is sent to nobody else.
 */

type Named = {
  name: string
  kind: PlaceKind
  position: LatLng
  address: string | null
  /** The name and the other names it has, normalised. */
  norms: string[]
  /** `norms` without the words for the kind: "tan dinh" for "Nhà thờ Tân Định". */
  cores: string[]
}
type House = { number: string; value: number; alley: boolean; position: LatLng }
type Street = { key: string; name: string; points: LatLng[]; houses: House[] }
type Index = { places: Named[]; streets: Map<string, Street>; /** Most house numbers first. */ bySize: Street[] }

/** A place found, before it is ordered among the others. Lower ranks come first. */
export type Hit = { place: Place; rank: number; /** Kilometres a place is worth going farther for than a lesser one. */ weight: number }

const folder = path.join(process.cwd(), 'data', 'places')
const read = async <T>(file: string) => JSON.parse(await readFile(path.join(folder, file), 'utf8')) as T

function withoutKind(norm: string, kind: PlaceKind) {
  for (const word of PLACE_KINDS[kind].words) if (norm.startsWith(`${word} `)) return norm.slice(word.length + 1)
  return norm
}

let index: Promise<Index> | null = null

function getIndex() {
  index ??= load().catch((error) => {
    index = null
    throw error
  })
  return index
}

async function load(): Promise<Index> {
  const [placeRows, streetRows] = await Promise.all([read<PlaceRow[]>('places.json'), read<StreetRow[]>('streets.json')])
  const places = placeRows.map(([name, kind, lat, lng, address, aka]): Named => {
    const norms = [name, ...(aka?.split(' | ') ?? [])].map(normalize).filter(Boolean)
    return { name, kind, position: [lat, lng], address, norms, cores: norms.map((n) => withoutKind(n, kind)) }
  })
  const streets = new Map<string, Street>()
  for (const [name, flat, numbers] of streetRows) {
    const key = streetKey(name)
    const points: LatLng[] = []
    for (let i = 0; i < flat.length; i += 2) points.push([flat[i], flat[i + 1]])
    const houses = numbers.map(([number, lat, lng]): House => {
      const alley = number.startsWith('h')
      const plain = alley ? number.slice(1) : number
      return { number: plain, value: parseInt(plain), alley, position: [lat, lng] }
    })
    streets.set(key, { key, name, points, houses })
  }
  return { places, streets, bySize: [...streets.values()].sort((a, b) => b.houses.length - a.houses.length || b.points.length - a.points.length) }
}

// ------------------------------------------------------------------ words

const ABBREVIATIONS: [RegExp, string][] = [
  [/\bdh\b/g, 'dai hoc'],
  [/\bbv\b/g, 'benh vien'],
  [/\bbx\b/g, 'ben xe'],
  [/\bktx\b/g, 'ky tuc xa'],
  [/\bkcn\b/g, 'khu cong nghiep'],
  [/\bthpt\b/g, 'trung hoc pho thong'],
  [/\bubnd\b/g, 'uy ban nhan dan'],
  [/\btp\b/g, 'thanh pho'],
  [/\bthcs\b/g, 'trung hoc co so'],
  [/\bsvd\b/g, 'san van dong'],
  [/\bnvh\b/g, 'nha van hoa'],
  [/\btttm\b/g, 'trung tam thuong mai'],
  [/\bq ?(\d{1,2})\b/g, 'quan $1'],
  [/\bp ?(\d{1,2})\b/g, 'phuong $1'],
  [/\bcmt ?8\b/g, 'cach mang thang tam'],
  [/\bxvnt\b/g, 'xo viet nghe tinh'],
  [/\bnkkn\b/g, 'nam ky khoi nghia'],
  [/\bdbp\b/g, 'dien bien phu'],
  // Names people use that are not on the map.
  [/\bga xe lua$/g, 'ga sai gon'],
  [/^pho di bo$|^pho di bo nguyen hue$/, 'duong nguyen hue'],
  [/^pho tay$|^pho tay bui vien$|^pho di bo bui vien$/, 'duong bui vien'],
  [/^dinh thong nhat$/, 'dinh doc lap'],
  [/^cho lon$/, 'cho binh tay'],
  [/^san bay$/, 'san bay tan son nhat'],
]

/** Writes the usual abbreviations out. `text` is normalised. */
export function expand(text: string) {
  let full = text
  for (const [pattern, words] of ABBREVIATIONS) full = full.replace(pattern, words)
  return full
}

// ------------------------------------------------------------------ areas

/** Middles of the districts and towns people add to a name: "Lê Lợi quận 1", "chùa Gò Vấp". Still said since the districts were abolished. */
const AREAS: Record<string, LatLng> = {
  'quan 1': [10.774, 106.698],
  'quan 2': [10.793, 106.742],
  'quan 3': [10.782, 106.684],
  'quan 4': [10.761, 106.704],
  'quan 5': [10.756, 106.668],
  'quan 6': [10.748, 106.636],
  'quan 7': [10.733, 106.724],
  'quan 8': [10.735, 106.655],
  'quan 9': [10.841, 106.8],
  'quan 10': [10.77, 106.669],
  'quan 11': [10.764, 106.649],
  'quan 12': [10.862, 106.648],
  'binh thanh': [10.805, 106.709],
  'go vap': [10.836, 106.672],
  'phu nhuan': [10.798, 106.681],
  'tan binh': [10.8, 106.656],
  'tan phu': [10.786, 106.629],
  'binh tan': [10.752, 106.608],
  'thu duc': [10.846, 106.762],
  'binh chanh': [10.69, 106.6],
  'hoc mon': [10.883, 106.595],
  'cu chi': [10.974, 106.493],
  'nha be': [10.697, 106.728],
  'can gio': [10.411, 106.954],
  'di an': [10.9, 106.77],
  'thuan an': [10.93, 106.705],
  'thu dau mot': [10.981, 106.66],
  'bien hoa': [10.957, 106.845],
  'vung tau': [10.357, 107.081],
  'ba ria': [10.499, 107.17],
}
const CENTRE = AREAS['quan 1']
const CITY = / (?:(?:thanh pho |tp ?)?(?:ho chi minh|hcm)|sai gon|viet nam)$/
const WARD = / (?:phuong|xa|thi tran|khu pho) (?:\d+|\w+(?: \w+){0,2})$/

/** Takes the ward, district and city off the end of what was typed. */
export function splitArea(text: string): { rest: string; around: LatLng | null } {
  let rest = text.replace(CITY, '')
  let around: LatLng | null = null
  for (const [area, position] of Object.entries(AREAS)) {
    const m = new RegExp(`^(.+?)(?: o| tai)? (?:${area.startsWith('quan ') ? '' : '(?:quan |huyen |thanh pho |tp |thi xa )?'})${area}$`).exec(rest)
    if (!m) continue
    rest = m[1]
    around = position
    break
  }
  const ward = rest.replace(WARD, '')
  return { rest: ward || rest, around }
}

const nearestTo = (at: LatLng) => (a: LatLng, b: LatLng) => distanceMeters(at, a) - distanceMeters(at, b)

// ------------------------------------------------------------------ named places

/** How well a name answers what was typed, 0 being the name itself; null when it does not. Words that were said are whole; typed ones may be unfinished. */
export function rankName(name: string, wanted: string, tokens: string[], spoken: boolean): number | null {
  if (name === wanted) return 0
  const padded = ` ${name} `
  if (!tokens.every((t) => padded.includes(spoken ? ` ${t} ` : ` ${t}`))) return null
  if (padded.startsWith(` ${wanted} `)) return 1
  if (padded.includes(` ${wanted} `)) return 2
  if (name.startsWith(wanted)) return 2
  // Two words said that are both somewhere in a name mean nothing: "ăn cơm".
  return spoken && tokens.length < 3 ? null : 3
}

/** Kilometres: people cross the city for a hospital or a mall, not for a school. */
const WORTH: Partial<Record<PlaceKind, number>> = { airport: 4, hospital: 3, market: 3, mall: 3, university: 2, station: 2, fun: 2, sight: 1.5, museum: 1.5, park: 1.5, church: 1, pagoda: 1, theatre: 1, school: -1, clinic: -1, office: -1, post: -1 }

const toPlace = (p: Named): Place => ({ name: p.name, detail: p.address, position: p.position, kind: PLACE_KINDS[p.kind].label })

/** The kinds of place a search begins with, and the words left: "nhà thờ Tân Định" → church, "tan dinh". */
function kindsIn(text: string) {
  const found: { kind: PlaceKind; rest: string }[] = []
  for (const [kind, { words }] of Object.entries(PLACE_KINDS) as [PlaceKind, { words: readonly string[] }][]) {
    const word = words.find((w) => text === w || text.startsWith(`${w} `))
    if (word) found.push({ kind, rest: text.slice(word.length + 1) })
  }
  // "Trường đại học …" is no school.
  const longest = Math.min(...found.map((f) => f.rest.length))
  return found.filter((f) => f.rest.length === longest)
}

/** Places by name, or by another name they have. `text` is normalised. */
export async function findNamed(text: string, spoken: boolean): Promise<Hit[]> {
  const { places } = await getIndex()
  const tokens = text.split(' ')
  const kinds = kindsIn(text).filter((k) => k.rest)
  const hits: Hit[] = []
  for (const p of places) {
    let rank: number | null = null
    const better = (r: number | null) => {
      if (r !== null && (rank === null || r < rank)) rank = r
    }
    for (const norm of p.norms) better(rankName(norm, text, tokens, spoken))
    if (rank === null || rank > 1) for (const core of p.cores) if (core === text) better(1)
    const asked = kinds.find((k) => k.kind === p.kind)
    if (asked && rank !== 0) for (const core of p.cores) better(rankName(core, asked.rest, asked.rest.split(' '), spoken))
    if (rank !== null) hits.push({ place: toPlace(p), rank, weight: WORTH[p.kind] ?? 0 })
  }
  return hits
}

/** "chùa", "rạp phim gần đây": the nearest places of a kind. Null when the search is for something else. */
export async function findKind(text: string, around: LatLng, limit: number, nearRider = true): Promise<Place[] | null> {
  const plain = text.replace(/ (?:o )?(?:gan|quanh) (?:day nhat|day|nhat|toi|minh|nha|ban)(?: nhat)?$/, '').replace(/ nao$/, '')
  const kinds = kindsIn(plain).filter((k) => !k.rest).map((k) => k.kind)
  if (kinds.length === 0) return null
  const { places } = await getIndex()
  const order = nearestTo(around)
  return places
    .filter((p) => kinds.includes(p.kind))
    .sort((a, b) => order(a.position, b.position))
    .slice(0, limit)
    .map((p) => ({ ...toPlace(p), note: nearRider ? `Gần bạn nhất là ${p.name}.` : `Mình chọn ${p.name} nhé.` }))
}

// ------------------------------------------------------------------ addresses

/** "268/12 Lý Thường Kiệt", "số 5 đường số 3", "hẻm 216 Lý Thường Kiệt"; "xuyệt" and "xẹt" are how a slash is read out. */
const ADDRESS = /^(?:(?:gần|địa chỉ|dia chi|số nhà|so nha|nhà số|nha so|nhà|nha|số|so)\s+)*(hẻm|hẽm|hem|ngõ|ngo)?\s*(?:số\s+|so\s+)?(\d{1,5}[a-z]{0,2}(?:\s*(?:\/|xuyệt|xuyệc|xẹt|xẹc|suyệt|xuyet|xet)\s*\d{1,5}[a-z]{0,2})*)[\s,]+(.*\p{L}.*)$/iu
const NEAR_ENOUGH = 20
/** "285 3/2" is number 285 on the street called 3 Tháng 2. */
const DATE_STREET = /(?<=^|\s)(3|30|2|19|26)\/(2|4|9|5|3)(?=\s*(?:$|,|quận|quan|phường|phuong|q\.?\s?\d))/iu

const shownStreet = (name: string) => (/^(đường|hẻm|quốc lộ|tỉnh lộ|xa lộ|đại lộ|phố|bến|hương lộ|ấp) /i.test(name) ? name : `đường ${name}`)
const cap = (text: string) => text[0].toUpperCase() + text.slice(1)

/** Streets by name; while it is still being typed also those that begin like it. */
function streetsNamed({ streets, bySize }: Index, text: string, limit: number) {
  const key = streetKey(text)
  const exact = streets.get(key)
  if (exact) return { exact: true, found: [exact] }
  return { exact: false, found: key.length < 2 ? [] : bySize.filter((s) => s.key.startsWith(key)).slice(0, limit) }
}

/** The known houses closest to a number on a street. A house in an alley is looked for at the mouth of the alley. */
function housesNear(street: Street, wanted: string, alley: boolean, around: LatLng, limit: number): { house: House; exact: boolean }[] {
  const order = nearestTo(around)
  // The same number in another part of the city is another address; next door it is the same one mapped twice.
  const sorted = (list: House[]) =>
    list
      .sort((a, b) => order(a.position, b.position))
      .filter((h, i, all) => !all.slice(0, i).some((o) => distanceMeters(o.position, h.position) < 1000))
      .slice(0, limit)
  const exact = sorted(street.houses.filter((h) => h.number === wanted && h.alley === alley))
  if (exact.length) return exact.map((house) => ({ house, exact: true }))
  // 268/12/3: alley 268/12, then alley 268, then the house at 268.
  for (let cut = alley ? wanted : wanted.replace(/\/?[^/]+$/, ''); cut; cut = cut.replace(/\/?[^/]+$/, '')) {
    const mouth = sorted(street.houses.filter((h) => h.number === cut))
    if (mouth.length) return [{ house: mouth[0], exact: false }]
  }
  const value = parseInt(wanted)
  const off = (h: House) => Math.abs(h.value - value)
  const close = street.houses.filter((h) => off(h) <= Math.min(NEAR_ENOUGH, Math.max(4, value * 0.2)))
  if (close.length === 0) return []
  // Streets begin again from 1 in another town: take the part near the rider, then the closest number there.
  const nearest = sorted([...close])[0]
  const part = close.filter((h) => distanceMeters(h.position, nearest.position) < 3000)
  return [{ house: part.sort((a, b) => off(a) - off(b) || order(a.position, b.position))[0], exact: false }]
}

/** What an address leads to: the house, the closest number known, or only its street. Null when it is not written like an address on a known street. */
export async function findAddress(query: string, around: LatLng | undefined, sure = true, limit = 3): Promise<Place[] | null> {
  const m = ADDRESS.exec(query.normalize('NFC').trim().replace(DATE_STREET, '$1 tháng $2'))
  if (!m) return null
  const index = await getIndex()
  const wanted = m[2].replace(/\s*(?:\/|\p{L}{3,})\s*/gu, '/').replace(/\s+/g, '').toUpperCase()
  const typed = m[3].split(',').map((part) => expand(normalize(part))).filter(Boolean)
  const whole = typed.join(' ')

  let { exact, found } = streetsNamed(index, whole, limit)
  let near = around
  if (!exact) {
    const { rest, around: area } = splitArea(whole)
    // Without a comma the ward may hide in the name: "268 Lý Thường Kiệt phường 14 quận 10".
    for (const name of [rest, typed[0]]) {
      const again = streetsNamed(index, name, limit)
      if (!again.exact && found.length) continue
      ;({ exact, found } = again)
      near = area ?? around
      if (exact) break
    }
  }
  if (found.length === 0 || (!sure && !exact)) return null
  const at = near ?? CENTRE
  const shown = m[1] ? `hẻm ${wanted}` : wanted
  return found
    .flatMap((street): Place[] => {
      const houses = housesNear(street, wanted, Boolean(m[1]), at, exact ? limit : 1)
      const road = street.name.replace(/^Đường (?!số )/i, '')
      if (houses.length === 0) {
        if (!sure) return []
        const position = [...street.points].sort(nearestTo(at))[0] ?? street.houses[0]?.position
        if (!position) return []
        const name = shownStreet(street.name)
        return [{ name: cap(name), detail: `chưa có số ${shown}`, position, kind: 'Đường', note: `Mình không có số ${shown} trên ${name}, nên chỉ dẫn bạn tới đường này thôi.` }]
      }
      return houses.map(({ house, exact: same }) =>
        same
          ? { name: cap(`${shown} ${road}`), detail: null, position: house.position, kind: 'Địa chỉ' }
          : {
              name: `Gần ${shown} ${road}`,
              detail: `${house.alley ? 'đầu hẻm' : 'cạnh số'} ${house.number}`,
              position: house.position,
              kind: 'Địa chỉ gần đúng',
              note: `Mình không có đúng số ${shown}, nên dẫn bạn tới ${house.alley ? 'đầu hẻm' : 'số'} ${house.number} gần đó.`,
            },
      )
    })
    .slice(0, limit)
}

/** Streets by name alone: the part of the street closest to the rider. */
export async function findStreets(text: string, around: LatLng | undefined, limit = 3): Promise<Hit[]> {
  const index = await getIndex()
  const { exact, found } = streetsNamed(index, text, limit)
  const said = /^(?:duong|pho|dai lo|hem) /.test(text)
  return found.flatMap((s) => {
    const position = [...s.points].sort(nearestTo(around ?? CENTRE))[0] ?? s.houses[0]?.position
    return position ? [{ place: { name: cap(shownStreet(s.name)), detail: null, position, kind: 'Đường' }, rank: exact ? 0 : said ? 2 : 3, weight: 0 }] : []
  })
}
