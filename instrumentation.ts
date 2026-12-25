// Runs once when the Next.js server starts, before it handles requests:
// create/upgrade the database tables and load seed data, so `pnpm dev` needs no extra step.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { ensureDbReady } = await import('./lib/db/setup')
  const { getDbHandle } = await import('./lib/db')
  await ensureDbReady()
  console.info(`[db] ready (${getDbHandle().kind === 'pglite' ? 'PGlite in .data/pglite' : 'Postgres via DATABASE_URL'})`)
  const { startWaitingSocket } = await import('./lib/server/waiting-socket')
  startWaitingSocket()
}
