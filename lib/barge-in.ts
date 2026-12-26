import { interpretHeardAnswer } from './boarding-dialogue'
import { parseSpokenNumber } from './speech-text'
import { interpretHeard } from './voice-command'

// Lets the rider talk over the app's voice. The microphone also hears that voice from the loudspeaker, so what the app
// has just read is taken out of what was heard. No browser or phone API here: shared with the Android app.

/** How long after it was read a sentence can still come back through the microphone. */
export const ECHO_MS = 5000
/** The rider is taken to be still talking for this long after the last words heard. */
export const TALKING_MS = 2500
/** Time to act on what the rider said. When nothing comes of it, the voice reads on from where it stopped. */
export const RESUME_MS = 800

const toWords = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
/** Recognisers write tones and numbers their own way: "08" comes back as "8". */
const key = (word: string) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/^0+(?=\d)/, '')

export type RiderWords = {
  /** What the rider said, '' when it was all the app's own voice. */
  text: string
  /** Some of what was heard was the app's own voice. */
  echo: boolean
}

/** Takes the app's own words, read a moment ago, out of what the microphone heard. */
export function riderWords(heard: string, justRead: string): RiderWords {
  const words = toWords(heard)
  const own = toWords(justRead).map(key)
  const keys = words.map(key)

  /** Runs of words that follow each other in what was read. */
  const runs: { from: number; to: number }[] = []
  for (let i = 0; i < keys.length; ) {
    let longest = 0
    for (let j = 0; j < own.length; j++) {
      let n = 0
      while (i + n < keys.length && j + n < own.length && keys[i + n] === own[j + n]) n++
      longest = Math.max(longest, n)
    }
    if (longest >= 2 || (longest === 1 && keys.length === 1)) {
      runs.push({ from: i, to: i + longest })
      i += longest
    } else i++
  }
  if (runs.length === 0) return { text: heard.trim(), echo: false }

  const shared = runs.reduce((sum, r) => sum + r.to - r.from, 0)
  // "đi đến chợ Bến Thành" shares two words with "Bạn đi đến trạm": that is no echo.
  if (shared <= 2 && words.length - shared >= 2 && runs[0].from === 0) return { text: heard.trim(), echo: false }
  // The voice stops when the rider starts, so their words come last. Odd words in between were misheard.
  const last = runs[runs.length - 1].to
  const after = words.slice(last)
  return { text: (after.length > 0 ? after : words.slice(0, runs[0].from)).join(' '), echo: true }
}

/** Whether these words are something the app can act on. */
function isRequest(text: string) {
  if (interpretHeard(text, false) || interpretHeardAnswer(text)) return true
  return text.split(' ').length <= 2 && parseSpokenNumber(text) !== null
}

/**
 * Whether the voice should stop for this. Any few words do; `strict`, once it has stopped for nothing, asks for a request,
 * so that people talking at a stop do not keep cutting it off.
 */
export function interrupts({ text, echo }: RiderWords, strict: boolean) {
  if (!text) return false
  return isRequest(text) || (!strict && text.split(' ').length >= (echo ? 3 : 2))
}

/**
 * How long words must stay the same before they are acted on, without waiting for the recogniser to call them final: phones
 * take seconds for that. A name may still go on ("đi chợ… Bến Thành"), so it gets longer than a whole command.
 */
export function settleMs(text: string) {
  const command = interpretHeard(text, false)
  // "Lên xe" may be followed by a number.
  const whole = (command && command.kind !== 'go') || (interpretHeardAnswer(text) && !/xe$/i.test(text.trim()))
  return whole ? 700 : 1100
}

/** How often the loudness of the microphone is looked at. */
export const LEVEL_MS = 50
/** The echo canceller needs a moment before it takes the app's own voice out. */
const SETTLE_MS = 600
/** Quieter than this is never a rider speaking to their phone. */
const MIN_LEVEL = 0.02
/** Louder than what is left of the app's own voice and the street by this much. */
const ABOVE = 3.5

/**
 * Tells from loudness alone that somebody started to talk, for phones that cannot recognise words while they play sound.
 * What it hears without a rider becomes the background, so a noisy street does not stop the voice.
 */
export class TalkDetector {
  private levels: boolean[] = []
  private background = 0
  private heardMs = 0
  /** `misses`: how often it was wrong lately, which makes it harder to convince. */
  constructor(private readonly misses = 0) {}

  /** Takes the loudness (0 to 1) of the last LEVEL_MS. True once somebody is talking. */
  push(level: number) {
    this.heardMs += LEVEL_MS
    const loud = level > Math.max(MIN_LEVEL, this.background * ABOVE) * (1 + this.misses / 2)
    // Loud sounds count for little, or the rider would become the background.
    const share = this.heardMs <= SETTLE_MS ? 0.3 : loud ? 0.01 : 0.1
    this.background += (level - this.background) * share
    if (this.heardMs <= SETTLE_MS) return false
    this.levels.push(loud)
    if (this.levels.length > 10) this.levels.shift()
    // A cough or a horn is over sooner.
    return this.levels.filter(Boolean).length >= Math.min(9, 6 + this.misses)
  }
}
