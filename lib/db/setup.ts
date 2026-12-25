import path from 'node:path'
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator'
import { migrate as migratePostgres } from 'drizzle-orm/postgres-js/migrator'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { getDbHandle } from './index'
import { seedDemoData, seedReferenceData, shouldSeedDemo } from './seed'

const migrationsFolder = path.join(process.cwd(), 'drizzle')

export async function migrateDb() {
  const { db, kind } = getDbHandle()
  if (kind === 'pglite') await migratePglite(db, { migrationsFolder })
  else await migratePostgres(db as unknown as PostgresJsDatabase, { migrationsFolder })
}

/** Apply migrations and load seed data. Idempotent: existing rows are left alone. */
export async function setupDb({ demo = shouldSeedDemo() } = {}) {
  await migrateDb()
  const { db } = getDbHandle()
  await seedReferenceData(db)
  if (demo) await seedDemoData(db)
}

const globalForSetup = globalThis as typeof globalThis & { __smartbusDbReady?: Promise<void> }

/** Run setupDb once per process. */
export function ensureDbReady() {
  globalForSetup.__smartbusDbReady ??= setupDb().catch((error) => {
    globalForSetup.__smartbusDbReady = undefined
    throw error
  })
  return globalForSetup.__smartbusDbReady
}
