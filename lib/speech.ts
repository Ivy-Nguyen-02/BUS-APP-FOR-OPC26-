'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ECHO_MS, RESUME_MS, TALKING_MS, interrupts, riderWords, settleMs } from './barge-in'
import { CUE, longestReadingMs, type DialogueVoice, type Overheard } from './boarding-dialogue'
import { SAY } from './guide-script'
import { SPEECH_RATES, type SpeechRate } from './speech-text'
import { holdNativeMic, nativeMic } from './native-mic'
import { WARM_MS, WARM_PATH, clipPath, toClips } from './voice-clips'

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

// Neither the app's voice nor a Vietnamese one of the browser could be played.
let mute = false
function setMute(next: boolean) {
  if (mute === next) return
  mute = next
  captionListeners.forEach((listener) => listener())
}
/** True while the app cannot be heard, so that a screen reader has to say what it says. */
export function useVoiceMute() {
  return useSyncExternalStore(
    subscribeCaption,
    () => mute || !canSpeak(),
    () => false,
  )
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

/** The rider is talking over the voice, which waits for what they say. */
let paused = false
/** The sentence that already stopped for nothing. */
let stoppedInVain = 0
/** Clips read a moment ago, whose sound may still come back through the microphone. */
let read: { text: string; endedAt: number }[] = []

/** What the microphone may be hearing of the app's own voice. */
function justRead() {
  const now = Date.now()
  read = read.filter((clip) => now - clip.endedAt < ECHO_MS)
  return read
    .map(({ text, endedAt }) => {
      if (endedAt !== Infinity || !player || !Number.isFinite(player.duration)) return text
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
  if ('speechSynthesis' in window) window.speechSynthesis.pause()
}

function resumeReading() {
  if (!paused) return
  paused = false
  stoppedInVain = current
  if (!speaking) return
  playThroughSilentMode(true)
  if (player?.src && !player.ended) player.play().catch(() => interrupt?.())
  if ('speechSynthesis' in window) window.speechSynthesis.resume()
}

/** How long the first words may take before the browser's own Vietnamese voice is tried. */
const LOAD_TIMEOUT_MS = 6000
const KEPT_CLIPS = 40
/** A clip that stands still for this many seconds is given up. */
const STUCK_S = 5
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

/** Keeps the server's voice awake while a screen that talks is open. `first` is what will be said first, loaded at once. */
export function useVoiceReady(first?: () => string) {
  const opening = useRef(first)
  useEffect(() => {
    const wake = () => {
      if (!document.hidden) void fetch(WARM_PATH).catch(() => {})
    }
    wake()
    for (const clip of toClips(opening.current?.() ?? '')) loadClip(clip, false).catch(() => {})
    const timer = setInterval(wake, WARM_MS)
    document.addEventListener('visibilitychange', wake)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [])
}

/** Plays one clip. False when the browser refuses to. */
function playClip(url: string) {
  return new Promise<boolean>((resolve) => {
    const audio = getPlayer()
    let putBack = false
    // A phone may stop the sound without telling. Waiting for its end, the app would never listen again.
    let at = -1
    let still = 0
    const watch = setInterval(() => {
      still = paused || audio.currentTime !== at ? 0 : still + 1
      at = audio.currentTime
      if (still >= STUCK_S) finish(true)
    }, 1000)
    const finish = (ok: boolean) => {
      clearInterval(watch)
      audio.onended = audio.onerror = audio.onpause = null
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
    // Some phones silence the page while they listen. The voice matters more: go on, and stay deaf while it speaks.
    audio.onpause = () => {
      if (paused || audio.ended) return
      if (putBack) return finish(true)
      putBack = true
      canHearWhileSpeaking = false
      audio.play().catch(() => finish(false))
    }
    if (!paused) audio.play().catch(() => !paused && !putBack && finish(false))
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
    const entry = { text: clip, endedAt: Infinity }
    read.push(entry)
    const played = await playClip(ready)
    entry.endedAt = Date.now()
    if (!played || id !== current) return
    setMute(false)
  }
}

/** Without the server: the browser's own voice, but only a Vietnamese one. An English voice cannot be understood. */
function readWithBrowserVoice(text: string, id: number) {
  return new Promise<void>((resolve) => {
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null
    const voice = synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith('vi'))
    if (!voice) setMute(true)
    if (!synth || !voice || id !== current) return resolve()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'vi-VN'
    utterance.voice = voice
    utterance.rate = rate
    const entry = { text, endedAt: Infinity }
    read.push(entry)
    interrupt = () => {
      entry.endedAt = Date.now()
      resolve()
    }
    utterance.onend = utterance.onerror = interrupt
    synth.speak(utterance)
  })
}

function silence() {
  if (typeof window === 'undefined') return
  if (paused && 'speechSynthesis' in window) window.speechSynthesis.resume()
  paused = false
  player?.pause()
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
  interrupt?.()
  interrupt = null
}

type RecognitionResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal?: boolean }>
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

/** Chrome on Android marks results as final while the rider is still talking, but is not confident of them. */
function isInterim(result: { isFinal?: boolean } & ArrayLike<{ confidence?: number }>) {
  const onPhone = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData?.mobile
  return result.isFinal === false || (onPhone === true && result[0]?.confidence === 0)
}

/** Whether this browser can hear the rider at all. */
export const canListen = () => getRecognitionCtor() !== null

// ------------------------------------------------------------------ listening all the time

export type VoiceControlState = 'off' | 'listening' | 'speaking' | 'unsupported' | 'denied' | 'offline'

/**
 * Chrome and its relatives keep playing while they listen. Safari does not: on an iPhone the microphone also takes back
 * the sound that plays with the ring switch on silent. There the voice is stopped with a touch.
 */
const isSafari = typeof navigator !== 'undefined' && !('userAgentData' in navigator)
let canHearWhileSpeaking = typeof navigator !== 'undefined' && !isSafari

// Do not open the microphone in another way (getUserMedia) to notice talking during the voice there: Safari may then
// show it as on and give the recogniser nothing afterwards.

/** How the rider can stop the voice: by saying something, or by touch. */
export function waysToInterrupt(): 'words' | 'touch' {
  return canHearWhileSpeaking ? 'words' : 'touch'
}

/** Safari can go on listening without hearing anything. Without a word for this long, it starts afresh. */
const DEAF_MS = 25_000
/** Times in a row the microphone may be unavailable before the rider is told. */
const MAX_MIC_FAILURES = 5

/** While the boarding question is read, it alone gets what the rider says. */
let overhear: { isAnswer: (heard: string) => boolean; answer: (heard: Overheard) => void; cancel: () => void } | null = null
/** Ends the session that listens during the voice, before another one starts. */
let endOverhearing: (() => void) | null = null

/**
 * Keeps listening while `enabled`, and starts again whenever the browser ends the session. It leaves the microphone to the
 * boarding dialogue when that listens for itself. With `interrupt` the rider can talk over the voice: it stops as soon as
 * they start, and reads on when they wanted nothing. Otherwise it is deaf while the app speaks.
 */
export function useVoiceControl(enabled: boolean, onHeard: (text: string) => void, { interrupt: canInterrupt = false } = {}): VoiceControlState {
  const [state, setState] = useState<VoiceControlState>('off')
  const handler = useRef(onHeard)
  useEffect(() => {
    handler.current = onHeard
  })

  useEffect(() => {
    if (!enabled) return
    const Ctor = getRecognitionCtor()
    let session: Recognition | null = null
    /** The app spoke during this session, so it may have heard the app's own voice. */
    let overVoice = false
    let resumeTimer: ReturnType<typeof setTimeout> | undefined
    /** Until then the rider is taken to be talking over the voice. */
    let talkingUntil = 0
    /** When this session began, or last heard something. */
    let lastSign = 0
    /** Times in a row that it ended because the microphone was taken away. */
    let micFailures = 0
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

    /** Acts on what was heard so far once nothing is added to it. */
    let settling: { text: string; timer: ReturnType<typeof setTimeout> } | null = null
    function unsettle() {
      clearTimeout(settling?.timer)
      settling = null
    }
    function settle(text: string) {
      if (settling?.text === text) return
      unsettle()
      const timer = setTimeout(() => {
        settling = null
        // The recogniser would report the same words again as final.
        end()
        if (!speaking) handler.current(text)
      }, settleMs(text))
      settling = { text, timer }
    }

    function end() {
      unsettle()
      const old = session
      session = null
      overVoice = false
      talkingUntil = 0
      nextTry = Date.now() + 300
      old?.abort()
    }

    function resumeAfter(ms: number) {
      clearTimeout(resumeTimer)
      resumeTimer = setTimeout(resumeReading, ms)
    }

    /** Words heard while the app speaks, or that began then. */
    function heardOverVoice(heard: string, final: boolean) {
      const words = riderWords(heard, justRead())
      if (overhear) {
        // Without the app's own words nothing is left of a plain "có": then it is asked for after the tone.
        const sure = words.text !== '' && overhear.isAnswer(words.text)
        if (final && (sure || overhear.isAnswer(heard))) overhear.answer({ text: sure ? words.text : heard, sure })
        return
      }
      if (held) return
      const talking = Date.now() < talkingUntil
      if (!talking && !interrupts(words, stoppedInVain === current)) return
      pauseReading()
      talkingUntil = final ? 0 : Date.now() + TALKING_MS
      resumeAfter(final ? RESUME_MS : TALKING_MS)
      if (final && words.text) handler.current(words.text)
    }

    function begin(Recogniser: RecognitionCtor) {
      const mine = new Recogniser()
      mine.lang = 'vi-VN'
      mine.continuous = true
      mine.interimResults = true
      mine.maxAlternatives = 1
      mine.onresult = (event) => {
        if (session !== mine || (speaking && !overVoice)) return
        retryMs = 0
        micFailures = 0
        lastSign = Date.now()
        let soFar = ''
        for (let i = event.resultIndex ?? 0; i < event.results.length; i++) {
          const text = event.results[i]?.[0]?.transcript?.trim()
          if (!text) continue
          if (isInterim(event.results[i])) soFar += ` ${text}`
          else if (overVoice) heardOverVoice(text, true)
          else {
            unsettle()
            handler.current(text)
          }
          // Obeying it may have closed this session.
          if (session !== mine) return
        }
        if (soFar && overVoice) heardOverVoice(soFar.trim(), false)
        else if (soFar) settle(soFar.trim())
      }
      mine.onerror = ({ error }) => {
        if (session !== mine) return
        // Safari says so whenever something else takes the microphone for a moment, such as a call or the lock screen.
        if (error === 'audio-capture' && ++micFailures < MAX_MIC_FAILURES) retryMs = 1000 * micFailures
        else if (error === 'not-allowed' || error === 'service-not-allowed' || error === 'audio-capture') {
          refused = true
          setState('denied')
        } else if (error === 'network') {
          retryMs = Math.min(retryMs * 2 || 2000, 30_000)
          setState('offline')
        }
      }
      mine.onend = () => {
        if (session !== mine) return
        // It gave up without calling the last words final.
        const left = settling?.text
        unsettle()
        if (left && !speaking) handler.current(left)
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
      lastSign = Date.now()
      playThroughSilentMode(false)
      try {
        startListening(mine)
        setState(retryMs === 0 || micFailures > 0 ? 'listening' : 'offline')
      } catch {
        session = null
        nextTry = Date.now() + 1000
      }
    }

    function tick() {
      if (!Ctor) return setState('unsupported')
      if (refused) return
      const duringVoice = canInterrupt && speaking && canHearWhileSpeaking && (!held || overhear !== null)
      if (answering || document.hidden || ((speaking || held) && !duringVoice)) {
        if (session) end()
      } else if (session && overVoice && !speaking && Date.now() >= talkingUntil) {
        // Start afresh after a sentence, so that its end is not taken for the rider.
        end()
      } else if (session && isSafari && !settling && Date.now() - lastSign > DEAF_MS) {
        end()
      } else if (!session && micReady && Date.now() >= nextTry) begin(Ctor)
      if (session && speaking) overVoice = true
      if (speaking) setState('speaking')
    }
    endOverhearing = end
    // A phone may refuse only because the page was not on screen, and the rider may have allowed it in the settings since.
    const back = () => {
      if (document.hidden) return
      refused = false
      micFailures = 0
    }
    document.addEventListener('visibilitychange', back)
    const timer = setInterval(tick, 150)
    return () => {
      document.removeEventListener('visibilitychange', back)
      clearInterval(timer)
      clearTimeout(resumeTimer)
      resumeReading()
      endOverhearing = null
      end()
      mic.release()
      setState('off')
    }
  }, [enabled, canInterrupt])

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
    recognition.interimResults = true
    recognition.maxAlternatives = 1
    let soFar = ''
    let settled: ReturnType<typeof setTimeout> | undefined
    const finish = (heard: string | null) => {
      clearTimeout(settled)
      clearTimeout(soft)
      clearTimeout(hard)
      if (answering === recognition) answering = null
      resolve(heard)
    }
    // Time is up: take what was said so far, and give up if the browser does not answer.
    const soft = setTimeout(() => recognition.stop(), timeoutMs)
    const hard = setTimeout(() => {
      recognition.abort()
      finish(soFar)
    }, timeoutMs + 1500)
    recognition.onresult = (event) => {
      const text = Array.from(event.results, (result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim()
      if (!Array.from(event.results).some(isInterim)) return finish(text)
      if (text === soFar) return
      soFar = text
      clearTimeout(settled)
      settled = setTimeout(() => {
        finish(text)
        recognition.abort()
      }, settleMs(text))
    }
    recognition.onerror = (event) => finish(event.error === 'no-speech' || event.error === 'aborted' ? soFar : null)
    recognition.onend = () => finish(soFar)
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
    answering?.abort()
  },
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
