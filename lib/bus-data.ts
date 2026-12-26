import { ROUTE_SEGMENTS, STOP_COORDS } from './route-08-geometry'

export type LatLng = [number, number]

// Bus lines are drawn in our own colours: the ones that come with the city data include white, grey and orange,
// which disappear among the streets of the map.
export const MAP_COLORS = {
  /** Lượt đi, on every map. */
  outbound: '#1d4ed8',
  /** Lượt về, on every map. */
  inbound: '#008c45',
  passenger: '#16a34a',
  driver: '#1d4ed8',
  passed: '#9ca3af',
  free: '#16a34a',
  busy: '#eab308',
  jam: '#dc2626',
} as const

/** Line colour of one direction of a route: 0 is lượt đi, 1 is lượt về. */
export const directionColor = (direction: number) => (direction === 1 ? MAP_COLORS.inbound : MAP_COLORS.outbound)

export const ROUTE_08_STOPS = [
  { id: 'bx-q8', name: 'Bến xe Quận 8' },
  { id: 'bach-khoa', name: 'ĐH Bách Khoa' },
  { id: 'bay-hien', name: 'Ngã tư Bảy Hiền' },
  { id: 'hoang-van-thu', name: 'Công viên Hoàng Văn Thụ' },
  { id: 'phu-nhuan', name: 'Ngã tư Phú Nhuận' },
  { id: 'hang-xanh', name: 'Ngã tư Hàng Xanh' },
  { id: 'thu-duc', name: 'Ngã tư Thủ Đức' },
  { id: 'dhqg', name: 'ĐH Quốc gia' },
].map((stop, index) => ({ ...stop, position: STOP_COORDS[index] as LatLng }))

export const ROUTE_08_SEGMENTS = ROUTE_SEGMENTS as LatLng[][]
export const SEGMENTS_PER_LEG = 3

export type BusRoute = {
  number: string
  name: string
  hours: string
  frequency: string
  fare: string
  operator: string
  /** Line color on the map, "#rrggbb". */
  color?: string
}

// The route list itself is stored in the database (seeded from lib/db/seed.ts); see lib/server/routes.ts.

export const USER_LOCATION: LatLng = [10.7712, 106.6589]

export type NearbyStop = {
  /** Stop id in data/bus/stops.csv; the routes calling there come from the database. */
  id: string
  name: string
  street: string
  distance: string
  position: LatLng
  /** Shown until a station camera reports a real count. */
  waiting: number
}

// Stops around USER_LOCATION. Names, addresses and positions as in data/bus/stops.csv.
export const NEARBY_STOPS: NearbyStop[] = [
  { id: 'bach-khoa', name: 'ĐH Bách Khoa', street: '268 Lý Thường Kiệt', distance: '200 m', position: [10.7726, 106.6577], waiting: 12 },
  { id: 'trung-vuong', name: 'Bệnh viện Trưng Vương', street: 'Lý Thường Kiệt', distance: '180 m', position: [10.76965, 106.65852], waiting: 8 },
  { id: 'phu-tho', name: 'Nhà thi đấu Phú Thọ', street: '260 Lý Thường Kiệt', distance: '430 m', position: [10.76737, 106.65907], waiting: 5 },
]

export type GuideStep = { kind: 'walk' | 'bus' | 'transfer' | 'arrive'; text: string }

export type Trip = {
  id: number
  name: string
  destination: string
  route: string
  /** Stop where the rider boards; used to ask the driver for boarding help. */
  fromStopId: string
  duration: string
  steps: GuideStep[]
  /** The buses to ride, in order, so the voice guide can follow each one live. */
  legs?: TripLeg[]
}

export type TripLeg = {
  route: string
  /** 0 is lượt đi, 1 is lượt về, as in data/bus/routes/<route>.json. */
  direction: number
  fromStopId: string
  fromStopName: string
  /** Missing when the rider only asked to be told when the bus arrives. */
  toStopId?: string
  toStopName?: string
}

