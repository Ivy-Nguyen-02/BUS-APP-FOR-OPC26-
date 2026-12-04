import { defineConfig } from 'drizzle-kit'

// Only used by `pnpm db:generate` to write SQL migrations from lib/db/schema.ts.
// Applying them is done by lib/db/migrate.ts, for both PGlite and Postgres.
export default defineConfig({
  dialect: 'postgresql',
  schema: './lib/db/schema.ts',
  out: './drizzle',
})
