/**
 * Register an AI camera and print its API key (shown once).
 *   pnpm camera:add BUS_03 bus BUS_03
 *   pnpm camera:add STATION_PHUTHO_01 station phu-tho
 *
 * With PGlite, stop `pnpm dev` first.
 */
import { closeDb, getDb } from '@/lib/db'
import { cameras } from '@/lib/db/schema'
import { ensureDbReady } from '@/lib/db/setup'
import { generateSecret, sha256 } from '@/lib/auth/password'

async function main() {
  const [id, kind, target] = process.argv.slice(2)
  if (!id || (kind !== 'bus' && kind !== 'station') || !target) {
    console.error('Usage: pnpm camera:add <camera id> <bus|station> <vehicle id | stop id>')
    process.exit(1)
  }
  await ensureDbReady()
  const key = generateSecret()
  await getDb()
    .insert(cameras)
    .values({ id, kind, keyHash: sha256(key), ...(kind === 'bus' ? { vehicleId: target } : { stopId: target }) })
    .onConflictDoUpdate({ target: cameras.id, set: { keyHash: sha256(key) } })
  console.info(`Camera ${id} (${kind} → ${target}) registered.`)
  console.info(`API key (store it now, it is not shown again): ${key}`)
  await closeDb()
}

main().catch(async (error) => {
  console.error(error)
  await closeDb()
  process.exit(1)
})
