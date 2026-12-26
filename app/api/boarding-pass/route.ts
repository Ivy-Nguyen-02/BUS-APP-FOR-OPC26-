import { getBoardingPass } from '@/lib/server/boarding-pass'

/** The signed-in rider's own QR code, asked for once they said they board a bus, so that it can open as the bus arrives. */
export async function GET() {
  return Response.json(await getBoardingPass(), { headers: { 'Cache-Control': 'private, no-store' } })
}
