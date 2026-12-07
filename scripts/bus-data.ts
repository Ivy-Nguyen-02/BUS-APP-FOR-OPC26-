/**
 * pnpm bus:check   check data/bus/ without touching the database
 * pnpm bus:sync    check, then write data/bus/ to the database now
 *                  (pnpm dev does the same on every start; with PGlite stop pnpm dev first)
 */
import { closeDb, getDbHandle } from '@/lib/db'
import { loadBusData, syncBusData } from '@/lib/db/bus-data'
import { migrateDb } from '@/lib/db/setup'

async function main() {
  const command = process.argv[2]
  const { data, errors, warnings } = loadBusData()
  const directions = data.routes.reduce((n, r) => n + r.directions.length, 0)
  console.info(`data/bus: ${data.routes.length} tuyến, ${directions} chiều, ${data.stops.length} trạm, ${data.shapes.size} đường đi`)
  for (const w of warnings) console.warn(`  ⚠ ${w}`)
  for (const e of errors) console.error(`  ✗ ${e}`)
  if (errors.length) {
    console.error(`${errors.length} lỗi — sửa xong rồi chạy lại.`)
    process.exit(1)
  }
  console.info('  ✓ dữ liệu hợp lệ')
  if (command === 'sync') {
    await migrateDb()
    await syncBusData(getDbHandle().db, data, { force: true })
    console.info(`  ✓ đã ghi vào database (${getDbHandle().kind})`)
    await closeDb()
  } else if (command !== 'check') {
    console.error('Usage: tsx scripts/bus-data.ts <check|sync>')
    process.exit(1)
  }
}

main().catch(async (error) => {
  console.error(error)
  await closeDb()
  process.exit(1)
})
