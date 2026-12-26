const DB_ATTEMPTS = 6

// Runs once when the Next.js server starts, before it handles requests:
// create/upgrade the database tables and load seed data, so `pnpm dev` needs no extra step.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { ensureDbReady } = await import('./lib/db/setup')
  const { getDbHandle } = await import('./lib/db')
  // A hosted database that went to sleep refuses the first connections while it wakes up. Next keeps an error thrown
  // here for as long as the process lives, which would leave the whole site down, so it is tried again instead.
  for (let attempt = 1; ; attempt++) {
    try {
      await ensureDbReady()
      console.info(`[db] ready (${getDbHandle().kind === 'pglite' ? 'PGlite in .data/pglite' : 'Postgres via DATABASE_URL'})`)
      break
    } catch (error) {
      console.error(`[db] not ready, attempt ${attempt} of ${DB_ATTEMPTS}`, error)
      // The tables are usually there already, so requests get their chance with a fresh connection.
      if (attempt === DB_ATTEMPTS) break
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt))
    }
  }
  const { startWaitingSocket } = await import('./lib/server/waiting-socket')
  startWaitingSocket()
}
