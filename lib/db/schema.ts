import {
  bigserial,
  boolean,
  doublePrecision,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

/**
 * Reference data below (routes, stops, directions, route_stops) is loaded from
 * data/bus/ on every server start; edit those files rather than these tables.
 */

/** Bus routes and their published schedule. */
export const routes = pgTable('routes', {
  number: text('number').primaryKey(),
  name: text('name').notNull(),
  operator: text('operator'),
  /** Line color on the map, "#rrggbb". */
  color: text('color'),
  /** Schedule fields are null when the source data does not say. First and last departure are local "HH:MM". */
  firstDeparture: text('first_departure'),
  lastDeparture: text('last_departure'),
  headwayMinMinutes: integer('headway_min_minutes'),
  headwayMaxMinutes: integer('headway_max_minutes'),
  fareVnd: integer('fare_vnd'),
  /** False once the route is removed from data/bus/ (kept because buses and history refer to it). */
  active: boolean('active').notNull().default(true),
})

export const stops = pgTable('stops', {
  /** Short slug used everywhere in the app, e.g. "bach-khoa". */
  id: text('id').primaryKey(),
  /** The city's own stop code, when known. */
  code: text('code'),
  name: text('name').notNull(),
  street: text('street'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  active: boolean('active').notNull().default(true),
})

export type LatLngTuple = [number, number]

/** One way of a route: direction 0 is "lượt đi", 1 is "lượt về". */
export const routeDirections = pgTable(
  'route_directions',
  {
    routeNumber: text('route_number')
      .notNull()
      .references(() => routes.number, { onDelete: 'cascade' }),
    direction: integer('direction').notNull(),
    /** Where the bus is heading, shown as "Đi <headsign>". */
    headsign: text('headsign').notNull(),
    /** Road geometry for the map, [lat, lng] points; null draws straight lines between stops. */
    shape: jsonb('shape').$type<LatLngTuple[]>(),
    /** Every departure from the first stop, per group of weekdays; null when the source has no timetable. */
    timetables: jsonb('timetables').$type<{ days: string[]; departures: string[] }[]>(),
  },
  (t) => [primaryKey({ columns: [t.routeNumber, t.direction] })],
)

/** Ordered stops of one direction. A stop may appear more than once (loop routes). */
export const routeStops = pgTable(
  'route_stops',
  {
    routeNumber: text('route_number').notNull(),
    direction: integer('direction').notNull().default(0),
    sequence: integer('sequence').notNull(),
    stopId: text('stop_id')
      .notNull()
      .references(() => stops.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.routeNumber, t.direction, t.sequence] }),
    foreignKey({
      name: 'route_stops_direction_fk',
      columns: [t.routeNumber, t.direction], foreignColumns: [routeDirections.routeNumber, routeDirections.direction] }).onDelete(
      'cascade',
    ),
    index('route_stops_stop_idx').on(t.stopId),
  ],
)

/** A physical bus. `id` matches the bus_id the onboard AI camera reports (e.g. BUS_01). */
export const vehicles = pgTable('vehicles', {
  id: text('id').primaryKey(),
  plate: text('plate').notNull().unique(),
  routeNumber: text('route_number')
    .notNull()
    .references(() => routes.number),
  seats: integer('seats').notNull(),
  standing: integer('standing').notNull(),
})

export const drivers = pgTable('drivers', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  vehicleId: text('vehicle_id')
    .notNull()
    .references(() => vehicles.id),
  active: boolean('active').notNull().default(true),
  /** Bumped on password change, lock or reset: signs out every existing session. */
  sessionVersion: integer('session_version').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const driverReports = pgTable(
  'driver_reports',
  {
    id: serial('id').primaryKey(),
    ticket: text('ticket').notNull().unique(),
    kind: text('kind', { enum: ['traffic', 'sos'] }).notNull(),
    driverId: integer('driver_id')
      .notNull()
      .references(() => drivers.id),
    vehicleId: text('vehicle_id')
      .notNull()
      .references(() => vehicles.id),
    /** Null when the driver's device had no GPS fix. */
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    status: text('status', { enum: ['open', 'acknowledged', 'resolved'] })
      .notNull()
      .default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('driver_reports_created_idx').on(t.createdAt)],
)

/**
 * An AI camera allowed to post telemetry. `id` is the bus_id / station_id the
 * camera script sends; exactly one of vehicleId / stopId is set.
 */
export const cameras = pgTable('cameras', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['bus', 'station'] }).notNull(),
  vehicleId: text('vehicle_id').references(() => vehicles.id),
  stopId: text('stop_id').references(() => stops.id),
  /** SHA-256 hex of the camera's API key. */
  keyHash: text('key_hash').notNull().unique(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
})

export type CrowdLevel = 'low' | 'medium' | 'high' | 'overload'

/** One reading from an AI camera, kept as history for later analysis. */
export const telemetry = pgTable(
  'telemetry',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    cameraId: text('camera_id')
      .notNull()
      .references(() => cameras.id),
    vehicleId: text('vehicle_id').references(() => vehicles.id),
    stopId: text('stop_id').references(() => stops.id),
    passengerCount: integer('passenger_count').notNull(),
    level: text('level', { enum: ['low', 'medium', 'high', 'overload'] }).notNull(),
    /** density_status exactly as the camera sent it. */
    rawStatus: text('raw_status'),
    cameraBlocked: boolean('camera_blocked').notNull().default(false),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('telemetry_vehicle_idx').on(t.vehicleId, t.recordedAt),
    index('telemetry_stop_idx').on(t.stopId, t.recordedAt),
  ],
)

