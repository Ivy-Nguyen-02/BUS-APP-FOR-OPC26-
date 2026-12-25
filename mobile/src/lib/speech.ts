import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Vibration } from 'react-native'
import * as Speech from 'expo-speech'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition'
import { CUE, longestReadingMs, type DialogueVoice } from '@/lib/boarding-dialogue'
import { DEFAULT_HELP_MESSAGE, SPEECH_RATES, type SpeechRate } from '@/lib/speech-text'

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
const caption = signal('')

/** The sentence spoken last, to show on screen. */
export const useSpokenCaption = () => useSyncExternalStore(caption.subscribe, caption.get)

export function setSpeechRate(next: SpeechRate) {
  rate = SPEECH_RATES[next] ?? SPEECH_RATES.normal
}

/** True while a sentence is still being read. */
export const isSpeaking = () => speaking

type SpeakOptions = { onEnd?: () => void; remember?: boolean }

/** While a dialogue has the voice, the latest message of anything else waits here. */
let held = false
let waiting: [string, SpeakOptions] | null = null

/** Reads a sentence aloud, cutting off the one before. `onEnd` runs once it has been read, not when it is cut off. */
export function speak(text: string, options: SpeakOptions = {}) {
  if (held) waiting = [text, options]
  else say(text, options)
}

function say(text: string, { onEnd, remember = true }: SpeakOptions) {
  if (remember) lastMessage = text
  caption.set(text)
  const id = ++current
  speaking = true
  const finish = () => {
    if (id !== current) return
    speaking = false
    onEnd?.()
  }
  Speech.stop()
  Speech.speak(text, { language: 'vi-VN', rate, onDone: finish, onError: finish })
}

export const repeatLastMessage = () => speak(lastMessage || DEFAULT_HELP_MESSAGE)

export function stopSpeaking() {
  current++
  speaking = false
  Speech.stop()
}

/** False when the phone has voices but none for Vietnamese. Null while unknown. */
export function useHasVietnameseVoice() {
  const [has, setHas] = useState<boolean | null>(null)
  useEffect(() => {
    Speech.getAvailableVoicesAsync()
      .then((voices) => setHas(voices.length === 0 ? null : voices.some((v) => v.language.toLowerCase().startsWith('vi'))))
      .catch(() => {})
  }, [])
  return has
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
/** The recogniser itself is on; it reports 'end' a moment after being told to stop. */
let running = false

async function recogniserIdle() {
  for (let i = 0; running && i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 50))
}

ExpoSpeechRecognitionModule.addListener('result', (event) => {
  if (!session || !event.isFinal || session.answered) return
  session.answered = true
  session.onResult(event.results[0]?.transcript ?? '')
})
ExpoSpeechRecognitionModule.addListener('error', (event) => {
  if (!session || session.answered || event.error === 'aborted') return
  session.answered = true
  session.onProblem(event.error === 'not-allowed' ? 'denied' : event.error === 'network' ? 'network' : event.error === 'language-not-supported' || event.error === 'service-not-allowed' ? 'unsupported' : 'silence')
})
ExpoSpeechRecognitionModule.addListener('end', () => {
  running = false
  listening.set(false)
  // Ended without a word or an error.
  if (session && !session.answered) session.onProblem('silence')
  session = null
})

const PROBLEM_SPEECH: Record<ListenProblem, string> = {
  unsupported: 'Điện thoại này chưa nhận được giọng nói tiếng Việt. Hãy dùng các nút lớn trên màn hình.',
  denied: 'Ứng dụng chưa được phép dùng micro. Hãy nhờ người bên cạnh bật quyền micro cho SmartBus trong phần Cài đặt.',
  silence: 'Không nghe rõ. Hãy nhấn micro và nói lại.',
  network: 'Không có mạng nên chưa nhận được giọng nói. Hãy thử lại sau.',
}

/** Listens for one sentence in Vietnamese. Problems are spoken to the rider. */
export function useSpeechRecognition() {
  const active = useSyncExternalStore(listening.subscribe, listening.get)
  const [transcript, setTranscript] = useState('')
  const [problem, setProblem] = useState<ListenProblem | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      // The screen is gone: what is heard from now on is not for it.
      mounted.current = false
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
    if (!permission.granted) return fail('denied')
    await recogniserIdle()
    if (!mounted.current || session) return
    session = {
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

// ------------------------------------------------------------------ the boarding dialogue

let cuePlayer: AudioPlayer | null = null

/** A short tone: "speak now". Resolves when it has ended, so the microphone does not hear it. */
async function playCue() {
  try {
    if (!cuePlayer) {
      await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' })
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
