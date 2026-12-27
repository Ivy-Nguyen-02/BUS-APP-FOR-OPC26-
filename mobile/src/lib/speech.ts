import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AccessibilityInfo, AppState, Platform, Vibration } from 'react-native'
import * as Speech from 'expo-speech'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition'
import { ECHO_MS, MAX_PAUSE_MS, RESUME_MS, TALKING_MS, interrupts, riderWords, settleMs, withoutEcho, wordsAfter, wordsBefore } from '@/lib/barge-in'
import { CUE, longestReadingMs, type DialogueVoice, type Overheard } from '@/lib/boarding-dialogue'
import { SAY } from '@/lib/guide-script'
import { SPEECH_RATES, type SpeechRate } from '@/lib/speech-text'
import { EXPECTED_PHRASES } from '@/lib/voice-command'
import { WARM_MS, WARM_PATH, clipPath, toClips } from '@/lib/voice-clips'
import { api, getServerUrl } from './api'
import { askMicrophone, askPermissions } from './permissions'
import { micClosedStore } from './store'

/** A value outside React that components can read and follow. */
function signal<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next: T) {
      if (next === value) return
      value = next
      listeners.forEach((listener) => listener())
    },
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

// ------------------------------------------------------------------ speaking

let lastMessage = { text: '', personal: false }
let rate: number = SPEECH_RATES.normal
/** Counts sentences, so a late event from one that was cut off is ignored. */
let current = 0
let speaking = false

export function setSpeechRate(next: SpeechRate) {
  rate = SPEECH_RATES[next] ?? SPEECH_RATES.normal
}

/** True while a sentence is still being read, or waits for the rider who talks over it. Also while the rider answers after pressing the microphone button: the app would hear itself. */
export const isSpeaking = () => speaking || (session?.pressed === true && !session.answered)

type SpeakOptions = {
  onEnd?: () => void
  remember?: boolean
  /** The sentence names a person: keep it out of addresses, logs and caches. */
  personal?: boolean
  /** The sentence asks the rider where they want to go. */
  asks?: 'place'
}

/** How long a name alone counts as the answer to "Bạn muốn đi đâu?". */
const ANSWER_MS = 20_000
let askedUntil = 0

/** True while, and shortly after, the app asks where to go. */
export const awaitsPlace = () => Date.now() < askedUntil

function startAnswerTime() {
  if (askedUntil === Infinity) askedUntil = Date.now() + ANSWER_MS
}

/** While a dialogue has the voice, the latest message of anything else waits here. */
let held = false
let waiting: [string, SpeakOptions] | null = null

/** Reads a sentence aloud, cutting off the one before. `onEnd` runs once it has been read, not when it is cut off. */
export function speak(text: string, options: SpeakOptions = {}) {
  if (held) waiting = [text, options]
  else say(text, options)
}

function say(text: string, { onEnd, remember = true, personal = false, asks }: SpeakOptions) {
  silence()
  if (session?.pressed && !session.answered) {
    // More urgent than what the rider was about to say.
    session = null
    ExpoSpeechRecognitionModule.abort()
    listening.set(false)
  }
  askedUntil = asks ? Infinity : 0
  if (remember) lastMessage = { text, personal }
  const id = ++current
  speaking = true
  void readClips(toClips(text), id, personal).then(() => {
    if (id !== current) return
    speaking = false
    startAnswerTime()
    onEnd?.()
  })
}

/** The rider is talking over the voice, which waits for what they say. */
let paused = false
/** The sentence that already stopped for nothing. */
let stoppedInVain = 0
/** The recogniser may take this long to call a sentence final, and until then repeats all of it. */
const KEEP_READ_MS = 60_000
/** Clips read a moment ago, whose sound may still come back through the microphone. */
let read: { text: string; endedAt: number }[] = []
/** The phone's own voice cannot wait, and is only used without the server: nothing is listened to during it. */
let phoneVoice = false

