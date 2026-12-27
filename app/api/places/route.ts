import type { NextRequest } from 'next/server'
import { searchPlaces } from '@/lib/server/planner'

/** Places, addresses, streets and bus stops matching ?q=, nearest to ?near=<lat>,<lng> first among equals. */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get('q') ?? '').slice(0, 80)
  if (q.trim().length < 2) return Response.json([])
  const near = parsePoint(request.nextUrl.searchParams.get('near'))
  return Response.json(await searchPlaces(q, near ?? undefined))
}

function parsePoint(value: string | null): [number, number] | null {
  const m = /^(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(value ?? '')
  if (!m) return null
  const lat = Number(m[1])
  const lng = Number(m[2])
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}
