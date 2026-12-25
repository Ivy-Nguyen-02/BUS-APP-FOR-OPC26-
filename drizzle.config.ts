import { defineConfig } from 'drizzle-kit'

// Used by `pnpm db:generate` (write SQL migrations from lib/db/schema.ts) and
// `pnpm db:studio` (browse the data). Migrations are applied by lib/db/setup.ts.
const pglite = !process.env.DATABASE_URL

export default defineConfig({
  dialect: 'postgresql',
  schema: './lib/db/schema.ts',
  out: './drizzle',
  ...(pglite
    ? { driver: 'pglite', dbCredentials: { url: process.env.PGLITE_DATA_DIR ?? './.data/pglite' } }
    : { dbCredentials: { url: process.env.DATABASE_URL! } }),
})