/** What the microphone may be hearing of the app's own voice, or has heard since `since`. */
function justRead(since = Infinity) {
  const now = Date.now()
  read = read.filter((clip) => now - clip.endedAt < KEEP_READ_MS)
  return read
    .filter((clip) => now - clip.endedAt < ECHO_MS || clip.endedAt >= since)
    .map(({ text, endedAt }) => {
      if (endedAt !== Infinity || !player || !(player.duration > 0)) return text
      // Of the clip being read, only what has been said by now.
      const words = text.split(' ')
      return words.slice(0, Math.ceil((words.length * player.currentTime) / player.duration) + 2).join(' ')
    })
    .join(' ')
}

function pauseReading() {
  if (!speaking || paused) return
  paused = true
  player?.pause()
}

function resumeReading() {
  if (!paused) return
  paused = false
  stoppedInVain = current
  if (speaking) player?.play()
}

export const repeatLastMessage = () => speak(lastMessage.text || SAY.help, { personal: lastMessage.personal })

export function stopSpeaking() {
  current++
  speaking = false
  startAnswerTime()
  silence()
}

// ------------------------------------------------------------------ the app's own voice, made by the server

/** How long a clip may take to begin before the phone's own Vietnamese voice is tried. */
const START_TIMEOUT_MS = 6000
/** Stopped halfway by the sound of another app, such as a phone call: tried again this often, and given up after a while. */
const STALL_MS = 5000
const MAX_STALL_MS = 60_000
const WATCH_MS = 500

let audioReady: Promise<void> | null = null
let player: AudioPlayer | null = null
/** Lets go of whoever waits for the clip being played. */
let interrupt: (() => void) | null = null
/** Neither the server's voice nor a Vietnamese one on the phone could be used for the last sentence. */
const voiceMissing = signal(false)

/** True when the last sentence could only be shown, not read. */
export const useVoiceMissing = () => useSyncExternalStore(voiceMissing.subscribe, voiceMissing.get)

/** Heard with the phone on silent, over quieter music. On Android media sound is never muted by silent mode. */
function prepareAudio() {
  // In the background too: during a trip the screen may be off, and what is being said is read to its end.
  audioReady ??= setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: true }).catch(() => {
    audioReady = null
  })
  return audioReady
}

/** Where to play a clip from. One that names a person is sent in the request body and comes back as data. */
async function clipSource(clip: string, personal: boolean) {
  if (!personal) {
    const server = getServerUrl()
    return server ? server + clipPath(clip) : null
  }
  const res = await api('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clip }) })
  if (!res.ok) return null
  const blob = await res.blob()
  return new Promise<string | null>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;,]*/, 'data:audio/mpeg'))
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

/** Keeps the server's voice awake while a screen that talks is open. */
export function useVoiceReady() {
  useEffect(() => {
    const wake = () => {
      if (AppState.currentState === 'active') void api(WARM_PATH).catch(() => {})
    }
    wake()
    const timer = setInterval(wake, WARM_MS)
    const state = AppState.addEventListener('change', wake)
    return () => {
      clearInterval(timer)
      state.remove()
    }
  }, [])
}

/** Plays one clip to its end. False when it could not be loaded or played. */
function playClip(next: AudioPlayer) {
  return new Promise<boolean>((resolve) => {
    player = next
    let started = false
    let putBack = false
    const finish = (ok: boolean) => {
      clearInterval(watch)
      subscription.remove()
      interrupt = null
      if (player === next) player = null
      next.remove()
      resolve(ok)
    }
    // Without this the guide would wait for the end of the sentence, and stay silent, for the rest of the trip.
    let stalled = 0
    const watch = setInterval(() => {
      if (paused || next.playing) return void (stalled = 0)
      stalled += WATCH_MS
      if (!started) return stalled >= START_TIMEOUT_MS && finish(false)
      if (stalled >= MAX_STALL_MS) finish(true)
      else if (stalled % STALL_MS === 0) next.play()
    }, WATCH_MS)
    const subscription = next.addListener('playbackStatusUpdate', (status) => {
      if (status.playing) started = true
      if (status.error) finish(false)
      else if (status.didJustFinish) finish(true)
      else if (started && !status.playing && !status.isBuffering && !paused && !putBack && Date.now() - listeningSince < SILENCED_MS) {
        // Some recognisers silence the app when they start. The voice matters more: go on, and stay deaf while it speaks.
        putBack = true
        canHearWhileSpeaking = false
        next.play()
      }
    })
    interrupt = () => finish(true)
    next.setPlaybackRate(rate)
    if (!paused) next.play()
  })
}

