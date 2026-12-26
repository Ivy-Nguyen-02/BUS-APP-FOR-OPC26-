import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AccessibilityInfo, AppState, Platform, Vibration } from 'react-native'
import * as Speech from 'expo-speech'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition'
import { CUE, longestReadingMs, type DialogueVoice } from '@/lib/boarding-dialogue'
import { SAY } from '@/lib/guide-script'
import { SPEECH_RATES, type SpeechRate } from '@/lib/speech-text'
import { clipPath, toClips } from '@/lib/voice-clips'
import { api, getServerUrl } from './api'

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

let lastMessage = ''
let rate: number = SPEECH_RATES.normal
/** Counts sentences, so a late event from one that was cut off is ignored. */
let current = 0
let speaking = false

export function setSpeechRate(next: SpeechRate) {
  rate = SPEECH_RATES[next] ?? SPEECH_RATES.normal
}

/** True while a sentence is still being read. */
export const isSpeaking = () => speaking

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
  askedUntil = asks ? Infinity : 0
  if (remember) lastMessage = text
  const id = ++current
  speaking = true
  void readClips(toClips(text), id, personal).then(() => {
    if (id !== current) return
    speaking = false
    startAnswerTime()
    onEnd?.()
  })
}

export const repeatLastMessage = () => speak(lastMessage || SAY.help)

export function stopSpeaking() {
  current++
  speaking = false
  startAnswerTime()
  silence()
}

// ------------------------------------------------------------------ the app's own voice, made by the server

/** How long a clip may take to begin before the phone's own Vietnamese voice is tried. */
const START_TIMEOUT_MS = 6000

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
  audioReady ??= setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {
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

/** Plays one clip to its end. False when it could not be loaded or played. */
function playClip(next: AudioPlayer) {
  return new Promise<boolean>((resolve) => {
    player = next
    let started = false
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      subscription.remove()
      interrupt = null
      if (player === next) player = null
      next.remove()
      resolve(ok)
    }
    const timer = setTimeout(() => !started && finish(false), START_TIMEOUT_MS)
    const subscription = next.addListener('playbackStatusUpdate', (status) => {
      if (status.playing) started = true
      if (status.error) finish(false)
      else if (status.didJustFinish) finish(true)
    })
    interrupt = () => finish(true)
    next.setPlaybackRate(rate)
    next.play()
  })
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
    // The next sentence is loaded while this one is read.
    next = clips[i + 1] && id === current ? load(clips[i + 1]) : null
    const played = ready && id === current ? await playClip(ready) : false
    if (id !== current || !played) {
      void next?.then((unused) => unused?.remove())
      if (id === current) await readWithPhoneVoice(clips.slice(i).join(' '), id)
      return
    }
    voiceMissing.set(false)
  }
}

/** Without the server: the phone's own voice, but only a Vietnamese one. An English voice cannot be understood. */
async function readWithPhoneVoice(text: string, id: number) {
  const voices = await Speech.getAvailableVoicesAsync().catch(() => [])
  if (id !== current) return
  const voice = voices.find((v) => v.language.toLowerCase().startsWith('vi'))
  voiceMissing.set(!voice)
  if (!voice) return
  await new Promise<void>((resolve) => {
    interrupt = resolve
    Speech.speak(text, { language: 'vi-VN', voice: voice.identifier, rate, onDone: resolve, onError: () => resolve() })
  })
}

function silence() {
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
export type ListenProblem = 'unsupported' | 'denied' | 'silence' | 'network'

/** The screen being listened for. The recogniser is one per phone, so there is at most one. */
let session: { onResult: Heard; onProblem: (problem: ListenProblem) => void; answered: boolean } | null = null
const listening = signal(false)
/** Whoever listens all the time; it hears what no `session` waits for. */
let ear: { onResult: Heard; onError: (code: string) => void; onEnd: () => void } | null = null
/** The recogniser itself is on; it reports 'end' a moment after being told to stop. */
let running = false

async function recogniserIdle() {
  for (let i = 0; running && i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 50))
}

