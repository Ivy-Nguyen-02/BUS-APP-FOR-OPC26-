// Runs the voice on a thread of its own: making a sentence takes seconds of pure computing, and on the
// server's main thread everybody else would wait for it. Started by voice.ts; read from disk at run time.
import { existsSync } from 'node:fs'
import path from 'node:path'
import { parentPort } from 'node:worker_threads'

const dir = path.join(process.cwd(), 'data', 'voice')
// Next.js bundles this file too and would replace a plain require(), which cannot load a library of machine code.
const load = process.getBuiltinModule('node:module').createRequire(path.join(process.cwd(), 'package.json'))
// A built server has its own copy of the library (scripts/make-voice.ts); otherwise it comes from the package.
const built = path.join(dir, 'made', 'lib', 'sherpa-onnx.node')
// The full model is more than twice as fast as the small one in git, which is there for when it was not downloaded.
const full = path.join(dir, 'made', 'model.onnx')
const sherpa = load(existsSync(built) ? built : 'sherpa-onnx-node/addon.js')
const engine = sherpa.createOfflineTts({
  model: {
    vits: {
      model: existsSync(full) ? full : path.join(dir, 'model.onnx'),
      tokens: path.join(dir, 'tokens.txt'),
      dataDir: path.join(dir, 'espeak-ng-data'),
      lexicon: '',
      noiseScale: 0.667,
      noiseScaleW: 0.8,
      lengthScale: 1,
    },
    // More threads take more work in all, and a small server has one processor to do it.
    numThreads: 1,
    debug: false,
    provider: 'cpu',
  },
  maxNumSentences: 1,
})

parentPort.on('message', ({ id, text }) => {
  try {
    const { samples, sampleRate } = sherpa.offlineTtsGenerate(engine, { text, sid: 0, speed: 1, enableExternalBuffer: false })
    parentPort.postMessage({ id, samples, sampleRate })
  } catch (error) {
    parentPort.postMessage({ id, error: String(error) })
  }
})
