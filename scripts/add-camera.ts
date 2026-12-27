/**
 * Register an AI camera and print its setup link, as text and as a QR code. Shown once.
 *   pnpm camera:add STATION_PHUTHO_01 station phu-tho https://smartbus.example
 *   pnpm camera:add BUS_03 bus BUS_03
 *
 * Open the link once on the phone or laptop that will be the camera: nothing has to be typed there.
 * Without an address the link is for SMARTBUS_URL, or else http://localhost:3000.
 * Running it again for the same camera gives a new link; the device set up before stops working.
 *
 * With DATABASE_URL set, it writes to that database and nothing else: no migrations, no sample data.
 * With PGlite (no DATABASE_URL), stop `pnpm dev` first.
 */
import { eq } from 'drizzle-orm'
import QRCode from 'qrcode'
import { generateSecret, sha256 } from '@/lib/auth/password'
import { closeDb, getDb, getDbHandle } from '@/lib/db'
import { cameras, stops, vehicles } from '@/lib/db/schema'
import { ensureDbReady } from '@/lib/db/setup'

function fail(message: string): never {
  throw new Error(message)
}

function siteOrigin(address: string) {
  const url = URL.canParse(address) ? new URL(address) : null
  if (!url || !/^https?:$/.test(url.protocol)) fail(`Not a web address: ${address}`)
  return url.origin
}

async function main() {
  const [id, kind, target, address] = process.argv.slice(2)
  if (!id || (kind !== 'bus' && kind !== 'station') || !target) {
    fail('Usage: pnpm camera:add <camera id> <bus|station> <vehicle id | stop id> [site address]')
  }
  if (!/^[A-Za-z0-9_-]{2,64}$/.test(id)) fail('The camera id may only have letters, digits, _ and - (2 to 64).')
  const origin = siteOrigin(address ?? process.env.SMARTBUS_URL ?? 'http://localhost:3000')

  // A real database was set up by the server itself. Doing it from here would add the sample accounts, whose passwords are public.
  if (getDbHandle().kind === 'pglite') await ensureDbReady()
  const db = getDb()

  const [place] =
    kind === 'bus'
      ? await db.select({ name: vehicles.plate }).from(vehicles).where(eq(vehicles.id, target)).limit(1)
      : await db.select({ name: stops.name }).from(stops).where(eq(stops.id, target)).limit(1)
  if (!place) fail(kind === 'bus' ? `No vehicle with id ${target}.` : `No stop with id ${target} (see data/bus/stops.csv).`)

  const [existing] = await db.select().from(cameras).where(eq(cameras.id, id)).limit(1)
  if (existing && (existing.kind !== kind || (existing.vehicleId ?? existing.stopId) !== target)) {
    fail(`Camera ${id} already watches ${existing.vehicleId ?? existing.stopId}. Choose another id.`)
  }

  const key = generateSecret()
  await db
    .insert(cameras)
    .values({ id, kind, keyHash: sha256(key), ...(kind === 'bus' ? { vehicleId: target } : { stopId: target }) })
    .onConflictDoUpdate({ target: cameras.id, set: { keyHash: sha256(key) } })

  // After # so that the key never reaches a server or its logs. components/camera/station-camera.tsx reads it.
  const link = `${origin}/camera#ma=${id}.${key}`
  console.info(`Camera ${id} registered for ${place.name} (${target}).${existing ? ' The device set up before no longer works.' : ''}`)
  console.info(`\nOpen this link once on the device that will be the camera (keep it private, it is not shown again):\n\n${link}\n`)
  console.info(await QRCode.toString(link, { type: 'terminal', small: true }))
  console.info(`For the bus_ai_core scripts, SMARTBUS_CAMERA_KEY is the part after "${id}.".`)
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(closeDb)
