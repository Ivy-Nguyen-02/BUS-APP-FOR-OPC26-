'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ECHO_MS, MAX_PAUSE_MS, RESUME_MS, TALKING_MS, interrupts, riderWords, settleMs } from './barge-in'
import { SAY } from './guide-script'
import { SPEECH_RATES, type SpeechRate } from './speech-text'
import { holdNativeMic, nativeMic } from './native-mic'
import { stretch } from './time-stretch'
import { WARM_MS, WARM_PATH, clipPath, toClips } from './voice-clips'

export * from './speech-text'

let lastMessage = { text: '', personal: false }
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
/** How long a name alone counts as the answer to "Bạn muốn đi đâu?". */
const ANSWER_MS = 20_000
let askedUntil = 0

/** True while, and shortly after, the app asks where to go. */
export const awaitsPlace = () => Date.now() < askedUntil

export function speak(text: string, { onEnd, remember = true, personal = false, asks }: SpeakOptions = {}) {
  silence()
  const id = ++current
  if (remember) lastMessage = { text, personal }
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
    spokeAt = Date.now()
    startAnswerTime()
    onEnd?.()
  })
}

function startAnswerTime() {
  if (askedUntil === Infinity) askedUntil = Date.now() + ANSWER_MS
}

export function repeatLastMessage() {
  speak(lastMessage.text || SAY.help, { personal: lastMessage.personal })
}

export function stopSpeaking() {
  current++
  if (speaking) spokeAt = Date.now()
  speaking = false
  startAnswerTime()
  silence()
}

// ------------------------------------------------------------------ the app's own voice

/**
 * Safari, on iPhones above all, needs its own way (WebKit bug 321436, and what others found on real phones):
 * - After an <audio> element has played, the recogniser hears nothing and says nothing. The voice goes through Web Audio.
 * - A recogniser that is stopped or aborted leaves the next ones deaf until Safari is closed. Each ends by itself.
 */
const isSafari = typeof navigator !== 'undefined' && !('userAgentData' in navigator) && 'webkitSpeechRecognition' in globalThis && typeof AudioContext !== 'undefined'

let speaking = false
/** When the voice last fell silent. */
let spokeAt = 0
/** When the page was first touched, which is when Safari lets it play and listen. */
let touchedAt = Infinity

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
      const share = endedAt === Infinity ? heardShare() : null
      if (share === null) return text
      // Of the clip being read, only what has been said by now.
      const words = text.split(' ')
      return words.slice(0, Math.ceil(words.length * share) + 2).join(' ')
    })
    .join(' ')
}

function pauseReading() {
  if (!speaking || paused) return
  paused = true
  player?.pause()
  webClip?.pause()
  if ('speechSynthesis' in window) window.speechSynthesis.pause()
}

