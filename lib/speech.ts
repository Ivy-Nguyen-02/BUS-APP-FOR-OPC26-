'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { CUE, longestReadingMs, type DialogueVoice } from './boarding-dialogue'
import { DEFAULT_HELP_MESSAGE, SPEECH_RATES, type SpeechRate } from './speech-text'

export * from './speech-text'

let lastMessage = ''
let rate = 0.95

// What is being said, for the on-screen caption (low vision, a noisy street, or no Vietnamese voice installed).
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

/** The sentence spoken last, to show on screen. */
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
  return typeof window !== 'undefined' && 'speechSynthesis' in window && window.speechSynthesis.speaking
}

/** True when the browser can read text aloud at all. */
export function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** Vibrate on phones that can: a short tap for a press, a pattern for an event the rider must not miss. */
export function buzz(pattern: number | number[] = 30) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern)
}

type SpeakOptions = {
  /** Runs once the sentence has been read, not when another one cuts it off. */
  onEnd?: () => void
  remember?: boolean
}

/** Counts sentences, so a late event from one that was cut off is ignored. */
let current = 0
/** While a dialogue has the voice, the latest message of anything else waits here. */
let held = false
let waiting: [string, SpeakOptions] | null = null

export function speak(text: string, options: SpeakOptions = {}) {
  if (held) waiting = [text, options]
  else say(text, options)
}

function say(text: string, { onEnd, remember = true }: SpeakOptions) {
  const id = ++current
  if (remember) lastMessage = text
  setCaption(text)
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.()
    return
  }
  const synth = window.speechSynthesis
  synth.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'vi-VN'
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('vi'))
  if (voice) utterance.voice = voice
  utterance.rate = rate
  const finish = () => {
    if (id === current) onEnd?.()
  }
  utterance.onend = finish
  utterance.onerror = finish
  synth.speak(utterance)
}

export function repeatLastMessage() {
  speak(lastMessage || DEFAULT_HELP_MESSAGE)
}

export function stopSpeaking() {
  current++
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
}

type RecognitionResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}

type Recognition = {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  onresult: ((event: RecognitionResultEvent) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
  start: () => void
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

const noopSubscribe = () => () => {}

export function useSpeechRecognition() {
  const supported = useSyncExternalStore(
    noopSubscribe,
    () => getRecognitionCtor() !== null,
    () => false,
  )
  const [listening, setListening] = useState(false)
  const [transcript, setTranscript] = useState('')
  const recognitionRef = useRef<Recognition | null>(null)

  const start = useCallback((onResult: (text: string) => void) => {
    const Ctor = getRecognitionCtor()
    if (!Ctor) return false
    recognitionRef.current?.abort()
    stopSpeaking()
    const recognition = new Ctor()
    recognition.lang = 'vi-VN'
    recognition.interimResults = false
    recognition.maxAlternatives = 1
    recognition.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript ?? ''
      setTranscript(text)
      onResult(text)
    }
    recognition.onend = () => setListening(false)
    recognition.onerror = () => setListening(false)
    recognitionRef.current = recognition
    setTranscript('')
    setListening(true)
    try {
      recognition.start()
    } catch {
      setListening(false)
      return false
    }
    return true
  }, [])

  const stop = useCallback(() => {
    recognitionRef.current?.abort()
    setListening(false)
  }, [])

  useEffect(() => () => recognitionRef.current?.abort(), [])

  return { supported, listening, transcript, start, stop }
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
      recognition.start()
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
 * pulls in. Does nothing when already allowed or refused.
 */
export async function prepareMicrophone() {
  if (getRecognitionCtor() === null || !navigator.mediaDevices) return
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as PermissionName })
    if (state !== 'prompt') return
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((track) => track.stop())
  } catch {
    // Refused, or not supported: the two buttons remain.
  }
}
