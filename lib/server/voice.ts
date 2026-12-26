import 'server-only'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { Worker } from 'node:worker_threads'
import { toReadableText } from './readable-text'

// The app's own Vietnamese voice. The model and its licences are described in data/voice/README.md.

type Speech = { samples: Float32Array; sampleRate: number }
const MP3_KBPS = 48
const KEPT_CLIPS = 300
/** New clips per minute on one server; those already made do not count. */
const MAX_NEW_PER_MINUTE = 60
/** Sentences waiting for the voice at once. More would be ready too late to be heard, so the phone uses its own voice. */
const MAX_WAITING = 4

const clips = new Map<string, Uint8Array<ArrayBuffer>>()
/** Clips being made now, so that riders asking for the same sentence share one. */
const making = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()
let minute = 0
let made = 0

type Job = { done: (speech: Speech) => void; failed: (error: Error) => void }
let worker: Worker | null = null
const jobs = new Map<number, Job>()
let lastJob = 0

function getWorker() {
  if (worker) return worker
  const started = new Worker(/* turbopackIgnore: true */ path.join(process.cwd(), 'lib', 'server', 'voice-worker.mjs'))
  // The voice alone must not keep the server from closing.
  started.unref()
  started.on('message', ({ id, samples, sampleRate, error }: Speech & { id: number; error?: string }) => {
    const job = jobs.get(id)
    jobs.delete(id)
    if (error) job?.failed(new Error(error))
    else job?.done({ samples, sampleRate })
  })
  // Start a new one next time instead of failing for good.
  const stop = (error: Error) => {
    if (worker !== started) return
    worker = warm = null
    for (const job of jobs.values()) job.failed(error)
    jobs.clear()
  }
  started.on('error', stop)
  started.on('exit', (code) => stop(new Error(`The voice stopped (${code})`)))
  return (worker = started)
}

function generate(text: string) {
  return new Promise<Speech>((done, failed) => {
    const id = ++lastJob
    jobs.set(id, { done, failed })
    getWorker().postMessage({ id, text })
  })
}

/** Seconds of quiet after a clip, by how it ends. The model leaves almost none, so sentences ran into each other. */
const PAUSE = { comma: 0.16, sentence: 0.36, question: 0.45 }
/** Quieter than this is taken as silence. */
const SILENCE = 0.01
/** Every clip is brought to the same loudness, without letting its loudest point distort. */
const LOUDNESS = 0.14
const MAX_PEAK = 0.95

/** Cuts the silence the model leaves, adds a natural pause and evens out the loudness. */
function pace({ samples, sampleRate }: Speech, text: string): Speech {
  let from = 0
  let to = samples.length - 1
  while (from < to && Math.abs(samples[from]) < SILENCE) from++
  while (to > from && Math.abs(samples[to]) < SILENCE) to--
  // A little is kept on both sides, for soft first and last sounds.
  const edge = Math.round(sampleRate * 0.03)
  const speech = samples.subarray(Math.max(0, from - edge), Math.min(samples.length, to + edge))
  let peak = 0
  let sum = 0
  let loud = 0
  for (const v of speech) {
    peak = Math.max(peak, Math.abs(v))
    if (Math.abs(v) < SILENCE) continue
    sum += v * v
    loud++
  }
  const gain = loud === 0 ? 1 : Math.min(LOUDNESS / Math.sqrt(sum / loud), MAX_PEAK / peak)
  const pause = /\?$/.test(text) ? PAUSE.question : /[,:;]$/.test(text) ? PAUSE.comma : PAUSE.sentence
  const paced = new Float32Array(speech.length + Math.round(sampleRate * pause))
  for (let i = 0; i < speech.length; i++) paced[i] = speech[i] * gain
  return { samples: paced, sampleRate }
}

async function toMp3({ samples, sampleRate }: Speech) {
  // Its version for require() is broken, and that is what scripts/make-voice.ts would get from a plain import.
  const { Mp3Encoder } = await import('@breezystack/lamejs')
  const pcm = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767
  const encoder = new Mp3Encoder(1, sampleRate, MP3_KBPS)
  const parts = [encoder.encodeBuffer(pcm), encoder.flush()]
  const mp3 = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  mp3.set(parts[0])
  mp3.set(parts[1], parts[0].length)
  return mp3
}

/** The clip as MP3, however busy the voice is. */
export const makeClip = async (key: string) => toMp3(pace(await generate(key), key))

/** Sentences that are always the same were read when the app was built (scripts/make-voice.ts), so nobody waits for them. */
export const madeName = (key: string) => `${createHash('sha1').update(key).digest('hex')}.mp3`
const madeClip = (key: string) =>
  readFile(path.join(process.cwd(), 'data', 'voice', 'made', madeName(key))).then(
    (file) => new Uint8Array(file),
    () => null,
  )

let warm: Promise<unknown> | null = null
/** Loads the voice, which takes seconds, before the first sentence that needs it. */
export function warmUp() {
  warm ??= generate('Chào bạn.').catch((error) => {
    warm = null
    throw error
  })
  return warm
}

/** The clip as MP3, or null when too many new ones are being asked for or waiting. `keep` is false for text about a person. */
export async function readAloud(text: string, keep = true) {
  const key = toReadableText(text)
  const known = clips.get(key)
  if (known) return known
  const shared = keep ? making.get(key) : undefined
  if (shared) return shared
  const ready = await madeClip(key)
  if (ready) return ready
  const now = Math.floor(Date.now() / 60_000)
  if (now !== minute) {
    minute = now
    made = 0
  }
  if (jobs.size >= MAX_WAITING || ++made > MAX_NEW_PER_MINUTE) return null
  const clip = makeClip(key)
  warm ??= clip.catch(() => (warm = null))
  if (!keep) return clip
  making.set(key, clip)
  try {
    const mp3 = await clip
    if (clips.size >= KEPT_CLIPS) clips.delete(clips.keys().next().value!)
    clips.set(key, mp3)
    return mp3
  } finally {
    making.delete(key)
  }
}