// Every trip below follows a real route in data/bus/: the boarding stop is on the direction named,
// and the stop counts are counted from the route's stop list. Durations are the ride at the route's
// timetabled pace (route 08: about 100 minutes for 37 km) plus the walk, rounded to 5 minutes. Check them again when the data changes.
// Stops used: bach-khoa (268 Lý Thường Kiệt, towards ĐH Quốc gia), dai-hoc-bach-khoa (239 Lý Thường Kiệt,
// the opposite side, towards Quận 8) and benh-vien-trung-vuong-2 (531 Tô Hiến Thành).
export const FAVORITE_TRIPS: Trip[] = [
  {
    id: 1,
    name: 'Đến trường',
    destination: 'ĐH Quốc gia',
    route: '08',
    fromStopId: 'bach-khoa',
    duration: '1 giờ 5 phút',
    steps: [
      { kind: 'walk', text: 'Đi bộ 200 mét đến trạm Đại học Bách Khoa, số 268 Lý Thường Kiệt.' },
      { kind: 'bus', text: 'Đón xe buýt số 08 hướng Đại học Quốc gia, đi 52 trạm.' },
      { kind: 'arrive', text: 'Xuống tại trạm Bến xe buýt Khu A, đường Nguyễn Hiền, trong Đại học Quốc gia.' },
    ],
    legs: [{ route: '08', direction: 0, fromStopId: 'bach-khoa', fromStopName: 'Đại học Bách Khoa', toStopId: 'ben-xe-buyt-khu-a-duong-nguyen-hien', toStopName: 'Bến xe buýt Khu A' }],
  },
  {
    id: 2,
    name: 'Đi chợ Bến Thành',
    destination: 'Chợ Bến Thành',
    route: '38',
    fromStopId: 'benh-vien-trung-vuong-2',
    duration: '30 phút',
    steps: [
      { kind: 'walk', text: 'Đi bộ 30 mét đến trạm Bệnh viện Trưng Vương, số 531 Tô Hiến Thành.' },
      { kind: 'bus', text: 'Đón xe buýt số 38 hướng Khu dân cư Tân Quy, đi 26 trạm.' },
      { kind: 'arrive', text: 'Xuống tại Trạm trung chuyển trên đường Hàm Nghi, đi bộ khoảng 350 mét đến chợ Bến Thành.' },
    ],
    legs: [{ route: '38', direction: 1, fromStopId: 'benh-vien-trung-vuong-2', fromStopName: 'Bệnh viện Trưng Vương', toStopId: 'tram-trung-chuyen-ham-nghi-14', toStopName: 'Trạm trung chuyển Hàm Nghi' }],
  },
  {
    id: 3,
    name: 'Đến bệnh viện Chợ Rẫy',
    destination: 'Bệnh viện Chợ Rẫy',
    route: '08',
    fromStopId: 'dai-hoc-bach-khoa',
    duration: '10 phút',
    steps: [
      { kind: 'walk', text: 'Đi bộ 120 mét đến trạm Đại học Bách Khoa cổng trước, số 239 Lý Thường Kiệt.' },
      { kind: 'bus', text: 'Đón xe buýt số 08 hướng Bến xe buýt Quận 8, đi 6 trạm.' },
      { kind: 'arrive', text: 'Xuống tại trạm Bệnh viện Chợ Rẫy.' },
    ],
    legs: [{ route: '08', direction: 1, fromStopId: 'dai-hoc-bach-khoa', fromStopName: 'Đại học Bách Khoa cổng trước', toStopId: 'benh-vien-cho-ray-2', toStopName: 'Bệnh viện Chợ Rẫy' }],
  },
]

