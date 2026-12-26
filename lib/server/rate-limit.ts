import 'server-only'

/** Requests per client address in a sliding window, counted in memory: a brake on abuse, not an exact quota. */
export function rateLimiter(max: number, windowMs: number) {
  const recent = new Map<string, number[]>()
  return (request: Request) => {
    const client = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
    const now = Date.now()
    if (recent.size > 5000) for (const [key, times] of recent) if (now - times[times.length - 1] >= windowMs) recent.delete(key)
    const times = (recent.get(client) ?? []).filter((t) => now - t < windowMs)
    const allowed = times.length < max
    if (allowed) times.push(now)
    if (times.length) recent.set(client, times)
    return allowed
  }
}