/** A visually impaired rider asking the driver for boarding help at a stop. */
export const assistanceRequests = pgTable(
  'assistance_requests',
  {
    id: serial('id').primaryKey(),
    stopId: text('stop_id')
      .notNull()
      .references(() => stops.id),
    routeNumber: text('route_number')
      .notNull()
      .references(() => routes.number),
    /** SHA-256 hex of the secret the rider's device holds to check or cancel the request. */
    tokenHash: text('token_hash').notNull(),
    status: text('status', { enum: ['pending', 'acknowledged', 'cancelled'] })
      .notNull()
      .default('pending'),
    acknowledgedBy: integer('acknowledged_by').references(() => drivers.id),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('assistance_route_idx').on(t.routeNumber, t.status, t.createdAt)],
)

/**
 * Riders at a stop telling the driver whether they will board one particular bus.
 * One row per stop and bus trip; rows are only meaningful for a few minutes.
 */
export const boardingConfirmations = pgTable(
  'boarding_confirmations',
  {
    stopId: text('stop_id')
      .notNull()
      .references(() => stops.id, { onDelete: 'cascade' }),
    routeNumber: text('route_number')
      .notNull()
      .references(() => routes.number, { onDelete: 'cascade' }),
    /** One bus calling at the stop once, as named by lib/live-arrivals.ts. */
    tripKey: text('trip_key').notNull(),
    riders: integer('riders').notNull().default(0),
    /** True when the stop reported that nobody boards this bus. */
    noRiders: boolean('no_riders').notNull().default(false),
    /** Of `riders`, those who confirmed from the mode for visually impaired riders. */
    assisted: integer('assisted').notNull().default(0),
    /** When this bus leaves the stop; known for confirmations sent to /api/boarding/confirm. */
    departsAt: timestamp('departs_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.stopId, t.tripKey] }),
    index('boarding_route_idx').on(t.routeNumber, t.updatedAt),
  ],
)

/** A rider account. Boarding QR codes are only issued once a CCCD (citizen ID card) is linked. */
export const passengers = pgTable('passengers', {
  id: serial('id').primaryKey(),
  /** Vietnamese mobile number, digits only (e.g. 0901234567); used to sign in. */
  phone: text('phone').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  /** Name typed at sign-up, replaced by the name on the CCCD once linked. */
  fullName: text('full_name').notNull(),
  /**
   * Keyed hash (HMAC) of the 12-digit CCCD number: lets the server refuse a card
   * already linked to another account without storing the number itself.
   */
  cccdHash: text('cccd_hash').unique(),
  cccdLast4: text('cccd_last4'),
  /** Date of birth from the CCCD, "YYYY-MM-DD". */
  dateOfBirth: text('date_of_birth'),
  /**
   * The text of the QR code printed on the CCCD, encrypted (AES-256-GCM). The app
   * shows it again as the boarding QR, because that is what bus scanners read.
   */
  cccdQrEncrypted: text('cccd_qr_encrypted'),
  cccdLinkedAt: timestamp('cccd_linked_at', { withTimezone: true }),
  /** Student status: verified by school email, or approved by an admin from a card photo or card code. */
  studentStatus: text('student_status', { enum: ['none', 'pending', 'verified'] })
    .notNull()
    .default('none'),
  studentSchool: text('student_school'),
  studentVerifiedAt: timestamp('student_verified_at', { withTimezone: true }),
  active: boolean('active').notNull().default(true),
  /** Bumped on password change, lock or reset: signs out every existing session. */
  sessionVersion: integer('session_version').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * One attempt to prove student status:
 * - email: a 6-digit code sent to a school address (.edu.vn); verified as soon as the code matches.
 * - photo: a picture of the student card, approved or rejected by an admin.
 * - card_code: the QR/barcode printed on the student card, approved or rejected by an admin.
 */
export const studentVerifications = pgTable(
  'student_verifications',
  {
    id: serial('id').primaryKey(),
    passengerId: integer('passenger_id')
      .notNull()
      .references(() => passengers.id, { onDelete: 'cascade' }),
    method: text('method', { enum: ['email', 'photo', 'card_code'] }).notNull(),
    school: text('school').notNull(),
    studentCode: text('student_code'),
    email: text('email'),
    codeHash: text('code_hash'),
    codeExpiresAt: timestamp('code_expires_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    /** JPEG data URL, resized on the phone before upload. */
    photo: text('photo'),
    status: text('status', { enum: ['pending', 'approved', 'rejected'] })
      .notNull()
      .default('pending'),
    reviewedBy: integer('reviewed_by').references(() => admins.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('student_verifications_status_idx').on(t.status, t.createdAt)],
)

/** Back-office accounts that review student verification requests. */
export const admins = pgTable('admins', {
  id: serial('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: text('display_name').notNull(),
  active: boolean('active').notNull().default(true),
  /** Bumped on password change, lock or reset: signs out every existing session. */
  sessionVersion: integer('session_version').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/** A 6-digit code sent by SMS to reset a forgotten passenger password. */
export const passwordResets = pgTable(
  'password_resets',
  {
    id: serial('id').primaryKey(),
    passengerId: integer('passenger_id')
      .notNull()
      .references(() => passengers.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('password_resets_passenger_idx').on(t.passengerId, t.createdAt)],
)

/** Small key/value facts about this database, e.g. which version of data/bus/ is loaded. */
export const appMeta = pgTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