export const HOME_TRIP: Trip = {
  id: 0,
  name: 'Về nhà',
  destination: 'Nhà – Bến xe Quận 8',
  route: '08',
  fromStopId: 'dai-hoc-bach-khoa',
  duration: '15 phút',
  steps: [
    { kind: 'walk', text: 'Đi bộ 120 mét đến trạm Đại học Bách Khoa cổng trước, số 239 Lý Thường Kiệt.' },
    { kind: 'bus', text: 'Đón xe buýt số 08 hướng Bến xe buýt Quận 8, đi 12 trạm.' },
    { kind: 'arrive', text: 'Xuống tại trạm cuối, Bến xe buýt Quận 8.' },
  ],
  legs: [{ route: '08', direction: 1, fromStopId: 'dai-hoc-bach-khoa', fromStopName: 'Đại học Bách Khoa cổng trước', toStopId: 'bx-q8', toStopName: 'Bến xe buýt Quận 8' }],
}

const KNOWN_PLACES: { keywords: string[]; trip: Omit<Trip, 'id'> }[] = [
  // Only names of these very places: "bệnh viện" or "nhà" alone would send a rider to the wrong one.
  { keywords: ['chợ rẫy', 'cho ray'], trip: FAVORITE_TRIPS[2] },
  { keywords: ['quận 8', 'quan 8', 'về nhà'], trip: HOME_TRIP },
  { keywords: ['bến thành', 'ben thanh', 'hàm nghi'], trip: FAVORITE_TRIPS[1] },
  { keywords: ['quốc gia', 'làng đại học', 'khu a'], trip: FAVORITE_TRIPS[0] },
  {
    keywords: ['hàng xanh'],
    trip: {
      name: 'Đến Hàng Xanh',
      destination: 'Ngã ba Hàng Xanh',
      route: '08',
      fromStopId: 'bach-khoa',
      duration: '25 phút',
      steps: [
        { kind: 'walk', text: 'Đi bộ 200 mét đến trạm Đại học Bách Khoa, số 268 Lý Thường Kiệt.' },
        { kind: 'bus', text: 'Đón xe buýt số 08 hướng Đại học Quốc gia, đi 27 trạm.' },
        { kind: 'arrive', text: 'Xuống tại trạm Ngã ba Hàng Xanh.' },
      ],
      legs: [{ route: '08', direction: 0, fromStopId: 'bach-khoa', fromStopName: 'Đại học Bách Khoa', toStopId: 'hang-xanh', toStopName: 'Ngã ba Hàng Xanh' }],
    },
  },
  {
    keywords: ['miền đông'],
    trip: {
      name: 'Đến Bến xe Miền Đông',
      destination: 'Bến xe Miền Đông',
      route: '08',
      fromStopId: 'bach-khoa',
      duration: '30 phút',
      steps: [
        { kind: 'walk', text: 'Đi bộ 200 mét đến trạm Đại học Bách Khoa, số 268 Lý Thường Kiệt.' },
        { kind: 'bus', text: 'Đón xe buýt số 08 hướng Đại học Quốc gia, đi 29 trạm. Không cần chuyển tuyến.' },
        { kind: 'arrive', text: 'Xuống tại trạm Cổng ra Bến xe Miền Đông.' },
      ],
      legs: [{ route: '08', direction: 0, fromStopId: 'bach-khoa', fromStopName: 'Đại học Bách Khoa', toStopId: 'cong-ra-ben-xe-mien-dong-3', toStopName: 'Cổng ra Bến xe Miền Đông' }],
    },
  },
]

/** Places the voice guide knows a real route to, for telling the rider what they can ask for. */
export const KNOWN_DESTINATIONS = ['Đại học Quốc gia', 'chợ Bến Thành', 'bệnh viện Chợ Rẫy', 'Hàng Xanh', 'Bến xe Miền Đông', 'Bến xe Quận 8']

/** The trip to a place the guide knows, or null: it never makes up a route. */
export function findTripForPlace(spoken: string): Trip | null {
  const text = spoken.toLowerCase()
  const match = KNOWN_PLACES.find((place) => place.keywords.some((k) => text.includes(k)))
  return match ? { ...match.trip, id: -1 } : null
}
