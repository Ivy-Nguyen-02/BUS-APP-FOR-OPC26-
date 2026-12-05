/**
 * The QR code on the front of a chip-based CCCD (citizen ID card) holds one line:
 *   <12-digit CCCD>|<old 9-digit CMND or empty>|<full name>|<date of birth ddmmyyyy>|<gender>|<address>|<issue date ddmmyyyy>
 */
export type CccdData = {
  number: string
  fullName: string
  /** "YYYY-MM-DD" */
  dateOfBirth: string
  gender: string
}

function parseDate(ddmmyyyy: string) {
  if (!/^\d{8}$/.test(ddmmyyyy)) return null
  const [d, m, y] = [ddmmyyyy.slice(0, 2), ddmmyyyy.slice(2, 4), ddmmyyyy.slice(4)]
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(d) || date > new Date()) return null
  return `${y}-${m}-${d}`
}

export function parseCccdQr(text: string): CccdData | null {
  const parts = text.trim().split('|')
  if (parts.length < 6) return null
  const [number, , fullName, dob, gender] = parts
  const dateOfBirth = parseDate(dob ?? '')
  if (!/^\d{12}$/.test(number) || !fullName?.trim() || !dateOfBirth) return null
  return { number, fullName: fullName.trim(), dateOfBirth, gender: (gender ?? '').trim() }
}

export function ageOn(dateOfBirth: string, today = new Date()) {
  const [y, m, d] = dateOfBirth.split('-').map(Number)
  let age = today.getFullYear() - y
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1
  return age
}

/** Clearly fake card used by the "sample CCCD" button in local development only. */
export const SAMPLE_CCCD_QR = '079203001234||Nguyễn Văn An|15082003|Nam|268 Lý Thường Kiệt, Phường 14, Quận 10, TP. Hồ Chí Minh|01012022'