/** Until when TalkBack reads the title of the screen that has just opened. */
let titleUntil = 0

/** TalkBack and the app would talk at the same time: the app waits until the title has been read. */
export function waitForTitle(title: string) {
  if (usesScreenReader()) titleUntil = Date.now() + 1600 + title.length * 80
}

async function titleRead() {
  while (Date.now() < titleUntil) await new Promise((resolve) => setTimeout(resolve, titleUntil - Date.now()))
}

async function readClips(clips: string[], id: number, personal: boolean) {
  await prepareAudio()
  const load = async (clip: string) => {
    const uri = await clipSource(clip, personal).catch(() => null)
    return uri && id === current ? createAudioPlayer({ uri }, { updateInterval: 100 }) : null
  }
  let next = clips[0] ? load(clips[0]) : null
  for (let i = 0; next; i++) {
    const ready = await next
    if (i === 0) await titleRead()
    // The next sentence is loaded while this one is read.
    next = clips[i + 1] && id === current ? load(clips[i + 1]) : null
    const entry = { text: clips[i], endedAt: Infinity }
    if (ready && id === current) read.push(entry)
    const played = ready && id === current ? await playClip(ready) : false
    entry.endedAt = Date.now()
    if (id !== current || !played) {
      void next?.then((unused) => unused?.remove())
      if (id === current) await readWithPhoneVoice(clips.slice(i).join(' '), id)
      return
    }
    voiceMissing.set(false)
  }
}

/** Longer than the slowest voice takes. */
const phoneVoiceMs = (text: string) => 8000 + text.length * 150

/** Without the server: the phone's own voice, but only a Vietnamese one. An English voice cannot be understood. */
async function readWithPhoneVoice(text: string, id: number) {
  const voices = await Speech.getAvailableVoicesAsync().catch(() => [])
  if (id !== current) return
  const voice = voices.find((v) => v.language.toLowerCase().startsWith('vi'))
  voiceMissing.set(!voice)
  if (!voice) return
  // The rider had started to talk when the server's voice failed.
  paused = false
  phoneVoice = true
  await new Promise<void>((resolve) => {
    // Some phones never say that it has ended.
    const timer = setTimeout(resolve, phoneVoiceMs(text))
    const done = () => {
      clearTimeout(timer)
      resolve()
    }
    interrupt = done
    Speech.speak(text, { language: 'vi-VN', voice: voice.identifier, rate, onDone: done, onError: done })
  })
}

function silence() {
  paused = phoneVoice = false
  player?.pause()
  Speech.stop()
  interrupt?.()
  interrupt = null
}

/** A short tap for a press; for an event the rider must not miss, a pattern of on, off, on… in ms, as on the web. */
export function buzz(pattern: number | number[] = 30) {
  // Android patterns begin with a pause.
  Vibration.vibrate(typeof pattern === 'number' ? pattern : [0, ...pattern])
}

// ------------------------------------------------------------------ listening

type Heard = (text: string) => void
/**
 * For a microphone that is always on: true when the words were meant for the app. With `certain`, only when they are clear;
 * the other ways the recogniser heard them are asked about first.
 */
type Overhears = (text: string, certain: boolean) => boolean
export type ListenProblem = 'unsupported' | 'denied' | 'silence' | 'network'

/** The screen being listened for. The recogniser is one per phone, so there is at most one. */
let session: { onResult: Heard; onProblem: (problem: ListenProblem) => void; answered: boolean; /** By a button, not by the boarding dialogue. */ pressed?: boolean } | null = null
const listening = signal(false)
/** Whoever listens all the time; it hears what no `session` waits for. */
let ear: { onResult: (alternatives: string[], final: boolean) => void; onError: (code: string) => void; onEnd: () => void } | null = null
/** The recogniser itself is on; it reports 'end' a moment after being told to stop. */
let running = false

