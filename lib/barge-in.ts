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
/** The voice does not wait longer than this for people who say nothing it can act on. */
export const MAX_PAUSE_MS = 4000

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

/**
 * How many words at the start of what was heard are the app's own, once it has finished speaking. The voice comes back up
 * to its last words. The longest match counts: in "bạn nói quay lại, quay lại" the second "quay lại" is the rider's.
 */
function echoLength(keys: string[], own: string[]) {
  let best = 0
  let length = 0
  for (let to = 1; to <= keys.length; to++) {
    // The last word may not have been caught, or misheard when it is the only one after that.
    for (const end of [own.length, own.length - 1]) {
      let n = 0
      while (n < to && n < end && keys[to - 1 - n] === own[end - 1 - n]) n++
      if (n < 2 || n < best) continue
      best = n
      length = end < own.length && to === keys.length - 1 ? to + 1 : to
    }
  }
  return length
}

/** The voice that comes back after the app has fallen silent is at most this many of its last words. */
const LATE_WORDS = 8

/**
 * What the rider said in a sentence whose beginning may be the app's voice, which has just ended. `late` when none of it was
 * heard before that end: then an answer such as "số 2" is no echo, although the app has read it out a moment ago.
 */
export function withoutEcho(heard: string, justRead: string, late: boolean) {
  const words = toWords(heard)
  const own = toWords(justRead)
  const echo = echoLength(words.map(key), own.map(key))
  if (echo > 0) return words.slice(echo).join(' ')
  return riderWords(heard, (late ? own.slice(-LATE_WORDS) : own).join(' ')).text
}

/**
 * What came after `before`, the words at the start of a sentence that have been dealt with. Recognisers rewrite those
 * ("số hai" becomes "2"), so there may be two ways to cut; none when nothing was added.
 */
export function wordsAfter(sentence: string, before: string): string[] {
  const done = toWords(before)
  if (done.length === 0) return [sentence.trim()]
  const words = toWords(sentence)
  if (words.length <= done.length) return []
  const cuts = done.every((word, i) => key(word) === key(words[i])) ? [done.length] : [done.length, done.length - 1]
  return cuts.map((cut) => words.slice(cut).join(' '))
}

/** The part of `sentence` before `rest`, its last words; all of it when it does not end so. */
export function wordsBefore(sentence: string, rest: string) {
  const words = toWords(sentence)
  const last = toWords(rest)
  const cut = words.length - last.length
  return last.every((word, i) => word === words[cut + i]) ? words.slice(0, cut).join(' ') : sentence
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