function resumeReading() {
  if (!paused) return
  paused = false
  stoppedInVain = current
  if (!speaking) return
  playThroughSilentMode(true)
  if (webClip) webClip.resume()
  else if (player?.src && !player.ended) player.play().catch(() => interrupt?.())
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

/** The recogniser has the microphone. */
let micOpen = false

/**
 * Plays with the iPhone's ring switch on silent. The microphone needs that taken back; while it is on, the phone plays
 * on silent anyway, and changing it then would take the microphone away.
 */
function playThroughSilentMode(on: boolean) {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (!session || (on && micOpen)) return
  const type = on ? 'playback' : 'auto'
  if (session.type !== type) session.type = type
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
    if (isSafari) {
      // Kept for good: a call or another app interrupts it, and only a touch may bring it back.
      const context = getContext()
      if (context.state !== 'running') context.resume().catch(() => {})
      touchedAt = Math.min(touchedAt, Date.now())
      return
    }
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

let context: AudioContext | null = null
function getContext() {
  context ??= new AudioContext()
  return context
}

type WebClip = { pause: () => void; resume: () => void; share: () => number }
/** The clip being played through Web Audio. */
let webClip: WebClip | null = null

/** How much of the clip being read has been heard, 0 to 1. Null when that cannot be told. */
function heardShare() {
  if (webClip) return webClip.share()
  return player && Number.isFinite(player.duration) ? player.currentTime / player.duration : null
}

/** How long the sound may take to come back after an interruption. */
const WAKE_MS = 800

/** Plays one clip without an <audio> element, for Safari. False when the browser refuses to. */
async function playWebClip(url: string, id: number) {
  const context = getContext()
  if (context.state !== 'running') await Promise.race([context.resume().catch(() => {}), new Promise((resolve) => setTimeout(resolve, WAKE_MS))])
  if (context.state !== 'running') return false
  let sound: AudioBuffer
  try {
    const decoded = await context.decodeAudioData(await (await fetch(url)).arrayBuffer())
    const samples = stretch(decoded.getChannelData(0), decoded.sampleRate, rate)
    sound = context.createBuffer(1, samples.length, decoded.sampleRate)
    sound.getChannelData(0).set(samples)
  } catch {
    return false
  }
  if (id !== current) return true
  return new Promise<boolean>((resolve) => {
    let source: AudioBufferSourceNode | null = null
    let offset = 0
    let startedAt = 0
    const heard = () => Math.min(sound.duration, offset + (source ? context.currentTime - startedAt : 0))
    const stop = () => {
      offset = heard()
      const old = source
      source = null
      if (!old) return
      old.onended = null
      old.stop()
      old.disconnect()
    }
    const start = () => {
      if (source) return
      source = context.createBufferSource()
      source.buffer = sound
      source.connect(context.destination)
      source.onended = finish
      startedAt = context.currentTime
      source.start(0, offset)
    }
    // Interrupted for good, the clock of the sound stands still, and the app would never listen again.
    let at = -1
    let still = 0
    const watch = setInterval(() => {
      still = paused || context.currentTime !== at ? 0 : still + 1
      at = context.currentTime
      if (still >= STUCK_S) finish()
    }, 1000)
    const mine: WebClip = { pause: stop, resume: start, share: () => heard() / sound.duration }
    function finish() {
      clearInterval(watch)
      stop()
      if (webClip === mine) webClip = null
      interrupt = null
      resolve(true)
    }
    interrupt = finish
    webClip = mine
    playThroughSilentMode(true)
    if (!paused) start()
  })
}

/** Plays one clip. False when the browser refuses to. */
function playClip(url: string, id: number) {
  if (isSafari) return playWebClip(url, id)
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
    const played = await playClip(ready, id)
    entry.endedAt = Date.now()
    if (id !== current) return
    // The browser gives out no sound, before the first touch or after a call: a screen reader gets the words instead.
    if (!played) return setMute(true)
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
 * Chrome and its relatives keep playing while they listen. Safari listens only between sentences. There the voice is
 * stopped with a touch.
 */
let canHearWhileSpeaking = typeof navigator !== 'undefined' && 'userAgentData' in navigator

// Do not open the microphone in another way (getUserMedia) to notice talking during the voice in Safari, nor set the
// audio session to "play-and-record": both have left its recogniser deaf.

/** On trial: also listen during the voice in Safari. For one visit, with ?chen=1 in the address. */
const triesInSafari = isSafari && new URLSearchParams(window.location.search).get('chen') === '1'
if (triesInSafari) canHearWhileSpeaking = true

/** How the rider can stop the voice: by saying something, or by touch. */
export function waysToInterrupt(): 'words' | 'touch' {
  return canHearWhileSpeaking ? 'words' : 'touch'
}

/** Safari's recogniser ends by itself. Only one that has given no sign for this long is cut off. */
const DEAF_MS = 65_000
/** Safari needs this long between the voice and the recogniser. */
const AFTER_VOICE_MS = 400
/** The app greets the rider after the first touch: Safari's microphone waits for that. */
const GREETING_MS = 1500
/** How long Safari may take to end the recogniser once the rider has finished, before they are answered anyway. */
const END_MS = 1200
/** Times in a row the microphone may be unavailable before the rider is told. */
const MAX_MIC_FAILURES = 5

/**
 * Keeps listening while `enabled`, and starts again whenever the browser ends the session. With `interrupt` the rider can talk over the voice: it stops as soon as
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
    /** Safari: what this session heard has been dealt with, and it is left to end by itself. */
    let spent = false
    /** The app spoke during this session, so it may have heard the app's own voice. */
    let overVoice = false
    let resumeTimer: ReturnType<typeof setTimeout> | undefined
    /** Until then the rider is taken to be talking over the voice. */
    let talkingUntil = 0
    let pausedAt = 0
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
        if (isSafari) spent = true
        else end()
        // Also when the app has begun to speak since: the rider was first.
        handler.current(text)
      }, settleMs(text) + (isSafari ? END_MS : 0))
      settling = { text, timer }
    }

    function end() {
      unsettle()
      const old = session
      session = null
      micOpen = false
      overVoice = false
      talkingUntil = 0
      nextTry = Date.now() + 300
      if (isSafari) old?.stop()
      else old?.abort()
    }

    function resumeAfter(ms: number) {
      clearTimeout(resumeTimer)
      resumeTimer = setTimeout(resumeReading, ms)
    }

    /** Words heard while the app speaks, or that began then. */
    function heardOverVoice(heard: string, final: boolean) {
      if (!canInterrupt) return
      const words = riderWords(heard, justRead())
      const talking = Date.now() < talkingUntil
      if (!talking && !interrupts(words, stoppedInVain === current)) return
      if (!paused) pausedAt = Date.now()
      else if (Date.now() - pausedAt > MAX_PAUSE_MS && !interrupts(words, true)) {
        // People talking nearby: what the app has to say matters more.
        talkingUntil = 0
        clearTimeout(resumeTimer)
        return resumeReading()
      }
      pauseReading()
      talkingUntil = final ? 0 : Date.now() + TALKING_MS
      resumeAfter(final ? RESUME_MS : TALKING_MS)
      if (final && words.text) handler.current(words.text)
    }

    function begin(Recogniser: RecognitionCtor) {
      const mine = new Recogniser()
      mine.lang = 'vi-VN'
      // Safari then ends it soon after the rider has finished.
      mine.continuous = !isSafari
      mine.interimResults = true
      mine.maxAlternatives = 1
      mine.onresult = (event) => {
        if (session !== mine || spent || (speaking && !overVoice)) return
        retryMs = 0
        micFailures = 0
        lastSign = Date.now()
        if (isSafari) {
          const heard = Array.from(event.results, (r) => r[0]?.transcript ?? '').join(' ').trim()
          if (overVoice && speaking) return heardOverVoice(heard, !Array.from(event.results).some(isInterim))
          // It may still hold the end of what the app said.
          const said = overVoice ? riderWords(heard, justRead()).text : heard
          // Acted on when the session has ended, which is about to happen once the rider has finished.
          if (said) settle(said)
          return
        }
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
          // Not over what is being read: it is shown, and said, once that has ended.
          if (!speaking) setState('offline')
        }
      }
      mine.onend = () => {
        if (session !== mine) return
        // It gave up without calling the last words final.
        const left = settling?.text
        unsettle()
        session = null
        micOpen = false
        if (left) handler.current(left)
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
      overVoice = spent = false
      lastSign = Date.now()
      playThroughSilentMode(false)
      try {
        startListening(mine)
        micOpen = true
        if (!speaking) setState(retryMs === 0 || micFailures > 0 ? 'listening' : 'offline')
      } catch {
        session = null
        nextTry = Date.now() + 1000
      }
    }

    function tick() {
      if (!Ctor) return setState('unsupported')
      if (refused) return
      const duringVoice = canInterrupt && speaking && canHearWhileSpeaking
      if (isSafari) {
        // Out of sight it is ended by Safari.
        if (session && (document.hidden || Date.now() - lastSign > DEAF_MS)) end()
        else if (!session && !document.hidden && micReady && Date.now() >= nextTry && Date.now() - touchedAt >= GREETING_MS && (duringVoice || (!speaking && Date.now() - spokeAt >= AFTER_VOICE_MS))) begin(Ctor)
      } else if (document.hidden || (speaking && !duringVoice)) {
        if (session) end()
      } else if (session && overVoice && !speaking && Date.now() >= talkingUntil) {
        // Start afresh after a sentence, so that its end is not taken for the rider.
        end()
      } else if (!session && micReady && Date.now() >= nextTry) begin(Ctor)
      if (session && speaking) overVoice = true
      if (speaking) setState('speaking')
      else if (isSafari && session && !spent) setState('listening')
    }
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
      end()
      mic.release()
      setState('off')
    }
  }, [enabled, canInterrupt])

  return state
}

/**
 * Asks for the microphone before it is needed, so the browser's question does not come up as the bus
 * pulls in. Does nothing when already allowed or refused. False when it cannot be used.
 */
export async function prepareMicrophone(): Promise<boolean> {
  if (getRecognitionCtor() === null) return false
  // Safari's recogniser asks by itself, and may stay deaf when the microphone was open in another way.
  if (isSafari || !navigator.mediaDevices) return true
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