async function recogniserIdle() {
  for (let i = 0; running && i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 50))
}

ExpoSpeechRecognitionModule.addListener('result', (event) => {
  if (!session) return ear?.onResult(event.results.map((r) => r.transcript), event.isFinal)
  if (session.answered || !event.isFinal) return
  session.answered = true
  session.onResult(event.results[0]?.transcript ?? '')
})
ExpoSpeechRecognitionModule.addListener('error', (event) => {
  if (event.error === 'aborted') return
  if (!session) return ear?.onError(event.error)
  if (session.answered) return
  session.answered = true
  session.onProblem(event.error === 'not-allowed' ? 'denied' : event.error === 'network' ? 'network' : event.error === 'language-not-supported' || event.error === 'service-not-allowed' ? 'unsupported' : 'silence')
})
ExpoSpeechRecognitionModule.addListener('end', () => {
  running = false
  listening.set(false)
  // Ended without a word or an error.
  if (!session) return ear?.onEnd()
  if (!session.answered) session.onProblem('silence')
  session = null
})

const PROBLEM_SPEECH: Record<ListenProblem, string> = {
  unsupported: SAY.micUnsupported,
  denied: SAY.micDenied,
  silence: SAY.notHeard,
  network: SAY.micOffline,
}

/** Listens for one sentence in Vietnamese. Problems are spoken to the rider. */
export function useSpeechRecognition() {
  const active = useSyncExternalStore(listening.subscribe, listening.get)
  const [transcript, setTranscript] = useState('')
  const [problem, setProblem] = useState<ListenProblem | null>(null)
  const mounted = useRef(true)
  const mine = useRef<typeof session>(null)
  useEffect(() => {
    mounted.current = true
    return () => {
      // The screen is gone: what is heard from now on is not for it.
      mounted.current = false
      if (!session || session !== mine.current) return
      session = null
      if (running) ExpoSpeechRecognitionModule.abort()
      listening.set(false)
    }
  }, [])

  const start = useCallback(async (onResult: Heard) => {
    const fail = (p: ListenProblem) => {
      if (!mounted.current) return
      setProblem(p)
      speak(PROBLEM_SPEECH[p], { remember: false })
    }
    // Pressed again while listening: take what has been said so far.
    if (session) return ExpoSpeechRecognitionModule.stop()
    stopSpeaking()
    setTranscript('')
    setProblem(null)
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) return fail('unsupported')
    const granted = await askMicrophone()
    if (!mounted.current) return
    micRefused.set(!granted)
    if (!granted) return fail('denied')
    await recogniserIdle()
    if (!mounted.current || session) return
    session = mine.current = {
      answered: false,
      pressed: true,
      onProblem: fail,
      onResult: (text) => {
        if (!mounted.current) return
        if (!text.trim()) return fail('silence')
        setTranscript(text)
        onResult(text)
      },
    }
    listening.set(true)
    running = true
    ExpoSpeechRecognitionModule.start({ lang: 'vi-VN', interimResults: false, maxAlternatives: 1, contextualStrings: EXPECTED_PHRASES })
  }, [])

  return { listening: active, transcript, problem, start }
}

// ------------------------------------------------------------------ listening all the time

const screenReader = signal(false)
/** Settled once the phone has said whether TalkBack is on. */
export const screenReaderKnown = AccessibilityInfo.isScreenReaderEnabled().then(screenReader.set, () => {})
AccessibilityInfo.addEventListener('screenReaderChanged', screenReader.set)
export const usesScreenReader = screenReader.get

const micRefused = signal(false)
// Allowed in the phone's settings in the meantime.
AppState.addEventListener('change', (state) => {
  if (state !== 'active' || !micRefused.get()) return
  ExpoSpeechRecognitionModule.getPermissionsAsync().then(({ granted }) => micRefused.set(!granted), () => {})
})

