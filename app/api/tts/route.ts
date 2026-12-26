import { after, type NextRequest } from 'next/server'
import { readAloud, warmUp } from '@/lib/server/voice'
import { MAX_CLIP_CHARS } from '@/lib/voice-clips'

async function clip(text: unknown, keep: boolean) {
  if (typeof text !== 'string' || !/[\p{L}\d]/u.test(text) || text.length > MAX_CLIP_CHARS) {
    return Response.json({ error: `Give 1 to ${MAX_CLIP_CHARS} characters of text` }, { status: 400 })
  }
  try {
    return (await readAloud(text, keep)) ?? Response.json({ error: 'The voice is busy' }, { status: 503, headers: { 'Retry-After': '5' } })
  } catch (error) {
    console.error('[voice]', error)
    return Response.json({ error: 'The voice is not available' }, { status: 503 })
  }
}

/** One sentence read in Vietnamese, as MP3: ?text=. With ?warm it only gets the voice ready. The same text always sounds the same, so it is cached for good. */
export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.has('warm')) {
    const ok = await warmUp().then(() => true, (error) => void console.error('[voice]', error))
    return new Response(null, { status: ok ? 204 : 503, headers: { 'Cache-Control': 'no-store' } })
  }
  // A server that has only given out sentences read in advance has not loaded the voice yet, and the next one may need it.
  after(() => warmUp().catch((error) => console.error('[voice]', error)))
  const mp3 = await clip(request.nextUrl.searchParams.get('text'), true)
  if (mp3 instanceof Response) return mp3
  const headers = { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable', 'Accept-Ranges': 'bytes' }
  // iPhone players ask for a piece of the file first.
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '')
  if (!range || Number(range[1]) >= mp3.length) return new Response(mp3, { headers })
  const from = Number(range[1])
  const to = Math.min(range[2] ? Number(range[2]) : Infinity, mp3.length - 1)
  return new Response(mp3.slice(from, to + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${from}-${to}/${mp3.length}` } })
}

/** The same for a sentence that names a person: not in the address, and not kept anywhere. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const mp3 = await clip(body?.text, false)
  return mp3 instanceof Response ? mp3 : new Response(mp3, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } })
}
