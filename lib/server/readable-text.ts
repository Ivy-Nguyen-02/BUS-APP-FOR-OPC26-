// Writes out what the voice cannot read by itself: abbreviations in stop names, units, times, route numbers.

const ABBREVIATIONS: Record<string, string> = {
  'TP.HCM': 'Thành phố Hồ Chí Minh',
  'TPHCM': 'Thành phố Hồ Chí Minh',
  'TP HCM': 'Thành phố Hồ Chí Minh',
  'HCM': 'Hồ Chí Minh',
  'TP': 'Thành phố',
  'ĐHQG': 'Đại học Quốc gia',
  'ĐH': 'Đại học',
  'CĐ': 'Cao đẳng',
  'THCS': 'Trung học cơ sở',
  'THPT': 'Trung học phổ thông',
  'PTTH': 'Phổ thông trung học',
  'TH': 'Tiểu học',
  'UBND': 'Ủy ban nhân dân',
  'UB': 'Ủy ban',
  'KTX': 'Ký túc xá',
  'KCN': 'Khu công nghiệp',
  'KCX': 'Khu chế xuất',
  'KDC': 'Khu dân cư',
  'BX': 'Bến xe',
  'BV': 'Bệnh viện',
  'TNHH': 'Trách nhiệm hữu hạn',
  'CP': 'Cổ phần',
  'BD': 'Bình Dương',
  'GTVT': 'Giao thông vận tải',
  'QL': 'Quốc lộ',
  'ĐT': 'Đường tỉnh',
  'ĐL': 'Đại lộ',
  'PCCC': 'Phòng cháy chữa cháy',
  'VLXD': 'Vật liệu xây dựng',
  'TTTM': 'Trung tâm thương mại',
  'TT': 'Trung tâm',
  'SVĐ': 'Sân vận động',
  'CLB': 'Câu lạc bộ',
  'ĐTDĐ': 'Điện thoại di động',
  'CSND': 'Cảnh sát nhân dân',
  'VKSND': 'Viện kiểm sát nhân dân',
  'CNTT': 'Công nghệ thông tin',
  'TDTT': 'Thể dục thể thao',
  'GDTX': 'Giáo dục thường xuyên',
  'HTX': 'Hợp tác xã',
  'CMT8': 'Cách mạng tháng Tám',
  'CMT': 'Cách mạng tháng',
  'DT': 'Đường tỉnh',
  'TL': 'Tỉnh lộ',
  'HL': 'Hương lộ',
  'QLN': 'Quốc lộ N',
  'XLHN': 'Xa lộ Hà Nội',
  'TDM': 'Thủ Dầu Một',
  'PVĐ': 'Phạm Văn Đồng',
  'CĐKT': 'Cao đẳng Kỹ thuật',
  'CTCP': 'Công ty cổ phần',
  'Cty': 'Công ty',
  'cty': 'công ty',
  'TM': 'Thương mại',
  'KDL': 'Khu du lịch',
  'VP': 'Văn phòng',
  'CS': 'Cơ sở',
  'ĐM': 'Đầu mối',
  'ĐD': 'Đối diện',
  'dd': 'đối diện',
  'nd': 'nối dài',
  'gdtx': 'giáo dục thường xuyên',
  'tnhh': 'trách nhiệm hữu hạn',
  'Ql': 'Quốc lộ',
  'SG': 'Sài Gòn',
  'NTL': 'Nghĩa trang liệt sĩ',
  'II': 'hai',
  'III': 'ba',
}

/** Names and foreign words the voice garbles, written the way they are said here. Tried by letting a speech recogniser listen. */
const SAID_AS: Record<string, string> = {
  micro: 'míc rô',
  smartbus: 'Sờ mát bớt',
  metro: 'mê trô',
  plaza: 'Pla da',
  becamex: 'Bê ca mếch',
  samsung: 'Sam sung',
  gateway: 'Ghết quây',
  coopmart: 'Cúp mát',
  'co.opmart': 'Cúp mát',
  'co.op mart': 'Cúp mát',
  mart: 'mát',
  hutech: 'Hu tếch',
  pasteur: 'Pát tơ',
  yersin: 'Y éc xanh',
  calmette: 'Can mét',
  mega: 'Mê ga',
  market: 'Mác kẹt',
  cocacola: 'Cô ca cô la',
  vinhomes: 'Vin hom',
  vincom: 'Vin com',
  city: 'xi ti',
  newcity: 'Niu xi ti',
  lotte: 'Lót tê',
  aeon: 'I on',
  'big c': 'Bích xi',
  saigon: 'Sài Gòn',
  garden: 'Ga đần',
  gardens: 'Ga đần',
  park: 'Pác',
  hikari: 'Hi ca ri',
  landmark: 'Lan mác',
  petrolimex: 'Pê trô li mếch',
  bitis: 'Bi tít',
  cafe: 'cà phê',
  'café': 'cà phê',
  vsip: 'Vi síp',
  rmit: 'Rờ mít',
  sora: 'So ra',
}

