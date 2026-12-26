import { SAY } from './guide-script'
import { TIME_SCALE, isCityTrip, type Arrival } from './live-arrivals'

// Asks a visually impaired rider, hands-free, whether they board the bus that is coming.
// No browser or phone API here: the web and the Android app each pass in their own voice.

/** Real seconds the whole dialogue may take, with one retry. */
const DIALOGUE_SEC = 30
/** Asked two minutes ahead; on the sped-up demo clock that is too short to answer, so never later than DIALOGUE_SEC. */
const ASK_AHEAD_SEC = Math.max(120 / TIME_SCALE, DIALOGUE_SEC)
const ASK_AHEAD_REAL_SEC = 120
export const LISTEN_MS = 5000
/** The tone that says "speak now". */
export const CUE = { hz: 880, ms: 150 }

export const VIBRATE_YES = [100, 50, 100]
export const VIBRATE_NO = 200

export function shouldAsk(a: Arrival) {
  return a.status === 'at-stop' || a.etaSec <= (isCityTrip(a.tripKey) ? ASK_AHEAD_REAL_SEC : ASK_AHEAD_SEC)
}

export type Answer = 'yes' | 'no'

/** What the rider answered, or null when it is not clear enough to act on. */
export function interpretAnswer(spoken: string): Answer | null {
  const text = ` ${spoken.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  const has = (...phrases: string[]) => phrases.some((p) => text.includes(` ${p} `))
  // "Bao lâu nữa có xe" holds a "có", but asks something else.
  if (has('bao lâu', 'mấy phút', 'mấy giờ', 'xe nào', 'khi nào', 'chừng nào')) return null
  if (has('không biết', 'không nghe', 'chưa nghe', 'không rõ', 'chưa rõ')) return null
  const no = has('không', 'hủy', 'huỷ', 'bỏ qua', 'bỏ', 'khỏi', 'thôi', 'chưa', 'đừng')
  const yes = has('có', 'xác nhận', 'lên xe', 'đúng rồi', 'đúng', 'đồng ý')
  if (no) {
    // "không lên xe", "hủy xác nhận" are a no; "có… không…" could be either, so ask again.
    const negated = /^ (dạ |ừ |vâng |tôi |mình |em )*(không|hủy|huỷ|bỏ|khỏi|thôi|chưa|đừng) /.test(text) || /(không|chưa|đừng|khỏi) (muốn |đi )*(lên|có|đúng|xác nhận|đồng ý) /.test(text)
    return negated || !yes ? 'no' : null
  }
  return yes || has('ừ', 'vâng', 'dạ', 'ok', 'được') ? 'yes' : null
}

/** The same for a microphone that is always on: only a sentence that is nothing but an answer. */
export function interpretHeardAnswer(spoken: string): Answer | null {
  const text = ` ${spoken.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  const isAnswer = /^ (?:(?:dạ|ừ|vâng|tôi|mình|em|con|cháu|thôi) )*(?:có|không|đúng|đồng ý|xác nhận|lên|hủy|huỷ|bỏ qua|khỏi|chưa|ừ|vâng|dạ|thôi)(?: (?:có|không|chưa|tôi|mình|em|con|cháu|lên|xe|này|ạ|nhé|nha|đi|rồi|cần|đâu|muốn))* $/u.test(text)
  return isAnswer ? interpretAnswer(spoken) : null
}

/** `sure` is false when the words may have been the app's own, heard back: "có" is also in the question. */
export type Overheard = { text: string; sure: boolean }

export type DialogueVoice = {
  /** False when speech cannot be recognised here; the rider then answers with the two buttons. */
  canListen: () => boolean
  /** Until released, nothing but this dialogue speaks, so the microphone never hears another message. */
  hold: () => void
  release: () => void
  /** Resolves once the sentence has been read to the end. */
  say: (text: string) => Promise<void>
  /**
   * Reads the question while listening for the rider talking over it. Resolves with what they said as soon as
   * `isAnswer` accepts it, which also stops the voice, or with null once the question has been read to the end.
   */
  ask?: (text: string, isAnswer: (heard: string) => boolean) => Promise<Overheard | null>
  cue: () => Promise<void>
  /** What was heard ('' for nothing), or null when the microphone cannot be used. */
  listen: (timeoutMs: number) => Promise<string | null>
  stopListening: () => void
}

export type DialogueStage = 'asking' | 'listening' | 'buttons'

type Options = {
  route: string
  atStop: boolean
  /** The bus is simulated, which the rider is told. */
  simulated: boolean
  voice: DialogueVoice
  onStage: (stage: DialogueStage) => void
  onAnswer: (answer: Answer, method: 'voice' | 'button') => void
  /** The last sentence has been read; other announcements may go on. */
  onEnd: () => void
}

/** Runs the dialogue. `answer` is for the two buttons, `cancel` for when the bus has left or the screen closes. */
export function startBoardingDialogue({ route, atStop, simulated, voice, onStage, onAnswer, onEnd }: Options) {
  let over = false

  async function settle(answer: Answer, method: 'voice' | 'button') {
    if (over) return
    over = true
    voice.hold()
    voice.stopListening()
    onAnswer(answer, method)
    await voice.say(answer === 'yes' ? SAY.boardYes(route) : SAY.boardNo)
    voice.release()
    onEnd()
  }

  /** Reads a question. True when the rider answered before its end; an answer that may be an echo is asked for after the tone. */
  async function askAloud(text: string) {
    if (!voice.ask) {
      await voice.say(text)
      return false
    }
    const early = await voice.ask(text, (heard) => interpretHeardAnswer(heard) !== null)
    const answer = early?.sure ? interpretHeardAnswer(early.text) : null
    if (answer) await settle(answer, 'voice')
    return answer !== null
  }

  async function run() {
    voice.hold()
    const ask = SAY.askBoard(route, !simulated, atStop)
    const useButtons = SAY.answerByHand
    let fallback = `${ask} ${useButtons}`
    if (voice.canListen()) {
      onStage('asking')
      if (await askAloud(`${ask} ${SAY.answerByVoice}`)) return
      for (let attempt = 1; attempt <= 2 && !over; attempt++) {
        await voice.cue()
        if (over) return
        onStage('listening')
        const heard = await voice.listen(LISTEN_MS)
        if (over) return
        if (heard === null) {
          fallback = `${SAY.micFailed} ${useButtons}`
          break
        }
        const answer = interpretAnswer(heard)
        if (answer) return settle(answer, 'voice')
        fallback = `${SAY.notHeardTwice} ${useButtons}`
        if (attempt === 1) {
          onStage('asking')
          if (await askAloud(SAY.answerAgain)) return
        }
      }
    }
    if (over) return
    onStage('buttons')
    await voice.say(fallback)
    if (!over) voice.release()
  }

  void run()
  return {
    answer: (answer: Answer) => void settle(answer, 'button'),
    cancel() {
      if (over) return
      over = true
      voice.stopListening()
      voice.release()
    },
  }
}

/** Longest a sentence can take to read; some browsers never report that one has ended. */
export const longestReadingMs = (text: string) => 3000 + text.length * 150
