// What the voice guide says and understands, without any browser API: shared with the Android app.

export const SPEECH_RATES = { slow: 0.75, normal: 0.95, fast: 1.25 } as const
export type SpeechRate = keyof typeof SPEECH_RATES
export const SPEECH_RATE_LABEL: Record<SpeechRate, string> = { slow: 'Chậm', normal: 'Vừa', fast: 'Nhanh' }

export const DEFAULT_HELP_MESSAGE =
  'Màn hình có sáu nút lớn và một nút dài ở dưới cùng. Hàng thứ nhất: nút vàng là Lộ trình yêu thích, nút xanh lá là Về nhà. Hàng thứ hai: nút xanh dương là Dẫn đường, nút cam là Xe sắp đến. Hàng thứ ba: nút tím là Trợ giúp, nút đỏ là Gọi người thân. Dưới cùng là nút đen Nói lệnh: nhấn rồi nói, ví dụ: về nhà, xe sắp đến, hoặc tên nơi bạn muốn đến.'

const NUMBER_WORDS: Record<string, number> = {
  một: 1,
  mốt: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  tư: 4,
  năm: 5,
  sáu: 6,
  bảy: 7,
  tám: 8,
  chín: 9,
  mười: 10,
}

export function parseSpokenNumber(text: string): number | null {
  const normalized = text.toLowerCase().normalize('NFC')
  const digit = normalized.match(/\d+/)
  if (digit) return Number(digit[0])
  for (const word of normalized.split(/\s+/)) {
    if (word in NUMBER_WORDS) return NUMBER_WORDS[word]
  }
  return null
}