const LETTERS: Record<string, string> = {
  A: 'a', B: 'bê', C: 'xê', D: 'dê', Đ: 'đê', E: 'e', F: 'ép', G: 'gờ', H: 'hát', I: 'i', K: 'ca', L: 'lờ', M: 'mờ',
  N: 'nờ', O: 'o', P: 'pê', Q: 'quy', R: 'rờ', S: 'ét', T: 'tê', U: 'u', V: 'vê', X: 'ích', Y: 'y', Z: 'dét', J: 'gi', W: 'vê kép',
}
const spell = (letters: string) => [...letters].map((c) => LETTERS[c] ?? c).join(' ')

const escaped = (s: string) => s.replace(/[.]/g, '\\.')
const ABBREVIATION = new RegExp(
  `(?<![\\p{L}\\d])(${Object.keys(ABBREVIATIONS).sort((a, b) => b.length - a.length).map(escaped).join('|')})(?![\\p{L}])`,
  'gu',
)

const FOREIGN = new RegExp(`(?<![\\p{L}\\d])(${Object.keys(SAID_AS).sort((a, b) => b.length - a.length).map(escaped).join('|')})(?!\\p{L})`, 'giu')

export function toReadableText(text: string) {
  return (
    text
      .normalize('NFC')
      .replace(/\b(?:TP|Tp)\.\s*(?=\p{L})/gu, 'TP ')
      .replace(/(?<![\p{L}\d])TT\.\s*(?=\p{Lu})/gu, 'Thị trấn ')
      .replace(/(?<![\p{L}\d])P\.\s*(?=\p{Lu})/gu, 'Phường ')
      .replace(/(?<![\p{L}\d])Q\.\s*(?=[\p{Lu}\d])/gu, 'Quận ')
      // A number plate, 51B-863.07: digit by digit.
      .replace(/\b(\d{2})([A-Z]{1,2})-?(\d{3})\.?(\d{2})\b/g, (_, area, letters, a, b) => `${area} ${spell(letters)}, ${[...(a + b)].join(' ')}`)
      // Route 08 is "xe số tám" to everyone here.
      .replace(/(?<!\p{L})(số|xe|tuyến) 0+(\d)(?!\d)/giu, '$1 $2')
      .replace(/(?<!\p{L})(ngã) 4(?!\d)/giu, '$1 tư')
      // Streets and places named after a day: đường 3/2 is "ba tháng hai".
      .replace(/(?<=(?<!\p{L})(?:đường|viện|buýt|ngã tư|kênh|ninh -) )(3|30|19)\/([245])(?![\d/\p{L}])/giu, '$1 tháng $2')
      .replace(/(?<!\p{L})Đ\/d(?!\p{L})/giu, 'đối diện')
      .replace(/(?<!\p{L})Km\s*(\d+)/gu, 'ki lô mét $1')
      .replace(/(\d+)\s*bis\b/giu, '$1 bít')
      .replace(FOREIGN, (found, _, at: number, all: string) => SAID_AS[found.toLowerCase()] + (/\d/.test(all[at + found.length] ?? '') ? ' ' : ''))
      .replace(/(?<!\p{L})Khu DL(?!\p{L})/gu, 'Khu du lịch')
      .replace(ABBREVIATION, (found) => `${ABBREVIATIONS[found]} `)
      .replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1')
      .replace(/\b(\d{1,2})(?:h|:)00\b/g, '$1 giờ')
      .replace(/\b(\d{1,2})(?:h|:)(\d{2})\b/g, '$1 giờ $2')
      .replace(/\b(\d+)\s*[-–]\s*(\d+)(?=\s*(?:phút|giờ|km|m|mét|đồng)(?!\p{L}))/gu, '$1 đến $2')
      // Route 63-1 and house 12/5.
      .replace(/\b(\d+)-(\d+)\b/g, '$1 gạch $2')
      // House 268/12/3.
      .replace(/(?<=\d\p{Lu}?)\/(?=\d)/gu, ' trên ')
      .replace(/(\d)\s*km\/h(?!\p{L})/gu, '$1 ki lô mét trên giờ')
      .replace(/(\d)\s*km(?!\p{L})/gu, '$1 ki lô mét')
      .replace(/(\d)\s*m(?!\p{L})/gu, '$1 mét')
      // Letters without a vowel cannot be a word: FPT, WTC. Neither can these few.
      .replace(/(?<!\p{L})([BCDĐFGHJKLMNPQRSTVWXZ]{2,5}|ACB|BIDV|AH)(?!\p{L})/gu, (letters) => `${spell(letters)} `)
      // Letters next to a digit: Khu A2, đường D9, lô C7.
      .replace(/(?<!\p{L})(\p{Lu})(\d+)\b/gu, (_, letter, n) => `${spell(letter)} ${n}`)
      .replace(/\s*(?:->|→|·)\s*/g, ', ')
      .replace(/\s+[-–]\s*|\s*[-–]\s+/g, ', ')
      .replace(/\s*[()>_]+\s*/g, ', ')
      .replace(/\s*&\s*/g, ' và ')
      .replace(/\s+/g, ' ')
      .replace(/\s+([.,!?:])/g, '$1')
      .replace(/,(?:\s*,)+/g, ',')
      .replace(/,\s*(?=[.!?:]|$)|^,\s*/g, '')
      .trim()
  )
}
