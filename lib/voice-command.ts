/** What a spoken sentence on the main screen asks for. */
export type VoiceCommand =
  | { kind: 'home' }
  | { kind: 'arrivals' }
  | { kind: 'favorites' }
  | { kind: 'call' }
  | { kind: 'help' }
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
  if (has('ve nha')) return { kind: 'home' }
  if (has('xe sap den', 'xe nao', 'may phut', 'bao lau', 'xe den')) return { kind: 'arrivals' }
  if (has('yeu thich')) return { kind: 'favorites' }
  if (has('goi', 'nguoi than')) return { kind: 'call' }
  if (has('tro giup', 'huong dan', 'nghe lai', 'giup toi')) return { kind: 'help' }
  if (has('doc nhanh', 'nhanh hon', 'noi nhanh')) return { kind: 'faster' }
  if (has('doc cham', 'cham hon', 'cham lai', 'noi cham')) return { kind: 'slower' }
  // "đi chợ Bến Thành", "dẫn đường đến bệnh viện Chợ Rẫy", "tôi muốn đến sân bay" → the place.
  const place = spoken
    .trim()
    .replace(/^(tôi|mình|em|cho tôi)?\s*(muốn|cần)?\s*(dẫn đường|chỉ đường|tìm đường)?\s*(đi|đến|tới|ra|về)?\s+/i, '')
    .trim()
  return { kind: 'go', place: place || spoken.trim() }
}
