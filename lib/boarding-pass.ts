/** What the phone shows to the scanner on the bus. `svg` holds the CCCD code: never store or cache it. */
export type BoardingPass = {
  fullName: string
  cccdLinked: boolean
  cccdLast4: string | null
  dateOfBirth: string | null
  studentStatus: 'none' | 'pending' | 'verified'
  studentSchool: string | null
  svg: string
}

export type BoardingPassAnswer = { status: 'ready'; pass: BoardingPass } | { status: 'signed-out' } | { status: 'no-cccd' }

/** From this long before the bus, the screen is kept on: a locked phone cannot open anything by itself. */
export const KEEP_ON_SEC = 5 * 60
/** Where the code closes by itself, it stays long enough to get on with a queue at the door. */
export const PASS_OPEN_MS = 90_000
