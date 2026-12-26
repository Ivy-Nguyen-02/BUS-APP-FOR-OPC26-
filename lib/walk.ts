// Leads a rider who cannot see on foot to the stop, for the web and the Android app: what to say, and when.

import type { LatLng } from './bus-data'
import { SAY } from './guide-script'
import { distanceMeters } from './route-geometry'

export type Turn = 'left' | 'right' | 'slight-left' | 'slight-right' | 'back'
/** `at` and `meters` are metres along `points`. `street` is where the walk begins. */
export type WalkRoute = { meters: number; points: LatLng[]; turns: { at: number; turn: Turn; street: string | null }[]; street: string | null }
/** `course` is the way the rider is moving, in degrees from north; null when standing still. */
export type WalkFix = { position: LatLng; accuracy: number; course: number | null }
/** `urgent` may cut in on what is being said: the turn is here. Call done() with the key once it has been said. */
export type WalkAdvice = { key: string; text: string; urgent: boolean }

export function turnFrom(maneuver: string | undefined, angle: number | undefined): Turn | null {
  if (!maneuver) return null
  if (/UTURN|ROUNDABOUT_BACK/.test(maneuver)) return 'back'
  if (/^(BEAR|KEEP)_LEFT$/.test(maneuver)) return 'slight-left'
  if (/^(BEAR|KEEP)_RIGHT$/.test(maneuver)) return 'slight-right'
  if (/(TURN|SHARP|ROUNDABOUT)_LEFT$/.test(maneuver)) return 'left'
  if (/(TURN|SHARP|ROUNDABOUT)_RIGHT$/.test(maneuver)) return 'right'
  // A name this app does not know, but clearly a turn.
  if (angle !== undefined && Math.abs(angle) >= 45 && !/ARRIVE|DEPART|WAYPOINT/.test(maneuver)) return angle < 0 ? 'left' : 'right'
  return null
}

/** Further than this in a straight line, nobody is led there on foot. */
export const MAX_WALK_M = 3000
/** Closer than this to the stop, the rider is there: GPS is not better than that between houses. */
const THERE_M = 15
/** The way ends in the middle of the road, the stop is on the pavement: at its end, this close is there as well. */
const THERE_AT_END_M = 30
const LEFT_STOP_M = 80
/** The turn is announced this far ahead, and again when it is here. */
const SOON_M = 30
const HERE_M = 10
/** Turns closer together than this are said in one go. */
const TOGETHER_M = 15
const OFF_ROUTE_M = 30
/** Walked this far back along the way: the rider is going the wrong way. */
const BACKWARDS_M = 20
/** Worse than this, the position cannot tell one street from the next. */
const WEAK_GPS_M = 50
const REPLAN_MS = 20_000
/** Without any way yet, asked again sooner; the rider is told once it has failed this often. */
const RETRY_MS = 4000
const MAX_FAILS = 3
/** A course worked out this long ago still says which way the rider faces. */
const COURSE_MS = 15_000

const toRad = (d: number) => (d * Math.PI) / 180
function bearing(a: LatLng, b: LatLng) {
  const y = (b[1] - a[1]) * Math.cos(toRad((a[0] + b[0]) / 2))
  return ((Math.atan2(y, b[0] - a[0]) * 180) / Math.PI + 360) % 360
}
/** How far `to` is to the right of `from`: -180 to 180. */
const angleTo = (from: number, to: number) => ((to - from + 540) % 360) - 180

/** The nearest place on the way: metres from its start, metres off it, and the way it runs there. */
export function locate(points: LatLng[], at: LatLng) {
  const cos = Math.cos(toRad(at[0]))
  const xy = (p: LatLng) => [(p[1] - at[1]) * 111_320 * cos, (p[0] - at[0]) * 110_540] as const
  let best = { along: 0, off: Infinity, bearing: 0, point: points[0] }
  let walked = 0
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, ay] = xy(points[i])
    const [bx, by] = xy(points[i + 1])
    const length = Math.hypot(bx - ax, by - ay)
    if (length === 0) continue
    const t = Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / length ** 2))
    const off = Math.hypot(ax + t * (bx - ax), ay + t * (by - ay))
    if (off < best.off) best = { along: walked + t * length, off, bearing: bearing(points[i], points[i + 1]), point: [points[i][0] + t * (points[i + 1][0] - points[i][0]), points[i][1] + t * (points[i + 1][1] - points[i][1])] }
    walked += length
  }
  return best
}