ExpoSpeechRecognitionModule.addListener('result', (event) => {
  if (!event.isFinal) return
  if (!session) return ear?.onResult(event.results[0]?.transcript ?? '')
  if (session.answered) return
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
    const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync()
    if (!mounted.current) return
    micRefused.set(!permission.granted)
    if (!permission.granted) return fail('denied')
    await recogniserIdle()
    if (!mounted.current || session) return
    session = mine.current = {
      answered: false,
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
    ExpoSpeechRecognitionModule.start({ lang: 'vi-VN', interimResults: false, maxAlternatives: 1 })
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

/** From Android 13 on a phone can go on listening; before, each few seconds it would stop and beep. */
const CAN_STAY_OPEN = Platform.OS === 'android' && Number(Platform.Version) >= 33

export type VoiceControlState = 'off' | 'listening' | 'speaking' | 'offline'

/**
 * Keeps listening while the screen is open. It is deaf while the app itself speaks, so it never obeys its own voice, and
 * while the boarding dialogue listens for itself; it starts again whenever the phone ends the session.
 * `hears` is false where the rider has to press a button to speak: on older phones, without permission, and with
 * TalkBack, which reads the names of the buttons aloud ("Về nhà") and would be obeyed.
 */
export function useVoiceControl(onHeard: Heard): { hears: boolean; state: VoiceControlState } {
  const talkBack = useSyncExternalStore(screenReader.subscribe, screenReader.get)
  const refused = useSyncExternalStore(micRefused.subscribe, micRefused.get)
  const [unusable, setUnusable] = useState(() => !CAN_STAY_OPEN || !ExpoSpeechRecognitionModule.isRecognitionAvailable())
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
    /** When it was told to stop; the phone confirms that with 'end'. */
    let stoppedAt = 0
    let nextTry = 0
    let retryMs = 0

    const mine: NonNullable<typeof ear> = {
      onResult(text) {
        if (!active || stoppedAt || speaking || !text.trim()) return
        retryMs = 0
        handler.current(text.trim())
      },
      onError(code) {
        if (code === 'not-allowed') micRefused.set(true)
        else if (code === 'language-not-supported' || code === 'service-not-allowed') setUnusable(true)
        else if (code !== 'no-speech' && code !== 'speech-timeout') {
          // Offline, or another app has the microphone, such as a phone call.
          retryMs = Math.min(retryMs * 2 || 2000, 30_000)
          if (code === 'network') setState('offline')
        }
      },
      onEnd() {
        active = false
        stoppedAt = 0
        nextTry = Date.now() + Math.max(retryMs, 300)
      },
    }
    ear = mine

    function stop() {
      stoppedAt = Date.now()
      ExpoSpeechRecognitionModule.abort()
    }

    function tick() {
      if (active && stoppedAt && Date.now() - stoppedAt > 1500) {
        // The phone never confirmed.
        running = false
        mine.onEnd()
      }
      if (speaking || held || session || AppState.currentState !== 'active') {
        if (active && !stoppedAt) stop()
        if (speaking) setState('speaking')
      } else if (!active && !running && allowed && Date.now() >= nextTry) {
        active = running = true
        // `continuous` also keeps the phone from beeping at every start.
        ExpoSpeechRecognitionModule.start({ lang: 'vi-VN', interimResults: false, continuous: true, maxAlternatives: 1 })
        setState(retryMs === 0 ? 'listening' : 'offline')
      }
    }
    const timer = setInterval(tick, 150)
    void ExpoSpeechRecognitionModule.requestPermissionsAsync().then(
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
      if (active && !stoppedAt) stop()
      if (ear === mine) ear = null
      setState('off')
    }
  }, [hears])

  return { hears, state }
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
  cue: playCue,
  listen: listenOnce,
  stopListening() {
    if (running) ExpoSpeechRecognitionModule.abort()
  },
}

/** Asks for the microphone before it is needed, so Android's question does not come up as the bus pulls in. */
export async function prepareMicrophone() {
  try {
    if (ExpoSpeechRecognitionModule.isRecognitionAvailable()) await ExpoSpeechRecognitionModule.requestPermissionsAsync()
  } catch {
    // The two buttons remain.
  }
}
