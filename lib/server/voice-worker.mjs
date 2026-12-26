// Runs the voice on a thread of its own: making a sentence takes seconds of pure computing, and on the
// server's main thread everybody else would wait for it. Started by voice.ts; read from disk at run time.
import path from 'node:path'
import { parentPort } from 'node:worker_threads'
import sherpa from 'sherpa-onnx'

const dir = path.join(process.cwd(), 'data', 'voice')
const engine = sherpa.createOfflineTts({
  offlineTtsModelConfig: {
    offlineTtsVitsModelConfig: {
      model: path.join(dir, 'model.onnx'),
      tokens: path.join(dir, 'tokens.txt'),
      dataDir: path.join(dir, 'espeak-ng-data'),
      lexicon: '',
      noiseScale: 0.667,
      noiseScaleW: 0.8,
      lengthScale: 1,
    },
    numThreads: 1,
    debug: 0,
    provider: 'cpu',
  },
  maxNumSentences: 1,
})

parentPort.on('message', ({ id, text }) => {
  try {
    const { samples, sampleRate } = engine.generate({ text, sid: 0, speed: 1 })
    parentPort.postMessage({ id, samples, sampleRate })
  } catch (error) {
    parentPort.postMessage({ id, error: String(error) })
  }
})
