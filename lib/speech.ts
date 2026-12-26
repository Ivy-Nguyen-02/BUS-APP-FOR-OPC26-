'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CUE, longestReadingMs, type DialogueVoice } from './boarding-dialogue'
import { SAY } from './guide-script'
import { SPEECH_RATES, type SpeechRate } from './speech-text'
import { holdNativeMic, nativeMic } from './native-mic'
import { clipPath, toClips } from './voice-clips'

export * from './speech-text'

let lastMessage = ''
let rate = 0.95

// What is being said, for a screen reader when the browser has no sound. It is never shown on screen.
let caption = ''
const captionListeners = new Set<() => void>()
function setCaption(text: string) {
  caption = text
  captionListeners.forEach((listener) => listener())
}
function subscribeCaption(listener: () => void) {
  captionListeners.add(listener)
  return () => {
    captionListeners.delete(listener)
  }
}

/** The sentence spoken last. */
export function useSpokenCaption() {
  return useSyncExternalStore(
    subscribeCaption,
    () => caption,
    () => '',
  )
}

export function setSpeechRate(next: SpeechRate) {
  rate = SPEECH_RATES[next] ?? SPEECH_RATES.normal
}

/** True while a sentence is still being read. */
export function isSpeaking() {
  return speaking
}

/** True when the browser can play the app's voice at all. */
export function canSpeak() {
  return typeof window !== 'undefined' && 'Audio' in window
}

/** Vibrate on phones that can: a short tap for a press, a pattern for an event the rider must not miss. */
export function buzz(pattern: number | number[] = 30) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern)
}

type SpeakOptions = {
  /** Runs once the sentence has been read, not when another one cuts it off. */
  onEnd?: () => void
  remember?: boolean
  /** The sentence names a person: keep it out of addresses, logs and caches. */
  personal?: boolean
  /** The sentence asks the rider where they want to go. */
  asks?: 'place'
}

/** Counts sentences, so a late event from one that was cut off is ignored. */
let current = 0
/** While a dialogue has the voice, the latest message of anything else waits here. */
let held = false
let waiting: [string, SpeakOptions] | null = null

/** How long a name alone counts as the answer to "Bạn muốn đi đâu?". */
const ANSWER_MS = 20_000
let askedUntil = 0

/** True while, and shortly after, the app asks where to go. */
export const awaitsPlace = () => Date.now() < askedUntil

export function speak(text: string, options: SpeakOptions = {}) {
  if (held) waiting = [text, options]
  else say(text, options)
}

function say(text: string, { onEnd, remember = true, personal = false, asks }: SpeakOptions) {
  silence()
  const id = ++current
  if (remember) lastMessage = text
  setCaption(text)
  askedUntil = asks ? Infinity : 0
  if (!canSpeak()) {
    startAnswerTime()
    onEnd?.()
    return
  }
  speaking = true
  void readClips(toClips(text), id, personal).then(() => {
    if (id !== current) return
    speaking = false
    startAnswerTime()
    onEnd?.()
  })
}

function startAnswerTime() {
  if (askedUntil === Infinity) askedUntil = Date.now() + ANSWER_MS
}

export function repeatLastMessage() {
  speak(lastMessage || SAY.help)
}

export function stopSpeaking() {
  current++
  speaking = false
  startAnswerTime()
  silence()
}

// ------------------------------------------------------------------ the app's own voice

let speaking = false

/** How long the first words may take before the browser's own Vietnamese voice is tried. */
const LOAD_TIMEOUT_MS = 6000
const KEPT_CLIPS = 40
/** A tenth of a second of silence. */
const SILENT_CLIP = `data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACA${'gICA'.repeat(266)}gA==`

let player: HTMLAudioElement | null = null
/** Lets go of whoever waits for the clip being played. */
let interrupt: (() => void) | null = null
const loaded = new Map<string, Promise<string>>()

/**
 * An <audio> element plays with the iPhone's ring switch on silent, which Web Audio does not. Newer
 * iPhones can be told so for everything on the page; the microphone needs that taken back.
 */
function playThroughSilentMode(on: boolean) {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (session) session.type = on ? 'playback' : 'auto'
}

function getPlayer() {
  if (!player) {
    player = new Audio()
    player.setAttribute('playsinline', '')
  }
  return player
}