/** Asks for the way to one stop and follows the rider along it. */
export class Walk {
  private route: WalkRoute | null = null
  private asking = false
  private triedAt = 0
  private routes = 0
  private said = new Set<string>()
  /** The furthest point reached, to notice someone walking back. */
  private furthest = 0
  /** How far from the way the rider was when it was planned: far when they start in a yard or a building. */
  private gap: number | null = null
  private outside: string | null = null
  private offFor = 0
  private lost = false
  private fails = 0
  private lastCourse: { degrees: number; at: number } | null = null
  /** How far along the way the rider is. */
  private along = 0
  private lastFix: WalkFix | null = null
  /** Where the course was last worked out from. */
  private anchor: LatLng | null = null
  /** How far along the way the rider was when the course was last worked out. */
  private alongBefore: number | null = null
  private arrived = false
  /** Metres to go; null while that is not known. */
  left: number | null = null

  constructor(
    private readonly request: (from: LatLng, to: LatLng) => Promise<Response>,
    private readonly stop: LatLng,
    private readonly stopName: string,
    /** Nothing to say when the walk is over before it began, as on a change of buses at one stop. */
    private readonly quietIfThere: boolean,
  ) {}

  private async plan(from: LatLng, now: number) {
    if (this.asking || (this.triedAt && now - this.triedAt < (this.route || this.lost ? REPLAN_MS : RETRY_MS))) return
    this.asking = true
    this.triedAt = now
    try {
      const res = await this.request(from, this.stop)
      if (!res.ok) throw new Error(String(res.status))
      const route = (await res.json()) as WalkRoute
      if (route.points.length < 2) throw new Error('no way')
      this.route = route
      this.routes++
      this.furthest = 0
      this.offFor = 0
      this.alongBefore = null
      this.gap = null
    } catch {
      this.lost = this.route === null && ++this.fails >= MAX_FAILS
    } finally {
      this.asking = false
    }
  }

