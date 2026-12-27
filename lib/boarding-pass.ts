/** What the phone shows to the scanner on the bus. `svg` holds the CCCD code: never store or cache it. */
export type BoardingPass = {
  fullName: string
  cccdLinked: boolean
  cccdLast4: string | null
  dateOfBirth: string | null
  studentStatus: 'none' | 'pending' | 'verified'
  studentSchool: string | null
  svg: string
  /** Nobody's code, only to show how it works on a simulated bus. */
  sample?: true
}

export type BoardingPassAnswer = { status: 'ready'; pass: BoardingPass } | { status: 'signed-out' } | { status: 'no-cccd' }

/** Opened on simulated buses for riders without a code of their own. The scanners do not accept it. */
export const SAMPLE_PASS: BoardingPass = {
  fullName: 'Mã mẫu',
  cccdLinked: false,
  cccdLast4: null,
  dateOfBirth: null,
  studentStatus: 'none',
  studentSchool: null,
  sample: true,
  svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 25" shape-rendering="crispEdges"><path fill="#ffffff" d="M0 0h25v25H0z"/><path stroke="#000000" d="M2 2.5h7m1 0h5m1 0h7M2 3.5h1m5 0h1m3 0h1m1 0h1m1 0h1m5 0h1M2 4.5h1m1 0h3m1 0h1m1 0h2m1 0h2m1 0h1m1 0h3m1 0h1M2 5.5h1m1 0h3m1 0h1m2 0h1m1 0h1m2 0h1m1 0h3m1 0h1M2 6.5h1m1 0h3m1 0h1m3 0h3m1 0h1m1 0h3m1 0h1M2 7.5h1m5 0h1m1 0h1m2 0h2m1 0h1m5 0h1M2 8.5h7m1 0h1m1 0h1m1 0h1m1 0h7M11 9.5h1m2 0h1M2 10.5h1m1 0h1m3 0h2m1 0h1m5 0h1m2 0h1m1 0h1M2 11.5h3m2 0h1m1 0h1m3 0h1m1 0h4m3 0h1M2 12.5h1m1 0h3m1 0h4m1 0h2m1 0h3m2 0h2M3 13.5h1m1 0h2m2 0h2m1 0h2m1 0h1m1 0h2m1 0h1M3 14.5h1m1 0h1m1 0h3m1 0h1m1 0h3m1 0h1m3 0h2M10 15.5h2m3 0h2m3 0h2M2 16.5h7m1 0h1m1 0h1m5 0h1M2 17.5h1m5 0h1m2 0h1m2 0h1m1 0h4m1 0h2M2 18.5h1m1 0h3m1 0h1m3 0h1m2 0h1m2 0h3m1 0h1M2 19.5h1m1 0h3m1 0h1m2 0h2m4 0h1m2 0h1M2 20.5h1m1 0h3m1 0h1m1 0h1m1 0h3m1 0h3m1 0h3M2 21.5h1m5 0h1m6 0h4m3 0h1M2 22.5h7m1 0h1m2 0h3m1 0h1m1 0h1m1 0h2"/></svg>',
}

/** The code to open for a bus: the rider's own, or the sample when they have none and the bus is simulated. */
export const passFor = (answer: BoardingPassAnswer | null, simulated: boolean) =>
  answer?.status === 'ready' ? answer.pass : answer && simulated ? SAMPLE_PASS : null

/** From this long before the bus, the screen is kept on: a locked phone cannot open anything by itself. */
export const KEEP_ON_SEC = 5 * 60
/** Where the code closes by itself, it stays long enough to get on with a queue at the door. */
export const PASS_OPEN_MS = 90_000
