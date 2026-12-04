import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite'
import { drizzle as drizzlePostgres } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

// Not marked server-only: the db:* scripts in /scripts import this too.

export type Db = PgliteDatabase<typeof schema>

type DbHandle = {
  db: Db
  /** 'pglite' when no DATABASE_URL is set: an embedded Postgres stored in .data/pglite. */
  kind: 'pglite' | 'postgres'
  close: () => Promise<void>
}

function open(): DbHandle {
  const url = process.env.DATABASE_URL
  if (url) {
    const sql = postgres(url, { max: 10 })
    // Both drivers expose the same Drizzle query API; type them as one.
    const db = drizzlePostgres({ client: sql, schema }) as unknown as Db
    return { db, kind: 'postgres', close: () => sql.end() }
  }

  const dataDir = process.env.PGLITE_DATA_DIR ?? path.join(process.cwd(), '.data', 'pglite')
  mkdirSync(dataDir, { recursive: true })
  const client = new PGlite(dataDir)
  return { db: drizzlePglite({ client, schema }), kind: 'pglite', close: () => client.close() }
}

// Keep one connection per process, also across dev-server hot reloads.
const globalForDb = globalThis as typeof globalThis & { __smartbusDb?: DbHandle }

export function getDbHandle(): DbHandle {
  globalForDb.__smartbusDb ??= open()
  return globalForDb.__smartbusDb
}

export function getDb(): Db {
  return getDbHandle().db
}

export async function closeDb() {
  const handle = globalForDb.__smartbusDb
  globalForDb.__smartbusDb = undefined
  await handle?.close()
}

export { schema }