  /** To be called with every new position, and again with the same one when something had to wait. `heading` is where the phone points. */
  update(fix: WalkFix, heading: number | null, now: number): WalkAdvice | null {
    const isNew = fix !== this.lastFix
    const course = isNew ? this.courseOf(fix) : null
    this.lastFix = fix
    if (course !== null) this.lastCourse = { degrees: course, at: now }
    // Walked away again: far enough that it is not only the GPS wandering.
    if (this.arrived && fix.accuracy <= WEAK_GPS_M && distanceMeters(fix.position, this.stop) > LEFT_STOP_M) {
      this.arrived = false
      this.route = null
      this.said.delete('there')
    }
    if (this.arrived) return this.once('there', SAY.walkThere(this.stopName))
    this.left = null
    if (fix.accuracy > WEAK_GPS_M) return this.once('weak', SAY.walkWeakGps)
    const straight = distanceMeters(fix.position, this.stop)
    if (straight <= THERE_M) return this.arrive()
    if (straight > MAX_WALK_M) return this.once('far', SAY.walkFar(this.stopName))
    const route = this.route
    if (!route) {
      void this.plan(fix.position, now)
      return this.lost ? this.once('none', SAY.walkNone) : null
    }

    const place = locate(route.points, fix.position)
    const facing = heading ?? (this.lastCourse && now - this.lastCourse.at < COURSE_MS ? this.lastCourse.degrees : null)
    this.gap ??= place.off
    const near = Math.max(OFF_ROUTE_M, fix.accuracy * 1.5)
    if (place.off > near && place.off <= this.gap + SOON_M && !this.said.has(`start:${this.routes}`)) {
      this.offFor = 0
      this.along = place.along
      this.left = route.meters - place.along + place.off
      const street = route.turns.filter((t) => t.at <= place.along).at(-1)
      this.outside = SAY.walkOut(place.off, street ? street.street : route.street, facing === null ? null : angleTo(facing, bearing(fix.position, place.point)))
      return this.once('out', this.outside)
    }
    this.outside = null
    if (place.off > near) {
      // Twice in a row, because a single position is often wrong.
      if (isNew && ++this.offFor >= 2) void this.plan(fix.position, now)
      return null
    }
    this.offFor = 0
    this.along = place.along
    this.left = Math.max(0, route.meters - place.along)
    if (this.left <= HERE_M && straight <= THERE_AT_END_M && route.turns.every((t) => t.at <= place.along)) return this.arrive()

    const start = `start:${this.routes}`
    if (!this.said.has(start)) {
      this.furthest = place.along
      this.alongBefore = place.along
      const way = this.now()!
      const face = facing === null ? '' : SAY.walkFace(angleTo(facing, place.bearing))
      const again = this.routes > 1
      const text = [!again && route.turns.length > 0 && SAY.walkTotal(this.left), again && SAY.walkOffRoute, face, way, facing === null && SAY.walkUnsure, !again && SAY.walkCare]
      return { key: start, text: text.filter(Boolean).join(' '), urgent: false }
    }

    const back = this.furthest - place.along
    // Around a corner the course says little by itself, so the rider must not have got any further either.
    const turnedBack = course !== null && this.alongBefore !== null && place.along - this.alongBefore < 1 && Math.abs(angleTo(course, place.bearing)) > 135
    if (course !== null) this.alongBefore = place.along
    if (back > BACKWARDS_M || turnedBack) {
      return this.once(`back:${this.routes}:${Math.round(this.furthest / 25)}:${Math.max(0, Math.floor(back / BACKWARDS_M))}`, SAY.walkBackwards, true)
    }
    this.furthest = Math.max(this.furthest, place.along)

    for (const [i, next] of route.turns.entries()) {
      const left = next.at - place.along
      const here = `here:${this.routes}:${i}`
      if (left < -20 || this.said.has(here)) continue
      if (left <= HERE_M) {
        return { key: here, text: `${SAY.walkTurn(next.turn, next.street)}. ${this.ahead(route, next.at + 1, null)}`, urgent: true }
      }
      // Not again when the last sentence has only just named this turn.
      const since = i === 0 ? next.at : next.at - route.turns[i - 1].at
      if (left <= SOON_M && since > SOON_M * 2) return this.once(`soon:${this.routes}:${i}`, SAY.walkSoon(left, next.turn))
      break
    }
    return null
  }

  private arrive() {
    this.arrived = true
    this.left = 0
    if (this.quietIfThere && !this.route) this.said.add('there')
    return this.once('there', SAY.walkThere(this.stopName), true)
  }

  /** Which way the rider is moving: as the GPS says, otherwise worked out once they have moved far enough to tell. */
  private courseOf(fix: WalkFix) {
    if (!this.anchor || fix.accuracy > WEAK_GPS_M) {
      this.anchor = fix.accuracy > WEAK_GPS_M ? null : fix.position
      return fix.course
    }
    if (distanceMeters(this.anchor, fix.position) < Math.max(10, fix.accuracy)) return fix.course
    const course = fix.course ?? bearing(this.anchor, fix.position)
    this.anchor = fix.position
    return course
  }

  /** Where to go from here, whenever the rider asks. Null while there is nothing to say. */
  now(): string | null {
    if (this.arrived) return SAY.walkThere(this.stopName)
    if (!this.route) return this.lost ? SAY.walkNone : null
    if (this.outside) return this.outside
    const street = this.route.turns.filter((t) => t.at <= this.along).at(-1)
    return this.ahead(this.route, this.along, street ? street.street : this.route.street)
  }

  /** "Go straight 80 metres, then turn left", from a place on the way. */
  private ahead(route: WalkRoute, along: number, street: string | null) {
    const i = route.turns.findIndex((t) => t.at > along + 1)
    const next = route.turns[i]
    if (!next) return SAY.walkLast(route.meters - along, street, this.stopName)
    const after = route.turns[i + 1]
    return SAY.walkAhead(next.at - along, street, next.turn, after && after.at - next.at <= TOGETHER_M ? after.turn : null)
  }

  private once(key: string, text: string, urgent = false): WalkAdvice | null {
    return this.said.has(key) ? null : { key, text, urgent }
  }

  done(key: string) {
    this.said.add(key)
  }
}
