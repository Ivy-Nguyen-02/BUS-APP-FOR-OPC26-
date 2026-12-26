// What riders can say to the board at a stop. The microphone also hears people talking to each other there, so a
// boarding needs both "lên xe" (or the like) and a route that calls at the stop; anything unclear is ignored.

export type StationCommand =
  | { kind: 'board'; route: string }
  /** Takes back a boarding; without a route, the last one. */
  | { kind: 'cancel'; route?: string }
  /** "Lên xe" without a number. */
  | { kind: 'which' }
  /** A route that does not call at this stop. */
  | { kind: 'not-here'; said: string }
  | { kind: 'eta'; route: string }
  | { kind: 'next' }
  | { kind: 'sound'; on: boolean }

const DIGITS: Record<string, number> = { không: 0, một: 1, mốt: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, lăm: 5, nhăm: 5, sáu: 6, bảy: 7, bẩy: 7, tám: 8, chín: 9 }
const LETTERS: Record<string, string> = { đê: 'd', dê: 'd', đ: 'd', bê: 'b', xê: 'c' }
const DASH = new Set(['gạch', 'trừ', 'xẹt', 'xuyệt'])
/** After a number, these make it something else than a route: "lên xe 8 giờ". */
const CANCEL = new Set(['hủy', 'huỷ'])
const POLITE = new Set(['này', 'nha', 'nhé', 'nhe', 'ạ', 'á', 'đi', 'giúp', 'dùm', 'giùm', 'nữa'])
const UNITS = new Set(['giờ', 'phút', 'người', 'tuổi', 'đứa', 'mẹ', 'anh', 'chị', 'bạn', 'đồng', 'ngàn', 'nghìn'])