/** From Android 13 on a phone can go on listening; before, each few seconds it would stop and beep. */
const CAN_STAY_OPEN = Platform.OS === 'android' && Number(Platform.Version) >= 33
/** A phone that refused, for lack of Vietnamese, is not tried again for this long. */
const CLOSED_MS = 24 * 60 * 60 * 1000
const MAX_REFUSALS = 3
const canStayOpen = () => CAN_STAY_OPEN && Date.now() - micClosedStore.get() > CLOSED_MS

/** How the rider can speak to the app: at any time, after pressing a button, or not at all. */
export async function microphoneUse(): Promise<'open' | 'button' | 'denied' | 'unsupported'> {
  if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) return 'unsupported'
  const { granted } = await ExpoSpeechRecognitionModule.getPermissionsAsync()
  if (!granted) return 'denied'
  return canStayOpen() && !usesScreenReader() ? 'open' : 'button'
}

export type VoiceControlState = 'off' | 'listening' | 'speaking' | 'offline'

/**
 * Google's recogniser leaves the voice playing: the library records by itself and asks for no audio focus. Another maker's
 * may not; then the rider stops the voice with a touch until the app is opened again.
 */
let canHearWhileSpeaking = true
/** When the recogniser was last started, in ms, and how soon after that it would have silenced the voice. */
let listeningSince = 0
const SILENCED_MS = 1500
/** Whether the rider can stop the voice by talking. */
export const canInterrupt = () => canHearWhileSpeaking

/** How long after the voice has ended its last words may still be on their way through the recogniser. */
const ECHO_LAG_MS = 600
/** After this long nothing heard is the app's own voice any more. */
const ECHO_LATE_MS = 1500
/** A session this old is started afresh in a quiet moment: some phones stop hearing without saying so. */
const SESSION_MS = 180_000
const QUIET_MS = 5000
/** Phones report what they hear in larger steps than browsers do, so a sentence gets a little longer to go on. */
const SETTLE_EXTRA_MS = 300

/** While the boarding question is read, it alone gets what the rider says. */
let overhear: { isAnswer: (heard: string) => boolean; answer: (heard: Overheard) => void; cancel: () => void } | null = null
/** Ends the session that listens during the voice, before another one starts. */
let endOverhearing: (() => void) | null = null

/**
 * Keeps listening while the screen is open, and starts again whenever the phone ends the session. The rider can talk over
 * the voice: it stops as soon as they start, and reads on when they wanted nothing. The app's own words, heard back from
 * the loudspeaker, are taken out (lib/barge-in.ts). It leaves the microphone to the boarding dialogue when that listens
 * for itself.
 * `hears` is false where the rider has to press a button to speak: on older phones, without permission, and with
 * TalkBack, which reads the names of the buttons aloud ("Về nhà") and would be obeyed.
 * `speaks` is false when even the button is of no use.
 */
