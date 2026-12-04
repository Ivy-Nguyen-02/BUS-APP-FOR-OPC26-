/**
 * Database commands:
 *   pnpm db:setup   apply migrations and load seed data (pnpm dev also does this on start)
 *   pnpm db:reset   delete all data, then set up again
 *
 * With PGlite (no DATABASE_URL), stop `pnpm dev` first: only one process may open .data/pglite at a time.
 */
import { rmSync } from 'node:fs'
import path from 'node:path'
import { sql } from 'drizzle-orm'
import { closeDb, getDbHandle } from '@/lib/db'
import { setupDb } from '@/lib/db/setup'

async function main() {
  const command = process.argv[2]
  if (command === 'reset') {
    if (process.env.DATABASE_URL) {
      if (!process.argv.includes('--yes')) {
        console.error('DATABASE_URL is set. This drops every table in that database. Re-run with --yes to confirm.')
        process.exit(1)
      }
      const { db } = getDbHandle()
      await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`)
      await db.execute(sql`DROP SCHEMA public CASCADE`)
      await db.execute(sql`CREATE SCHEMA public`)
    } else {
      const dataDir = process.env.PGLITE_DATA_DIR ?? path.join(process.cwd(), '.data', 'pglite')
      rmSync(dataDir, { recursive: true, force: true })
    }
    console.info('[db] all data deleted')
  } else if (command !== 'setup') {
    console.error('Usage: tsx scripts/db.ts <setup|reset>')
    process.exit(1)
  }

  await setupDb()
  console.info(`[db] ready (${getDbHandle().kind})`)
  await closeDb()
}

main().catch(async (error) => {
  console.error(error)
  await closeDb()
  process.exit(1)
})
