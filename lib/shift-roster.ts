import { normalizeSearch } from './utils'

/**
 * SIMULATED roster. In production the management portal assigns shifts (route, vehicle,
 * planned times); until that exists this module stands in for its API. Operating hours per
 * route follow lib/route-data/hcmc-routes-08-50-52.json (OpenStreetMap).
 */

export type RosterRoute = {
  ref: '08' | '50' | '52'
  name: string
  operator: string
  hours: string
  /** Main roads and landmarks on the route, so drivers can search by place, not only by number. */
  keywords: string
}

export type RosterSlot = {
  id: string
  route: RosterRoute['ref']
  label: string
  vehicle: string
  plannedStart: string
  plannedEnd: string
  /** True when today's slot has already ended and tomorrow's is offered instead. */
  tomorrow: boolean
}

export const ROSTER_ROUTES: RosterRoute[] = [
  {
    ref: '08',
    name: 'Bến xe Quận 8 ↔ ĐH Quốc gia',
    operator: 'Phương Trang – FUTA Bus Lines',
    hours: '04:30 – 22:00',
    keywords: 'Chợ Rẫy, Hùng Vương, Lý Thường Kiệt, Bách Khoa, Hoàng Văn Thụ, Phú Nhuận, Bà Chiểu, Hàng Xanh, Bến xe Miền Đông, Bình Triệu, Chợ Thủ Đức, Khu Công nghệ cao, Suối Tiên',
  },
  {
    ref: '50',
    name: 'ĐH Bách khoa ↔ ĐH Quốc gia',
    operator: 'Xe khách Sài Gòn',
    hours: '05:30 – 18:30',
    keywords: 'Bách Khoa, Thành Thái, Tân Bình, Phổ Quang, Công viên Gia Định, Phạm Văn Đồng, Cầu Bình Lợi, Bình Triệu, Linh Xuân, Nông Lâm, Samsung',
  },
  {
    ref: '52',
    name: 'Bến Thành ↔ ĐH Quốc gia',
    operator: 'Xe khách Sài Gòn',
    hours: '05:10 – 18:15',
    keywords: 'Bến xe buýt Sài Gòn, Hàm Nghi, Chợ Cũ, Thảo Cầm Viên, Thị Nghè, Điện Biên Phủ, Hutech, Cầu Sài Gòn, Thảo Điền, Cát Lái, Xa lộ Hà Nội, Ngã tư Thủ Đức, Nông Lâm',
  },
]

type SlotTemplate = { key: string; label: string; start: string; end: string; vehicle: string }

const TEMPLATES: Record<RosterRoute['ref'], SlotTemplate[]> = {
  '08': [
    { key: 'sang', label: 'Ca sáng', start: '04:30', end: '10:30', vehicle: '51B-123.45' },
    { key: 'chieu', label: 'Ca chiều', start: '10:30', end: '16:30', vehicle: '51B-208.17' },
    { key: 'toi', label: 'Ca tối', start: '16:30', end: '22:00', vehicle: '51B-311.62' },
  ],
  '50': [
    { key: 'sang', label: 'Ca sáng', start: '05:30', end: '12:00', vehicle: '51B-450.09' },
    { key: 'chieu', label: 'Ca chiều', start: '12:00', end: '18:30', vehicle: '51B-472.33' },
  ],
  '52': [
    { key: 'sang', label: 'Ca sáng', start: '05:10', end: '11:40', vehicle: '51B-520.48' },
    { key: 'chieu', label: 'Ca chiều', start: '11:40', end: '18:15', vehicle: '51B-536.71' },
  ],
}

function at(day: Date, hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(day)
  d.setHours(h, m, 0, 0)
  return d
}

/** Slots offered for a route: today's, or tomorrow's for any slot that has already ended. */
export function getRosterSlots(route: RosterRoute['ref'], now: Date = new Date()): RosterSlot[] {
  const tomorrowDay = new Date(now)
  tomorrowDay.setDate(now.getDate() + 1)
  return TEMPLATES[route]
    .map((t) => {
      const tomorrow = at(now, t.end) <= now
      const day = tomorrow ? tomorrowDay : now
      return {
        id: `${route}-${t.key}-${day.getFullYear()}${String(day.getMonth() + 1).padStart(2, '0')}${String(day.getDate()).padStart(2, '0')}`,
        route,
        label: t.label,
        vehicle: t.vehicle,
        plannedStart: at(day, t.start).toISOString(),
        plannedEnd: at(day, t.end).toISOString(),
        tomorrow,
      }
    })
    .sort((a, b) => a.plannedStart.localeCompare(b.plannedStart))
}

/**
 * Match by route number (leading zeros ignored, so "8" finds "08") or by any word of the
 * name, operator or landmarks. Number matches rank first.
 */
export function searchRoutes(routes: RosterRoute[], query: string) {
  const q = normalizeSearch(query)
  if (!q) return routes
  const qNum = q.replace(/^0+(?=\d)/, '')
  const scored = routes.flatMap((r) => {
    const ref = r.ref.replace(/^0+(?=\d)/, '')
    if (ref === qNum) return [{ r, score: 0 }]
    if (/^\d+$/.test(qNum) && ref.startsWith(qNum)) return [{ r, score: 1 }]
    const haystack = normalizeSearch(`${r.name} ${r.operator} ${r.keywords}`)
    return q.split(/\s+/).every((word) => haystack.includes(word)) ? [{ r, score: 2 }] : []
  })
  return scored.sort((a, b) => a.score - b.score).map((s) => s.r)
}

export function rosterRoute(ref: string) {
  return ROSTER_ROUTES.find((r) => r.ref === ref)
}
