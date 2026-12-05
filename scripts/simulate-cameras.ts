/**
 * Fake AI cameras for demos without real hardware. Posts readings to the running app
 * every 2 seconds, like bus_ai_core does, using the demo camera keys.
 *
 *   pnpm camera:simulate                 # all demo cameras
 *   pnpm camera:simulate --assist        # also send one boarding-help request at ĐH Bách Khoa (route 08)
 *   pnpm camera:simulate --skip STATION_BKHCMC_01   # leave a camera to the real one or the /camera page
 *   SMARTBUS_URL=http://192.168.0.10:3000 pnpm camera:simulate
 *
 * Needs `pnpm dev` running. Stop with Ctrl+C.
 */
import { DEMO_CAMERAS, demoCameraKey } from '@/lib/db/seed'

const BASE_URL = (process.env.SMARTBUS_URL ?? 'http://localhost:3000').replace(/\/$/, '')
const INTERVAL_MS = 2000

// DEMO_BUS is meant for the /camera page with a real webcam, so it is never simulated.
const skipIndex = process.argv.indexOf('--skip')
const skipped = new Set(['DEMO_BUS', ...(skipIndex > -1 ? (process.argv[skipIndex + 1] ?? '').split(',') : [])])
const CAMERAS = DEMO_CAMERAS.filter((c) => !skipped.has(c.id))

// Each camera's count drifts up and down around a starting value.
const counts = new Map(CAMERAS.map((c) => [c.id, c.kind === 'bus' ? 20 + Math.floor(Math.random() * 20) : Math.floor(Math.random() * 18)]))

function drift(id: string, max: number) {
  const next = Math.min(max, Math.max(0, counts.get(id)! + Math.round((Math.random() - 0.5) * 4)))
  counts.set(id, next)
  return next
}

async function post(cameraId: string, body: object) {
  try {
    const res = await fetch(`${BASE_URL}/api/telemetry`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${demoCameraKey(cameraId)}` },
      body: JSON.stringify(body),
    })
    if (!res.ok) console.warn(`${cameraId}: ${res.status} ${await res.text()}`)
    return res.ok
  } catch (error) {
    console.warn(`${cameraId}: cannot reach ${BASE_URL} (${(error as Error).message})`)
    return false
  }
}

async function tick() {
  const timestamp = Math.floor(Date.now() / 1000)
  const results = await Promise.all(
    CAMERAS.map((camera) =>
      camera.kind === 'bus'
        ? post(camera.id, { bus_id: camera.id, passenger_count: drift(camera.id, 55), timestamp })
        : post(camera.id, { station_id: camera.id, passenger_count: drift(camera.id, 30), is_camera_blocked: false, timestamp }),
    ),
  )
  const ok = results.filter(Boolean).length
  const summary = CAMERAS.map((c) => `${c.id}=${counts.get(c.id)}`).join(' ')
  console.info(`[${new Date().toLocaleTimeString('vi-VN')}] ${ok}/${results.length} sent · ${summary}`)
}

async function main() {
  console.info(`Simulating ${CAMERAS.length} cameras → ${BASE_URL}/api/telemetry`)
  if (process.argv.includes('--assist')) {
    const res = await fetch(`${BASE_URL}/api/assistance`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ stopId: 'bach-khoa', routeNumber: '08' }),
    })
    console.info(`Boarding-help request at ĐH Bách Khoa: ${res.status}`)
  }
  await tick()
  setInterval(tick, INTERVAL_MS)
}

main()
