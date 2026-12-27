import { parseSpokenNumber } from './speech-text'

/** What a spoken sentence on the main screen asks for. */
export type VoiceCommand =
  | { kind: 'home' }
  | { kind: 'set-home' }
  | { kind: 'arrivals' }
  | { kind: 'favorites' }
  | { kind: 'call' }
  | { kind: 'help' }
  | { kind: 'repeat' }
  | { kind: 'time' }
  | { kind: 'thanks' }
  | { kind: 'quiet' }
  | { kind: 'faster' }
  | { kind: 'slower' }
  /** Anything else is taken as the name of a place to go to. */
  | { kind: 'go'; place: string }

function plain(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function interpretCommand(spoken: string): VoiceCommand | null {
  const text = plain(spoken)
  if (!text) return null
  const has = (...phrases: string[]) => phrases.some((p) => ` ${text} `.includes(` ${p} `))
  if (/^(da |thoi )?(cam on|cam on (ban|nhe|nha|nhieu)|cam on ban (nhe|nha|nhieu))$/.test(text)) return { kind: 'thanks' }
  if (/^(dung|dung lai|dung noi( nua)?|im|im di|im lang|khoan|khoan da|nghe roi|biet roi|hieu roi|thoi|thoi duoc roi|duoc roi|ngung|khong can nua)$/.test(text)) return { kind: 'quiet' }
  if (has('may gio') && !has('xe', 'chuyen')) return { kind: 'time' }
  if (has('nghe lai', 'noi lai', 'nhac lai', 'lap lai')) return { kind: 'repeat' }
  if (has('doi nha', 'doi dia chi nha', 'doi cho ve nha', 'luu nha', 'luu dia chi nha')) return { kind: 'set-home' }
  if (has('ve nha')) return { kind: 'home' }
  if (has('xe sap den', 'xe nao', 'may phut', 'bao lau', 'xe den', 'co xe', 'may gio')) return { kind: 'arrivals' }
  if (has('yeu thich')) return { kind: 'favorites' }
  if (has('goi', 'nguoi than')) return { kind: 'call' }
  if (has('tro giup', 'huong dan', 'giup toi', 'giup minh', 'lam sao', 'nut nao')) return { kind: 'help' }
  if (has('doc nhanh', 'nhanh hon', 'noi nhanh')) return { kind: 'faster' }
  if (has('doc cham', 'cham hon', 'cham lai', 'noi cham')) return { kind: 'slower' }
  // "đi chợ Bến Thành", "dẫn đường đến bệnh viện Chợ Rẫy", "tôi muốn đến sân bay" → the place.
  const place = spoken
    .trim()
    .replace(/^(cho\s+)?(tôi|mình|em)?\s*(muốn|cần)?\s*(dẫn đường|chỉ đường|tìm đường)?\s*(đi|đến|tới|ra|về)?\s+/i, '')
    .trim()
  return { kind: 'go', place: place || spoken.trim() }
}

/** What was heard with the microphone always on. */
export type HeardCommand =
  | Exclude<VoiceCommand, { kind: 'go' }>
  | { kind: 'back' }
  /** `sure` is false when it may have been said to somebody else: then only a place that is found counts. */
  | { kind: 'go'; place: string; sure: boolean }

const ASKS_THE_WAY = /^(?:(?:dạ|à|ờ|ừ|hãy)\s+)*(?:(?:cho\s+)?(?:tôi|mình|em|con|cháu)\s+(?:muốn|cần)\s+(?:đi|đến|tới|ra)|cho\s+(?:tôi|mình|em|con|cháu)\s+(?:đi|đến|tới|ra)|(?:dẫn|chỉ|tìm)\s+đường)\s+\S/u
const MENTIONS_A_PLACE = /^(?:đi|đến|tới)\s+\S+\s+\S/u

/** Answers and fillers that name no place, even right after the app asked for one. */
const NO_PLACE = new Set('khong da vang u um uh a alo lo o oi co roi ok oke duoc dau ca gi het di den toi chua biet nhe nha thoi cai nay do kia cu noi ban minh muon nghe huy bo qua'.split(' '))
/** "Đừng gọi người thân", "hôm qua tôi gọi người nhà rồi". */
const NO_CALL = /\b(khong|dung|khoi|chua|hom qua|luc nay|vua|roi)\b/

/**
 * The same commands, for a microphone that also hears people nearby and the street. Long sentences, and words that only
 * happen to be in a sentence, are left alone. `asked` is true just after the app asked where to go: then a name alone will do.
 */
export function interpretHeard(spoken: string, asked: boolean): HeardCommand | null {
  const text = plain(spoken)
  const words = text.split(' ').length
  if (!text || words > 14) return null
  if (/^(quay lai|tro lai|tro ve|(quay |tro )?(ve )?man hinh chinh|ket thuc chuyen)( di| nhe| nha)?$/.test(text)) return { kind: 'back' }
  const command = interpretCommand(spoken)
  if (!command) return null
  switch (command.kind) {
    case 'go': {
      const said = spoken.normalize('NFC').toLowerCase().trim()
      if (text.split(' ').every((word) => NO_PLACE.has(word))) return null
      const sure = asked || ASKS_THE_WAY.test(said)
      if (!sure && !MENTIONS_A_PLACE.test(said)) return null
      return { kind: 'go', place: command.place.replace(/\s+(nhé|nha|nhe|ạ|với|giúp mình|giúp tôi)[.!]?$/iu, ''), sure }
    }
    case 'home':
      return words <= 4 || /^(cho|dan duong|chi duong|tim duong|toi muon|minh muon) /.test(text) ? command : null
    case 'call':
      return words <= 8 && /\bgoi\b.*\b(nguoi than|nguoi nha)\b/.test(text) && !NO_CALL.test(text) ? command : null
    case 'thanks':
      return asked || /smart/.test(text) ? command : null
    case 'arrivals':
      return words <= 9 ? command : null
    default:
      return words <= 6 ? command : null
  }
}

/** What the rider may say while a bus is being followed. */
export type GuideCommand = 'board' | 'cancel' | 'not-boarded' | 'got-off' | 'status' | 'way' | 'help-ask' | 'help-cancel' | 'close-pass'

const HELP = / (?:(?:nhờ|nhắn|báo|gọi|kêu) (?:(?:bác|chú|anh|cô|chị) )?(?:tài xế|nhân viên)|(?:cần|xin|nhờ) (?:người )?(?:hỗ trợ|giúp đỡ|giúp lên xe|đỡ lên xe)) /u
const NO_HELP = / (?:hủy|huỷ|khỏi|không cần|thôi) (?:(?:yêu cầu|nhờ|cần) )?(?:hỗ trợ|giúp đỡ|tài xế|nhân viên) /u
const ASKS_WHERE_TO_WALK = / (?:(?:đi|rẽ|quẹo) (?:đường|hướng|lối|bên|phía) nào|(?:rẽ|quẹo) (?:trái|phải) hay|(?:giờ|rồi) đi đâu|(?:bị|đi) lạc|lạc đường|(?:đến|tới) trạm chưa|đi (?:sao|thế nào|làm sao|như thế nào)|(?:trạm|đường)(?: xe| xe buýt)? ở (?:đâu|chỗ nào)|còn (?:bao xa|xa không|(?:mấy|bao nhiêu) mét)|chỉ (?:lại )?đường(?: lại| đi| nhé| nha| cho (?:tôi|mình|em|con|cháu))* $)/u

type GuideState = {
  /** At the stop or on foot to it. */
  atStop: boolean
  route: string
  /** A bus is awaited; `boarded` once the rider said they take it. */
  waiting: boolean
  boarded: boolean
  /** The bus has left and the rider may still say they are not on it. */
  canGoBack: boolean
  ridingReal: boolean
  passOpen: boolean
}

/** The buttons of the guide, by voice. Only short sentences that say just this: people at a stop talk about buses too. */
export function interpretGuideCommand(spoken: string, state: GuideState): GuideCommand | null {
  const said = ` ${spoken.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  if (state.passOpen && / (?:đóng|tắt|xong) /.test(said) && said.trim().split(' ').length <= 5) return 'close-pass'
  // Before the boarding itself: "huỷ hỗ trợ" does not call off the bus.
  if (state.atStop && said.trim().split(' ').length <= 9) {
    if (NO_HELP.test(said)) return 'help-cancel'
    if (HELP.test(said)) return 'help-ask'
    if (ASKS_WHERE_TO_WALK.test(said)) return 'way'
  }
  // A number, if one is said, must be this bus's.
  const number = (t: string) => (t.match(/\d+/g) ?? []).map(Number).join('-')
  const sameRoute = !/\p{N}/u.test(said) || number(said) === number(state.route)
  if (state.waiting && !state.boarded && /^ (?:(?:dạ|tôi|mình|em|con|cháu|cho|sẽ|muốn) )*(?:lên xe|xác nhận)(?: này| lên xe| nhé| nha| số| \p{N}+)* $/u.test(said) && sameRoute) return 'board'
  if (state.waiting && state.boarded && /^ (?:(?:tôi|mình|em|con|cháu) )?(?:hủy|huỷ|không lên|chưa lên)(?: xe| lên xe| nữa| này| đi| nhé)* $/u.test(said)) return 'cancel'
  if (state.canGoBack && /^ (?:(?:tôi|mình|em|con|cháu) )?(?:chưa|không) (?:kịp )?lên(?: được)?(?: xe)? $/u.test(said)) return 'not-boarded'
  if (state.ridingReal && /^ (?:(?:tôi|mình|em|con|cháu) )?(?:đã )?xuống xe(?: rồi)? $/u.test(said)) return 'got-off'
  if (interpretHeard(spoken, false)?.kind === 'arrivals' || /(?:mấy|bao nhiêu) trạm|tới đâu|đến đâu/.test(said)) return 'status'
  return null
}

/** Which item of a numbered list was named: "số 2", "hai", or its own name. 'unknown' for a number that is not on it. */
export function interpretChoice(spoken: string, names: string[]): number | 'unknown' | null {
  const plainWords = (t: string) => ` ${t.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  const said = plainWords(spoken)
  const words = said.trim().split(' ').length
  // The longest name that was said: "Đại học Bách Khoa cổng sau" also contains "Đại học Bách Khoa".
  const lengths = names.map((name) => (said.includes(plainWords(name)) ? name.length : 0))
  const longest = Math.max(0, ...lengths)
  if (longest > 0 && words <= 12) return lengths.indexOf(longest)
  // A longer sentence is not an answer.
  if (words > 6) return null
  if (/ (?:đầu tiên|thứ nhất|gần nhất) /.test(said)) return 0
  if (/ (?:cuối cùng|sau cùng|chót) /.test(said)) return names.length - 1
  // "Ngã tư" is a place, not a number.
  const n = parseSpokenNumber(said.replace(/ ngã (?:ba|tư|năm|sáu|bảy) /g, ' ').trim())
  if (n && words <= 4 && n <= names.length) return n - 1
  return n && words <= 2 ? 'unknown' : null
}

/** What riders are likely to say, for recognisers that can be told beforehand. */
export const EXPECTED_PHRASES = [
  'về nhà', 'dẫn đường', 'chỉ đường', 'xe sắp đến', 'yêu thích', 'trợ giúp', 'gọi người thân', 'quay lại', 'nói lại', 'dừng lại',
  'lên xe', 'huỷ xe', 'tôi chưa lên xe', 'tôi đã xuống xe', 'bao lâu nữa có xe', 'còn mấy trạm', 'đi đường nào', 'nhờ tài xế giúp', 'đóng mã',
  'số một', 'số hai', 'số ba', 'số bốn', 'số năm', 'đọc nhanh hơn', 'đọc chậm lại',
  'tôi muốn đi', 'đi chợ Bến Thành', 'bệnh viện Chợ Rẫy', 'Đại học Bách Khoa', 'bến xe Miền Đông', 'bến xe Miền Tây', 'sân bay Tân Sơn Nhất',
]