// Browsers let a page make sound only after a touch, and iPhones only on a player that was started by one.
if (typeof window !== 'undefined' && 'Audio' in window) {
  const gestures = ['pointerup', 'touchend', 'click', 'keydown'] as const
  const unlock = () => {
    const audio = getPlayer()
    if (audio.paused) {
      audio.src = SILENT_CLIP
      audio.play().then(done, () => {})
    } else done()
  }
  const done = () => gestures.forEach((g) => window.removeEventListener(g, unlock, true))
  gestures.forEach((g) => window.addEventListener(g, unlock, true))
}

async function fetchClip(clip: string, personal: boolean) {
  const signal = AbortSignal.timeout(LOAD_TIMEOUT_MS)
  const res = personal
    ? await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clip }), signal })
    : await fetch(clipPath(clip), { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return URL.createObjectURL(await res.blob())
}

function loadClip(clip: string, personal: boolean) {
  let url = loaded.get(clip)
  if (!url) {
    url = fetchClip(clip, personal)
    loaded.set(clip, url)
    url.catch(() => loaded.delete(clip))
    if (loaded.size > KEPT_CLIPS) {
      const [oldest, old] = loaded.entries().next().value!
      loaded.delete(oldest)
      old.then((u) => URL.revokeObjectURL(u), () => {})
    }
  }
  return url
}

/** Plays one clip. False when the browser refuses to. */
function playClip(url: string) {
  return new Promise<boolean>((resolve) => {
    const audio = getPlayer()
    const finish = (ok: boolean) => {
      audio.onended = audio.onerror = null
      interrupt = null
      resolve(ok)
    }
    interrupt = () => finish(true)
    playThroughSilentMode(true)
    audio.src = url
    // Loading a clip puts the speed back to the default one.
    audio.defaultPlaybackRate = audio.playbackRate = rate
    audio.onended = () => finish(true)
    audio.onerror = () => finish(false)
    audio.play().catch(() => finish(false))
  })
}

async function readClips(clips: string[], id: number, personal: boolean) {
  for (const [i, clip] of clips.entries()) {
    const url = loadClip(clip, personal)
    // The next sentence is made while this one is read.
    if (clips[i + 1]) {
      url.then(
        () => {
          if (id === current) loadClip(clips[i + 1], personal).catch(() => {})
        },
        () => {},
      )
    }
    const ready = await url.catch(() => null)
    if (id !== current) return
    if (!ready) return readWithBrowserVoice(clips.slice(i).join(' '), id)
    if (!(await playClip(ready)) || id !== current) return
  }
}

/** Without the server: the browser's own voice, but only a Vietnamese one. An English voice cannot be understood. */
function readWithBrowserVoice(text: string, id: number) {
  return new Promise<void>((resolve) => {
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null
    const voice = synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith('vi'))
    if (!synth || !voice || id !== current) return resolve()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'vi-VN'
    utterance.voice = voice
    utterance.rate = rate
    utterance.onend = utterance.onerror = () => resolve()
    interrupt = resolve
    synth.speak(utterance)
  })
}

function silence() {
  if (typeof window === 'undefined') return
  player?.pause()
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  interrupt?.()
  interrupt = null
}

type RecognitionResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
  /** The first result that is new, when listening goes on after an answer. */
  resultIndex?: number
}

type Recognition = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous?: boolean
  onresult: ((event: RecognitionResultEvent) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
  /** Newer desktop browsers can listen to a chosen microphone; others ignore it. */
  start: (microphone?: MediaStreamTrack) => void
  /** Ends listening and still reports what was said so far. */
  stop: () => void
  abort: () => void
}

type RecognitionCtor = new () => Recognition

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function startListening(recognition: Recognition) {
  const microphone = nativeMic()
  if (microphone) recognition.start(microphone)
  else recognition.start()
}

/** Whether this browser can hear the rider at all. */
export const canListen = () => getRecognitionCtor() !== null

// ------------------------------------------------------------------ listening all the time

export type VoiceControlState = 'off' | 'listening' | 'speaking' | 'unsupported' | 'denied' | 'offline'

/**
 * Keeps listening while `enabled`. It is deaf while the app itself speaks, so it never obeys its own voice, and while
 * the boarding dialogue listens for itself; it starts again whenever the browser ends the session.
 */
