'use client'

import type { ObjectDetector } from '@mediapipe/tasks-vision'

// MediaPipe runs the model in the browser (WebAssembly, GPU when available).
// The WASM runtime version must match the installed @mediapipe/tasks-vision package.
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
// EfficientDet-Lite0 trained on COCO: "person" is one of its classes.
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite'

/** Same confidence threshold as bus_ai_core/main_onboard_ai.py. */
export const MIN_SCORE = 0.4

export type PersonBox = { x: number; y: number; width: number; height: number; score: number }

export async function createPersonDetector(): Promise<ObjectDetector> {
  const { FilesetResolver, ObjectDetector } = await import('@mediapipe/tasks-vision')
  const fileset = await FilesetResolver.forVisionTasks(WASM_BASE)
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO' as const,
    categoryAllowlist: ['person'],
    scoreThreshold: MIN_SCORE,
    maxResults: 50,
  })
  try {
    return await ObjectDetector.createFromOptions(fileset, options('GPU'))
  } catch {
    // Some phones and older laptops have no usable WebGL: fall back to the CPU.
    return await ObjectDetector.createFromOptions(fileset, options('CPU'))
  }
}

export function detectPeople(detector: ObjectDetector, video: HTMLVideoElement, timestampMs: number): PersonBox[] {
  const result = detector.detectForVideo(video, timestampMs)
  return result.detections.flatMap((d) =>
    d.boundingBox
      ? [{ x: d.boundingBox.originX, y: d.boundingBox.originY, width: d.boundingBox.width, height: d.boundingBox.height, score: d.categories[0]?.score ?? 0 }]
      : [],
  )
}

/** Median of the counts seen during the last reporting window, so one missed frame does not change the result. */
export function median(values: number[]) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

/**
 * The camera is "blocked" when the picture is almost black: same rule as the
 * Python scripts (mean grey level under 15 out of 255).
 */
export function isCameraBlocked(video: HTMLVideoElement, scratch: HTMLCanvasElement) {
  scratch.width = 32
  scratch.height = 24
  const ctx = scratch.getContext('2d', { willReadFrequently: true })
  if (!ctx) return false
  ctx.drawImage(video, 0, 0, 32, 24)
  const { data } = ctx.getImageData(0, 0, 32, 24)
  let total = 0
  for (let i = 0; i < data.length; i += 4) total += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
  return total / (data.length / 4) < 15
}