function words(text: string) {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/(\p{L})(?=\d)|(\d)(?=\p{L})/gu, '$1$2 ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

const digits = (n: string) => n.replace(/^0+(?=\d)/, '')
/** "08" → "8", "63-1" → "63 1", "DL01" → "dl 1". */
const routeId = (route: string) => words(route).map((w) => (/^\d+$/.test(w) ? digits(w) : w)).join(' ')

/** Reads a route number at `start`: "08", "tám", "chín mươi tư", "sáu ba gạch một", "D4". */
function readNumber(list: string[], start: number): { id: string; end: number } | null {
  const parts: string[] = []
  let i = start
  let hasNumber = false
  while (i < list.length) {
    const w = list[i]
    if (/^\d+$/.test(w)) {
      parts.push(digits(w))
      hasNumber = true
      i++
    } else if (DASH.has(w) && hasNumber) {
      i++
    } else if (w in DIGITS || w === 'mười') {
      // "tám không" at the end is the question "xe tám không?".
      if (w === 'không' && hasNumber && i === list.length - 1) break
      let run = ''
      while (i < list.length && (list[i] in DIGITS || ['mười', 'mươi', 'trăm', 'linh', 'lẻ'].includes(list[i]))) {
        if (list[i] === 'không' && run !== '' && i === list.length - 1) break
        const next = list[i + 1]
        if (list[i] === 'mười') run += next in DIGITS && next !== 'không' ? '1' : '10'
        else if (list[i] === 'mươi') run += next in DIGITS && next !== 'không' ? '' : '0'
        else if (list[i] === 'trăm') run += next in DIGITS || next === 'mười' || next === 'linh' || next === 'lẻ' ? '' : '00'
        else if (list[i] === 'linh' || list[i] === 'lẻ') run += '0'
        else run += DIGITS[list[i]]
        i++
      }
      parts.push(digits(run))
      hasNumber = true
    } else if (/^(d|dl|hs|tgc|tia|b|c)$/.test(LETTERS[w] ?? w)) {
      parts.push(LETTERS[w] ?? w)
      i++
    } else break
  }
  if (!hasNumber && parts.join(' ') !== 'tia') return null
  return { id: parts.join(' '), end: i }
}

function findRoute(id: string, routes: string[]) {
  const exact = routes.find((r) => routeId(r) === id)
  if (exact) return exact
  // "sáu ba một" for 63-1, "9 4" for 94: only when it can be a single route.
  const joined = routes.filter((r) => routeId(r).replace(/ /g, '') === id.replace(/ /g, ''))
  return new Set(joined).size === 1 ? joined[0] : undefined
}

const VERB = new Set(['lên', 'đi', 'đón', 'bắt', 'chọn'])
const NOUN = new Set(['xe', 'tuyến', 'chuyến', 'buýt', 'bus', 'số'])
const NEGATIVE = new Set(['không', 'chưa', 'đừng', 'khỏi', 'hủy', 'huỷ', 'hổng', 'hông', 'hong'])

/** `asked` is true just after the board asked for the number, when the number alone is an answer. */
export function interpretStationCommand(spoken: string, routes: string[], asked = false): StationCommand | null {
  const list = words(spoken)
  const text = ` ${list.join(' ')} `
  const has = (...phrases: string[]) => phrases.some((p) => text.includes(` ${p} `))

  if (has('bật loa', 'mở loa')) return { kind: 'sound', on: true }
  if (has('tắt loa')) return { kind: 'sound', on: false }

  // Questions first: "bao lâu nữa xe 8 tới" must never count as boarding.
  const asksWhen = has('bao lâu', 'mấy phút', 'khi nào', 'chừng nào', 'bao giờ', 'mấy giờ', 'tới chưa', 'đến chưa', 'sắp tới chưa', 'sắp đến chưa')
  if (asksWhen || has('xe nào', 'xe gì')) {
    for (let i = 0; i < list.length; i++) {
      if (!NOUN.has(list[i]) || NOUN.has(list[i + 1])) continue
      const number = readNumber(list, i + 1)
      if (!number) continue
      const route = findRoute(number.id, routes)
      return route ? { kind: 'eta', route } : { kind: 'not-here', said: number.id }
    }
    return has('xe', 'chuyến') && (asksWhen || has('tới', 'đến')) ? { kind: 'next' } : null
  }

  // "Hủy xe 08", "hủy lên xe số 8", or just "hủy".
  const cancel = list.findIndex((w) => CANCEL.has(w))
  if (cancel !== -1) {
    let at = cancel + 1
    while (VERB.has(list[at]) || NOUN.has(list[at])) at++
    const number = at > cancel + 1 ? readNumber(list, at) : null
    if (number) {
      if (UNITS.has(list[number.end])) return null
      const route = findRoute(number.id, routes)
      return route ? { kind: 'cancel', route } : null
    }
    return cancel <= 2 && list.slice(at).every((w) => POLITE.has(w)) ? { kind: 'cancel' } : null
  }

  for (let i = 0; i < list.length; i++) {
    if (!VERB.has(list[i]) || !NOUN.has(list[i + 1])) continue
    if (list.slice(0, i).some((w) => NEGATIVE.has(w))) return null
    let at = i + 1
    while (NOUN.has(list[at])) at++
    const number = readNumber(list, at)
    if (!number) {
      // Only when that is all they said: "lên xe đi con" is not meant for the board.
      const rest = list.slice(at).filter((w) => !['này', 'nha', 'nhé', 'nhe', 'ạ', 'á'].includes(w))
      if (list[i] === 'lên' && rest.length === 0 && i <= 3) return { kind: 'which' }
      continue
    }
    const after = list.slice(number.end)
    if (UNITS.has(after[0]) || after.some((w) => NEGATIVE.has(w))) return null
    const route = findRoute(number.id, routes)
    if (route) return { kind: 'board', route }
    return list[at - 1] === 'số' || /\d\d/.test(number.id) ? { kind: 'not-here', said: number.id } : null
  }

  if (asked) {
    const from = list.findIndex((w) => !NOUN.has(w) && !['dạ', 'là', 'ừ', 'à', 'ờ', 'tôi', 'mình', 'con', 'em'].includes(w))
    const number = from === -1 ? null : readNumber(list, from)
    if (!number || UNITS.has(list[number.end])) return null
    const route = findRoute(number.id, routes)
    return route ? { kind: 'board', route } : { kind: 'not-here', said: number.id }
  }
  return null
}