export function useVoiceControl(onHeard: Overhears): { hears: boolean; speaks: boolean; state: VoiceControlState } {
  const talkBack = useSyncExternalStore(screenReader.subscribe, screenReader.get)
  const refused = useSyncExternalStore(micRefused.subscribe, micRefused.get)
  const [unusable, setUnusable] = useState(() => !canStayOpen() || !ExpoSpeechRecognitionModule.isRecognitionAvailable())
  const [state, setState] = useState<VoiceControlState>('off')
  const hears = !unusable && !talkBack && !refused
  const handler = useRef(onHeard)
  useEffect(() => {
    handler.current = onHeard
  })

  useEffect(() => {
    if (!hears) return
    let allowed = false
    let over = false
    /** Our own session is on. */
    let active = false
    let startedAt = 0
    /** When it was told to stop; the phone confirms that with 'end'. */
    let stoppedAt = 0
    let nextTry = 0
    let retryMs = 0
    let refusals = 0
    /** The app spoke during this session, so it may have heard the app's own voice. */
    let overVoice = false
    /** Since when the recogniser has been hearing the sentence it reports now. */
    let sentenceSince = 0
    /** When the voice fell silent; Infinity while it speaks, 0 once its echo has come through. */
    let voiceEndedAt = 0
    /** When the first words of this sentence came in. */
    let firstAt = 0
    let lastAt = 0
    /** All of this sentence so far. */
    let soFar = ''
    /** Its beginning that was the app's own voice, or has been acted on. */
    let dealt = ''
    /** Its beginning that meant nothing to the app: people talking nearby, before the rider spoke. */
    let passed = ''
    let pausedAt = 0
    /** The last error was about the network. */
    let offline = false
    let resumeTimer: ReturnType<typeof setTimeout> | undefined
    /** Until then the rider is taken to be talking over the voice. */
    let talkingUntil = 0

    function resumeAfter(ms: number) {
      clearTimeout(resumeTimer)
      resumeTimer = setTimeout(resumeReading, ms)
    }

    /** Obeys the first of these that means something to the app. */
    function act(said: string[]) {
      const ways = [...new Set(said)].filter(Boolean)
      return (ways.length > 1 && ways.some((text) => handler.current(text, true))) || ways.some((text) => handler.current(text, false))
    }

    /** Acts on what was heard so far once nothing is added to it, without waiting for the phone to call it final. */
    let settling: { said: string[]; timer: ReturnType<typeof setTimeout>; done: boolean } | null = null
    function unsettle() {
      clearTimeout(settling?.timer)
      settling = null
    }
    function settle(ways: string[]) {
      const said = ways.filter(Boolean)
      if (said.length === 0 || settling?.said.join('|') === said.join('|')) return
      unsettle()
      const sentence = soFar
      const mine = {
        said,
        done: false,
        timer: setTimeout(() => {
          mine.done = true
          if (!active || stoppedAt) return
          if (!act(said)) return void (passed = sentence)
          // Heard again when it is called final, perhaps with more after it.
          dealt = sentence
          passed = ''
          talkingUntil = 0
          resumeAfter(RESUME_MS)
        }, Math.min(...said.map(settleMs)) + SETTLE_EXTRA_MS),
      }
      settling = mine
    }

    const echoing = () => voiceEndedAt > 0 && Date.now() < voiceEndedAt + ECHO_LATE_MS

    function newSentence() {
      unsettle()
      soFar = dealt = passed = ''
      sentenceSince = Date.now()
      // The rest of what the app said may come as a sentence of its own.
      overVoice = speaking || echoing()
    }

    /** What is new in this sentence, and what is new since people nearby were talking. */
    const added = (text: string) => [...wordsAfter(text, dealt), ...(passed ? wordsAfter(text, passed) : [])]

    /** Words heard while the app speaks. As in lib/speech.ts. */
    function heardOverVoice(alternatives: string[], final: boolean) {
      const own = justRead(sentenceSince)
      if (overhear) {
        const words = riderWords(alternatives[0], own)
        // Without the app's own words nothing is left of a plain "có": then it is asked for after the tone.
        const sure = words.text !== '' && overhear.isAnswer(words.text)
        if (final && (sure || overhear.isAnswer(alternatives[0]))) overhear.answer({ text: sure ? words.text : alternatives[0], sure })
        return
      }
      if (held) return
      const words = added(alternatives[0]).map((text) => riderWords(text, own))
      const asks = words.some((w) => interrupts(w, true))
      const talking = Date.now() < talkingUntil
      if (!talking && !asks && !words.some((w) => interrupts(w, stoppedInVain === current))) return
      if (!paused) pausedAt = Date.now()
      else if (!asks && Date.now() - pausedAt > MAX_PAUSE_MS) {
        // People talking nearby: what the app has to say matters more.
        passed = soFar
        talkingUntil = 0
        clearTimeout(resumeTimer)
        return resumeReading()
      }
      pauseReading()
      talkingUntil = final ? 0 : Date.now() + TALKING_MS
      resumeAfter(final ? RESUME_MS : TALKING_MS)
      if (final) act(alternatives.flatMap((text) => added(text).map((left) => riderWords(left, own).text)))
      else settle(words.map((w) => w.text))
    }

    /** What the rider said after the app has spoken, or without it. */
    function heardAlone(alternatives: string[], final: boolean) {
      const own = overVoice ? justRead(sentenceSince) : ''
      const said = alternatives.flatMap((text) => added(text).map((left) => (overVoice ? withoutEcho(left, own, firstAt >= voiceEndedAt) : left)))
      if (final) act(said)
      else settle(said)
    }

    /** From here on everything that is added is the rider's. */
    function echoOver() {
      if (overVoice && soFar) {
        const [left = ''] = wordsAfter(soFar, dealt)
        dealt = wordsBefore(soFar, withoutEcho(left, justRead(sentenceSince), firstAt >= voiceEndedAt))
      }
      voiceEndedAt = 0
      overVoice = false
    }

    const idleState = (): VoiceControlState => (retryMs === 0 ? 'listening' : offline ? 'offline' : 'off')

    function giveUp() {
      if (over) return
      micClosedStore.set(Date.now())
      setUnusable(true)
    }

    const mine: NonNullable<typeof ear> = {
      onResult(all, final) {
        const alternatives = all.map((text) => text.trim()).filter(Boolean)
        if (!active || stoppedAt || alternatives.length === 0) return
        retryMs = refusals = 0
        offline = false
        lastAt = Date.now()
        if (!soFar) firstAt = lastAt
        soFar = alternatives[0]
        if (speaking) {
          overVoice = true
          heardOverVoice(alternatives, final)
        } else if (final || !voiceEndedAt || lastAt - voiceEndedAt >= ECHO_LAG_MS) heardAlone(alternatives, final)
        if (final) newSentence()
      },
      onError(code) {
        if (code === 'not-allowed') micRefused.set(true)
        else if (code === 'service-not-allowed') giveUp()
        else if (code === 'no-speech' || code === 'speech-timeout') retryMs = refusals = 0
        else {
          // Offline, or another app has the microphone, such as a phone call.
          retryMs = Math.min(retryMs * 2 || 2000, 30_000)
          offline = code === 'network' || code === 'language-not-supported'
          // Not over what is being read: it is shown, and said, once that has ended.
          if (!speaking) setState(idleState())
          // Also what a phone without Vietnamese on it says when it is offline: only believed while our server answers.
          if (code === 'language-not-supported') api('/api/live').then(() => ++refusals >= MAX_REFUSALS && giveUp(), () => {})
        }
      },
      onEnd() {
        // It gave up without calling the last words final.
        const left = settling && !settling.done ? settling.said : []
        active = false
        voiceEndedAt = 0
        newSentence()
        overVoice = false
        stoppedAt = talkingUntil = 0
        nextTry = Date.now() + Math.max(retryMs, 100)
        act(left)
      },
    }
    ear = mine

    function stop() {
      unsettle()
      stoppedAt = Date.now()
      ExpoSpeechRecognitionModule.abort()
    }

    function tick() {
      if (active && stoppedAt && Date.now() - stoppedAt > 1500) {
        // The phone never confirmed.
        running = false
        mine.onEnd()
      }
      const duringVoice = canHearWhileSpeaking && speaking && !phoneVoice && (!held || overhear !== null)
      if (session || AppState.currentState !== 'active' || ((speaking || held) && !duringVoice)) {
        if (active && !stoppedAt) stop()
      } else if (!active && !running && allowed && Date.now() >= nextTry) {
        active = running = true
        startedAt = listeningSince = sentenceSince = Date.now()
        // `continuous` also keeps the phone from beeping at every start.
        ExpoSpeechRecognitionModule.start({ lang: 'vi-VN', interimResults: true, continuous: true, maxAlternatives: 3, contextualStrings: EXPECTED_PHRASES })
        if (!speaking) setState(idleState())
      } else if (active && !stoppedAt && retryMs > 0 && Date.now() - startedAt > 5000) {
        // The phone accepted it this time, although nobody has said anything yet.
        retryMs = refusals = 0
      } else if (active && !stoppedAt && !speaking && Date.now() - Math.max(startedAt + SESSION_MS - QUIET_MS, lastAt, voiceEndedAt) > QUIET_MS) stop()
      // The microphone stays on after a sentence: closing it for a moment would miss the start of the answer.
      if (active && speaking) {
        overVoice = true
        voiceEndedAt = Infinity
      } else if (voiceEndedAt === Infinity) voiceEndedAt = Date.now()
      else if (voiceEndedAt && !echoing()) echoOver()
      else if (voiceEndedAt && soFar && Date.now() - voiceEndedAt >= ECHO_LAG_MS) heardAlone([soFar], false)
      if (speaking) setState('speaking')
      else if (active && !stoppedAt) setState(idleState())
    }
    const end = () => {
      if (active && !stoppedAt) stop()
    }
    endOverhearing = end
    const timer = setInterval(tick, 150)
    void askPermissions().then(() => ExpoSpeechRecognitionModule.getPermissionsAsync()).then(
      ({ granted }) => {
        if (over) return
        if (granted) allowed = true
        else micRefused.set(true)
      },
      () => !over && setUnusable(true),
    )
    return () => {
      over = true
      clearInterval(timer)
      clearTimeout(resumeTimer)
      unsettle()
      resumeReading()
      end()
      if (endOverhearing === end) endOverhearing = null
      if (ear === mine) ear = null
      setState('off')
    }
  }, [hears])

  return { hears, speaks: hears || (!refused && ExpoSpeechRecognitionModule.isRecognitionAvailable()), state }
}

