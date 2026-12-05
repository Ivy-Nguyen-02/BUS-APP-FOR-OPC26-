import {
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core'

/** Bus routes and their published schedule. */
export const routes = pgTable('routes', {
  number: text('number').primaryKey(),
  name: text('name').notNull(),
  operator: text('operator').notNull(),
  /** First and last departure, local time "HH:MM". */
  firstDeparture: text('first_departure').notNull(),
  lastDeparture: text('last_departure').notNull(),
  headwayMinMinutes: integer('headway_min_minutes').notNull(),
  headwayMaxMinutes: integer('headway_max_minutes').notNull(),
  fareVnd: integer('fare_vnd').notNull(),
})

export const stops = pgTable('stops', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  street: text('street'),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
})

/** Ordered list of stops served by a route. */
export const routeStops = pgTable(
  'route_stops',
  {
    routeNumber: text('route_number')
      .notNull()
      .references(() => routes.number, { onDelete: 'cascade' }),
    stopId: text('stop_id')
      .notNull()
      .references(() => stops.id, { onDelete: 'cascade' }),
    sequence: integer('sequence').notNull(),
  },
  (t) => [primaryKey({ columns: [t.routeNumber, t.stopId] })],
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
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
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
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