export function useVoiceControl(enabled: boolean, onHeard: (text: string) => void): VoiceControlState {
  const [state, setState] = useState<VoiceControlState>('off')
  const handler = useRef(onHeard)
  useEffect(() => {
    handler.current = onHeard
  })

  useEffect(() => {
    if (!enabled) return
    const Ctor = getRecognitionCtor()
    let session: Recognition | null = null
    let nextTry = 0
    let retryMs = 0
    let refused = false
    let mic = holdNativeMic()
    let micReady = false
    const awaitMic = () => {
      micReady = false
      void mic.ready.then(() => (micReady = true))
    }
    if (Ctor) awaitMic()

    function end() {
      const old = session
      session = null
      nextTry = Date.now() + 300
      old?.abort()
    }

    function begin(Recogniser: RecognitionCtor) {
      const mine = new Recogniser()
      mine.lang = 'vi-VN'
      mine.continuous = true
      mine.interimResults = false
      mine.maxAlternatives = 1
      mine.onresult = (event) => {
        if (session !== mine || speaking) return
        retryMs = 0
        for (let i = event.resultIndex ?? 0; i < event.results.length; i++) {
          const text = event.results[i]?.[0]?.transcript?.trim()
          if (text) handler.current(text)
        }
      }
      mine.onerror = ({ error }) => {
        if (session !== mine) return
        if (error === 'not-allowed' || error === 'service-not-allowed' || error === 'audio-capture') {
          refused = true
          setState('denied')
        } else if (error === 'network') {
          retryMs = Math.min(retryMs * 2 || 2000, 30_000)
          setState('offline')
        }
      }
      mine.onend = () => {
        if (session !== mine) return
        session = null
        nextTry = Date.now() + Math.max(retryMs, 300)
        // The microphone was unplugged: look for it again.
        if (hadMic && !nativeMic()) {
          mic.release()
          mic = holdNativeMic()
          awaitMic()
        }
      }
      const hadMic = nativeMic() !== undefined
      session = mine
      playThroughSilentMode(false)
      try {
        startListening(mine)
        setState(retryMs === 0 ? 'listening' : 'offline')
      } catch {
        session = null
        nextTry = Date.now() + 1000
      }
    }

    function tick() {
      if (!Ctor) return setState('unsupported')
      if (refused) return
      if (speaking || held || answering || document.hidden) {
        if (session) end()
        if (speaking) setState('speaking')
      } else if (!session && micReady && Date.now() >= nextTry) begin(Ctor)
    }
    const timer = setInterval(tick, 150)
    return () => {
      clearInterval(timer)
      end()
      mic.release()
      setState('off')
    }
  }, [enabled])

  return state
}

// ------------------------------------------------------------------ the boarding dialogue

let audio: AudioContext | null = null

/** A short tone: "speak now". Resolves when it has ended, so the microphone does not hear it. */
async function playCue() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, 200))])
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = CUE.hz
    volume.gain.value = 0.3
    tone.connect(volume).connect(audio.destination)
    tone.start()
    tone.stop(audio.currentTime + CUE.ms / 1000)
  } catch {
    // No sound output: the rider can still answer.
  }
  await new Promise((resolve) => setTimeout(resolve, CUE.ms + 50))
}

let answering: Recognition | null = null

function listenOnce(timeoutMs: number) {
  return new Promise<string | null>((resolve) => {
    const Ctor = getRecognitionCtor()
    if (!Ctor) return resolve(null)
    playThroughSilentMode(false)
    const recognition = new Ctor()
    answering = recognition
    recognition.lang = 'vi-VN'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    const finish = (heard: string | null) => {
      clearTimeout(soft)
      clearTimeout(hard)
      if (answering === recognition) answering = null
      resolve(heard)
    }
    // Time is up: take what was said so far, and give up if the browser does not answer.
    const soft = setTimeout(() => recognition.stop(), timeoutMs)
    const hard = setTimeout(() => {
      recognition.abort()
      finish('')
    }, timeoutMs + 1500)
    recognition.onresult = (event) => finish(event.results[0]?.[0]?.transcript ?? '')
    recognition.onerror = (event) => finish(event.error === 'no-speech' || event.error === 'aborted' ? '' : null)
    recognition.onend = () => finish('')
    try {
      startListening(recognition)
    } catch {
      finish(null)
    }
  })
}

export const dialogueVoice: DialogueVoice = {
  canListen: () => getRecognitionCtor() !== null,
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
  stopListening: () => answering?.abort(),
}

/**
 * Asks for the microphone before it is needed, so the browser's question does not come up as the bus
 * pulls in. Does nothing when already allowed or refused. False when it cannot be used.
 */
export async function prepareMicrophone(): Promise<boolean> {
  if (getRecognitionCtor() === null) return false
  if (!navigator.mediaDevices) return true
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    if (state !== 'prompt') return state === 'granted'
  } catch {
    // This browser cannot tell: ask.
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((track) => track.stop())
    return true
  } catch {
    // Refused, or there is none: the buttons remain.
    return false
  }
}