// ------------------------------------------------------------------ the boarding dialogue

let cuePlayer: AudioPlayer | null = null

/** A short tone: "speak now". Resolves when it has ended, so the microphone does not hear it. */
async function playCue() {
  try {
    if (!cuePlayer) {
      await prepareAudio()
      cuePlayer = createAudioPlayer(require('../../assets/cue.wav'))
    }
    await cuePlayer.seekTo(0)
    cuePlayer.play()
  } catch {
    // No sound output: the rider can still answer.
  }
  await new Promise((resolve) => setTimeout(resolve, CUE.ms + 100))
}

async function listenOnce(timeoutMs: number): Promise<string | null> {
  const permission = await ExpoSpeechRecognitionModule.getPermissionsAsync()
  if (!permission.granted) return null
  await recogniserIdle()
  return new Promise((resolve) => {
    const finish = (heard: string | null) => {
      clearTimeout(soft)
      clearTimeout(hard)
      if (session === mine) session = null
      resolve(heard)
    }
    const mine: NonNullable<typeof session> = {
      answered: false,
      onResult: finish,
      onProblem: (problem) => finish(problem === 'silence' ? '' : null),
    }
    // Time is up: take what was said so far, and give up if the phone does not answer.
    const soft = setTimeout(() => ExpoSpeechRecognitionModule.stop(), timeoutMs)
    const hard = setTimeout(() => {
      ExpoSpeechRecognitionModule.abort()
      finish('')
    }, timeoutMs + 1500)
    session = mine
    listening.set(true)
    running = true
    ExpoSpeechRecognitionModule.start({ lang: 'vi-VN', interimResults: false, continuous: false, maxAlternatives: 1 })
  })
}

export const dialogueVoice: DialogueVoice = {
  canListen: () => ExpoSpeechRecognitionModule.isRecognitionAvailable(),
  hold() {
    held = true
  },
  release() {
    held = false
    const next = waiting
    waiting = null
    if (next) say(...next)
  },
  say: (text) =>
    new Promise((resolve) => {
      const timer = setTimeout(resolve, longestReadingMs(text))
      say(text, {
        onEnd: () => {
          clearTimeout(timer)
          resolve()
        },
      })
    }),
  ask: (text, isAnswer) =>
    new Promise((resolve) => {
      const finish = (heard: Overheard | null) => {
        clearTimeout(timer)
        overhear = null
        endOverhearing?.()
        resolve(heard)
      }
      const timer = setTimeout(() => finish(null), longestReadingMs(text))
      overhear = {
        isAnswer,
        answer: (heard) => {
          stopSpeaking()
          finish(heard)
        },
        cancel: () => finish(null),
      }
      say(text, { onEnd: () => finish(null) })
    }),
  cue: playCue,
  listen: listenOnce,
  stopListening() {
    overhear?.cancel()
    if (running) ExpoSpeechRecognitionModule.abort()
  },
}
