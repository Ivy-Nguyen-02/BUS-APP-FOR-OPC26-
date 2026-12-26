import 'server-only'

import { eq } from 'drizzle-orm'
import QRCode from 'qrcode'
import { decrypt } from '@/lib/auth/secret'
import type { BoardingPassAnswer } from '@/lib/boarding-pass'
import { getDb } from '@/lib/db'
import { passengers } from '@/lib/db/schema'
import { getPassengerSession } from '@/lib/passenger-auth'

/** The signed-in rider's own code, with the same content as the QR printed on the CCCD, which the scanners on the bus read. */
export async function getBoardingPass(): Promise<BoardingPassAnswer> {
  const passenger = await getPassengerSession()
  if (!passenger) return { status: 'signed-out' }
  const [row] = passenger.cccdLinked
    ? await getDb().select({ sealed: passengers.cccdQrEncrypted }).from(passengers).where(eq(passengers.id, passenger.id)).limit(1)
    : []
  if (!row?.sealed) return { status: 'no-cccd' }
  const svg = await QRCode.toString(decrypt('cccd-qr', row.sealed), { type: 'svg', errorCorrectionLevel: 'M', margin: 2 })
  const { fullName, cccdLinked, cccdLast4, dateOfBirth, studentStatus, studentSchool } = passenger
  return { status: 'ready', pass: { fullName, cccdLinked, cccdLast4, dateOfBirth, studentStatus, studentSchool, svg } }
}
