import { ROUTE_SEGMENTS, STOP_COORDS } from './route-08-geometry'

export type LatLng = [number, number]

export const MAP_COLORS = {
  passenger: '#16a34a',
  driver: '#1d4ed8',
  passed: '#9ca3af',
  free: '#16a34a',
  busy: '#eab308',
  jam: '#dc2626',
} as const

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
  id: string
  name: string
  street: string
  distance: string
  position: LatLng
  waiting: number
  arrivals: { route: string; minutes: number; crowd: 'Vắng' | 'Vừa' | 'Đông' }[]
}

export const NEARBY_STOPS: NearbyStop[] = [
  {
    id: 'bach-khoa',
    name: 'ĐH Bách Khoa',
    street: '268 Lý Thường Kiệt',
    distance: '120 m',
    position: [10.77254, 106.65765],
    waiting: 12,
    arrivals: [
      { route: '08', minutes: 3, crowd: 'Vừa' },
      { route: '10', minutes: 7, crowd: 'Vắng' },
      { route: '56', minutes: 12, crowd: 'Đông' },
    ],
  },
  {
    id: 'phu-tho',
    name: 'Nhà thi đấu Phú Thọ',
    street: '1 Lữ Gia',
    distance: '350 m',
    position: [10.7676, 106.6587],
    waiting: 5,
    arrivals: [
      { route: '08', minutes: 5, crowd: 'Vắng' },
      { route: '38', minutes: 9, crowd: 'Vừa' },
    ],
  },
  {
    id: 'trung-vuong',
    name: 'Bệnh viện Trưng Vương',
    street: '266 Lý Thường Kiệt',
    distance: '480 m',
    position: [10.7745, 106.6604],
    waiting: 8,
    arrivals: [
      { route: '93', minutes: 4, crowd: 'Đông' },
      { route: '150', minutes: 11, crowd: 'Vừa' },
    ],
  },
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
}

export const FAVORITE_TRIPS: Trip[] = [
  {
    id: 1,
    name: 'Đến trường',
    destination: 'ĐH Quốc gia',
    route: '08',
    fromStopId: 'bach-khoa',
    duration: '55 phút',
    steps: [
      { kind: 'walk', text: 'Đi bộ 120 mét đến trạm ĐH Bách Khoa.' },
      { kind: 'bus', text: 'Đón xe buýt số 08, đi 6 trạm.' },
      { kind: 'arrive', text: 'Xuống tại trạm ĐH Quốc gia.' },
    ],
  },
  {
    id: 2,
    name: 'Đi chợ Bến Thành',
    destination: 'Chợ Bến Thành',
    route: '93',
    fromStopId: 'trung-vuong',
    duration: '30 phút',
    steps: [
      { kind: 'walk', text: 'Đi bộ 480 mét đến trạm Bệnh viện Trưng Vương.' },
      { kind: 'bus', text: 'Đón xe buýt số 93, đi 9 trạm.' },
      { kind: 'arrive', text: 'Xuống tại trạm Chợ Bến Thành.' },
    ],
  },
  {
    id: 3,
    name: 'Đến bệnh viện Chợ Rẫy',
    destination: 'Bệnh viện Chợ Rẫy',
    route: '56',
    fromStopId: 'bach-khoa',
    duration: '20 phút',
    steps: [
      { kind: 'walk', text: 'Đi bộ 120 mét đến trạm ĐH Bách Khoa.' },
      { kind: 'bus', text: 'Đón xe buýt số 56, đi 5 trạm.' },
      { kind: 'arrive', text: 'Xuống tại trạm Bệnh viện Chợ Rẫy.' },
    ],
  },
]

export const HOME_TRIP: Trip = {
  id: 0,
  name: 'Về nhà',
  destination: 'Nhà – Bến xe Quận 8',
  route: '08',
  fromStopId: 'phu-tho',
  duration: '25 phút',
  steps: [
    { kind: 'walk', text: 'Đi bộ 350 mét đến trạm Nhà thi đấu Phú Thọ.' },
    { kind: 'bus', text: 'Đón xe buýt số 08 hướng Bến xe Quận 8. Xe đến sau 5 phút.' },
    { kind: 'arrive', text: 'Xuống tại trạm cuối Bến xe Quận 8, đi bộ 200 mét về nhà.' },
  ],
}

const KNOWN_PLACES: { keywords: string[]; trip: Omit<Trip, 'id'> }[] = [
  // Checked first: "chợ rẫy" also contains the generic keyword "chợ" used for Bến Thành below.
  {
    keywords: ['chợ rẫy', 'cho ray', 'bệnh viện'],
    trip: FAVORITE_TRIPS[2],
  },
  {
    keywords: ['bến thành', 'ben thanh', 'chợ'],
    trip: FAVORITE_TRIPS[1],
  },
  {
    keywords: ['quốc gia', 'làng đại học', 'thủ đức'],
    trip: FAVORITE_TRIPS[0],
  },
  {
    keywords: ['miền đông', 'hàng xanh'],
    trip: {
      name: 'Đến Bến xe Miền Đông',
      destination: 'Bến xe Miền Đông',
      route: '08',
      fromStopId: 'bach-khoa',
      duration: '40 phút',
      steps: [
        { kind: 'walk', text: 'Đi bộ 120 mét đến trạm ĐH Bách Khoa.' },
        { kind: 'bus', text: 'Đón xe buýt số 08, xuống tại Ngã tư Hàng Xanh.' },
        { kind: 'transfer', text: 'Đổi sang xe buýt số 19, đi 2 trạm.' },
        { kind: 'arrive', text: 'Xuống tại trạm Bến xe Miền Đông.' },
      ],
    },
  },
]

export function findTripForPlace(spoken: string): Trip {
  const text = spoken.toLowerCase()
  const match = KNOWN_PLACES.find((place) => place.keywords.some((k) => text.includes(k)))
  if (match) return { id: -1, ...match.trip }
  const destination = spoken.trim() || 'điểm đến'
  return {
    id: -1,
    name: `Đến ${destination}`,
    destination,
    route: '19',
    fromStopId: 'bach-khoa',
    duration: '35 phút',
    steps: [
      { kind: 'walk', text: 'Đi bộ 120 mét đến trạm ĐH Bách Khoa.' },
      { kind: 'bus', text: `Đón xe buýt số 19 hướng ${destination}.` },
      { kind: 'arrive', text: `Xuống tại trạm gần ${destination} nhất. Ứng dụng sẽ báo trước khi đến trạm.` },
    ],
  }
}

export function tripToSpeech(trip: Trip) {
  return `${trip.name}. Tổng thời gian khoảng ${trip.duration}. ${trip.steps
    .map((step, i) => `Bước ${i + 1}: ${step.text}`)
    .join(' ')}`
}
