import { connection } from 'next/server'
import { LandingPage } from '@/components/landing/landing-page'
import { getNetworkStats } from '@/lib/server/routes'

export default async function Page() {
  // Route and stop counts come from the database, so read them per request.
  await connection()
  return <LandingPage stats={await getNetworkStats()} />
}
