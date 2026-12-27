/** Names of places and streets, compared the way people type and say them. Shared by the importer and the search. */

/** "Đại học Bách Khoa" → "dai hoc bach khoa" */
export function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đð]/g, 'd')
    .replace(/[ĐÐ]/g, 'D')
    .replace(/[æÆ]/g, 'ae')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** `words` begin a search for this kind of place, or are the whole of it: "nhà thờ Tân Định", "rạp phim gần đây". */
export const PLACE_KINDS = {
  pagoda: { label: 'Chùa', words: ['chua', 'tinh xa', 'thien vien', 'tu vien', 'niem phat duong'] },
  church: { label: 'Nhà thờ', words: ['nha tho', 'giao xu', 'giao duong', 'thanh duong', 'hoi thanh', 'nha nguyen'] },
  caodai: { label: 'Thánh thất Cao Đài', words: ['thanh that'] },
  mosque: { label: 'Thánh đường Hồi giáo', words: ['thanh duong hoi giao', 'nha tho hoi giao'] },
  temple: { label: 'Đình, đền, miếu', words: ['dinh', 'den', 'mieu', 'lang'] },
  mall: { label: 'Trung tâm thương mại', words: ['trung tam thuong mai', 'trung tam mua sam', 'mall'] },
  supermarket: { label: 'Siêu thị', words: ['sieu thi'] },
  market: { label: 'Chợ', words: ['cho'] },
  cinema: { label: 'Rạp chiếu phim', words: ['rap chieu phim', 'rap chieu bong', 'rap phim', 'rap', 'xem phim'] },
  theatre: { label: 'Nhà hát, sân khấu', words: ['nha hat', 'san khau'] },
  fun: { label: 'Khu vui chơi', words: ['khu vui choi', 'cong vien nuoc'] },
  park: { label: 'Công viên', words: ['cong vien'] },
  museum: { label: 'Bảo tàng', words: ['bao tang'] },
  sight: { label: 'Điểm tham quan', words: ['diem tham quan', 'khu du lich'] },
  culture: { label: 'Nhà văn hoá', words: ['nha van hoa', 'trung tam van hoa'] },
  library: { label: 'Thư viện', words: ['thu vien'] },
  bookshop: { label: 'Nhà sách', words: ['nha sach'] },
  sport: { label: 'Thể thao', words: ['san van dong', 'nha thi dau', 'ho boi'] },
  hospital: { label: 'Bệnh viện', words: ['benh vien'] },
  clinic: { label: 'Phòng khám', words: ['phong kham', 'tram y te'] },
  university: { label: 'Đại học, cao đẳng', words: ['truong dai hoc', 'dai hoc', 'cao dang', 'hoc vien'] },
  school: { label: 'Trường học', words: ['truong trung hoc pho thong', 'truong trung hoc co so', 'truong tieu hoc', 'truong mam non', 'trung hoc pho thong', 'trung hoc co so', 'tieu hoc', 'truong hoc', 'truong'] },
  office: { label: 'Cơ quan nhà nước', words: ['uy ban nhan dan', 'uy ban', 'toa an'] },
  post: { label: 'Bưu điện', words: ['buu dien'] },
  social: { label: 'Cơ sở xã hội', words: ['mai am'] },
  station: { label: 'Ga tàu', words: ['ga metro', 'ga tau', 'metro', 'ga'] },
  airport: { label: 'Sân bay', words: ['san bay'] },
} as const satisfies Record<string, { label: string; words: string[] }>

export type PlaceKind = keyof typeof PLACE_KINDS

/** Streets named after a date are written in several ways. */
const DATES: [RegExp, string][] = [
  [/\b(3|ba) (thang )?(2|hai)$/, 'ba thang hai'],
  [/\b(30|ba muoi) (thang )?(4|tu)$/, 'ba muoi thang tu'],
  [/\bcach mang thang (8|tam)$/, 'cach mang thang tam'],
  [/\b(2|hai) (thang )?(9|chin)$/, 'hai thang chin'],
  [/\b(19|muoi chin) (thang )?(5|nam)$/, 'muoi chin thang nam'],
  [/\b(26|hai muoi sau) (thang )?(3|ba)$/, 'hai muoi sau thang ba'],
]

/** What a street is looked up by: "Đường Lý Thường Kiệt" and "lý thường kiệt" are one street, and so are "3 Tháng 2" and "Ba Tháng Hai". */
export function streetKey(name: string) {
  let key = normalize(name).replace(/^((duong|pho|dai lo) )+(?=\S)/, '')
  for (const [pattern, full] of DATES) key = key.replace(pattern, full)
  return key
}

/** data/places/places.json: name, kind, latitude, longitude, address, other names. */
export type PlaceRow = [name: string, kind: PlaceKind, lat: number, lng: number, address: string | null, aka: string | null]
/**
 * data/places/streets.json: name, points along it at least 700 m apart (lat, lng, lat, lng…), and the house numbers known.
 * A number that begins with "h" is the mouth of an alley: "h216" for Hẻm 216.
 */
export type StreetRow = [name: string, points: number[], numbers: [number: string, lat: number, lng: number][]]
