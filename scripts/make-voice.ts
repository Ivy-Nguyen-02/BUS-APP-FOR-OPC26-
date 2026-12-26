import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { SAY } from '../lib/guide-script'
import { toReadableText } from '../lib/server/readable-text'
import { madeName, makeClip } from '../lib/server/voice'
import { toClips } from '../lib/voice-clips'

// Gets the voice ready while the app is built (data/voice/made):
// - a copy of the voice library, which a server cannot find through pnpm's linked folders;
// - the full voice model, too big for git: the same voice as data/voice/model.onnx, and more than twice as fast;
// - every sentence that is always the same, read in advance.

const out = path.join(process.cwd(), 'data', 'voice', 'made')
const model = path.join(out, 'model.onnx')
mkdirSync(out, { recursive: true })
for (const old of readdirSync(out)) if (old !== 'model.onnx') rmSync(path.join(out, old), { recursive: true })

const MODEL_URL = 'https://huggingface.co/csukuangfj/vits-piper-vi_VN-vais1000-medium/resolve/3d92898cf942406c23330da466a831d3d923c2a2/vi_VN-vais1000-medium.onnx'
const MODEL_SHA256 = '7264e130a2f2e62c2dd586e3790ba054b669f9f72a2bdb2c0d60207136611576'
const isModel = (file: Uint8Array) => createHash('sha256').update(file).digest('hex') === MODEL_SHA256

/** Without it the voice still works, with the small model. */
async function getModel() {
  if (existsSync(model) && isModel(readFileSync(model))) return
  rmSync(model, { force: true })
  try {
    const res = await fetch(MODEL_URL, { signal: AbortSignal.timeout(120_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const file = new Uint8Array(await res.arrayBuffer())
    if (!isModel(file)) throw new Error('not the expected file')
    writeFileSync(model, file)
  } catch (error) {
    console.warn(`Voice: the full model could not be downloaded, so the small one is used (${error})`)
  }
}

const fromSherpa = createRequire(realpathSync('node_modules/sherpa-onnx-node/package.json'))
const system = process.platform === 'win32' ? 'win' : process.platform
cpSync(path.dirname(fromSherpa.resolve(`sherpa-onnx-${system}-${process.arch}/package.json`)), path.join(out, 'lib'), { recursive: true, dereference: true })

/** Stands for whatever differs from one rider to the next: a clip with it cannot be made in advance. */
const X = 'Zzz'
const at = (hour: number) => new Date(2026, 0, 1, hour)
const messages = [
  ...Object.values(SAY).filter((message) => typeof message === 'string'),
  ...Object.values(SAY.rate),
  ...[8, 12, 15, 20].flatMap((hour) => [SAY.welcomeOpen(true, at(hour)), SAY.welcomeOpen(false, at(hour)), SAY.welcome(at(hour))]),
  SAY.homeSaved(X),
  SAY.notFound(X),
  SAY.favorites([X]),
  SAY.favoriteSaved(X),
  SAY.contactSaved(X),
  SAY.openingCall(X),
  ...[2, 3, 4, 5].flatMap((count) => [SAY.favoriteUnknown(count), `Quanh bạn có ${count} trạm.`]),
  ...[true, false, 'button' as const].map((byVoice) => SAY.chooseStop([{ name: X, distance: X }], byVoice)),
  ...[true, false, 'button' as const].map((byVoice) => SAY.arrivals(false, [{ route: X, headsign: X, minutes: 5, here: false }], byVoice)),
  ...[true, false].flatMap((known) => [SAY.sampleLocation(known), SAY.sampleTrip(known)]),
  ...[true, false].flatMap((byVoice) => [SAY.rideStart(X, X, byVoice), SAY.rideRealStart(X, X, byVoice), SAY.leftReal(X, byVoice)]),
  SAY.askBoard(X, true, true),
  SAY.busHere(X, true, X),
  SAY.busNone(X, X),
  SAY.nowSimulated(X, 5),
  SAY.rideNextIsYours(X),
  SAY.rideRealNear(X),
  SAY.rideRealHere(X),
  SAY.rideRealPassed(X),
  ...[90, 180, -90].map(SAY.walkFace),
  ...(['left', 'right', 'slight-left', 'slight-right', 'back'] as const).map((turn) => `${SAY.walkTurn(turn, null)}.`),
  SAY.walkOut(50, X, null),
  SAY.walkFar(X),
  SAY.walkThere(X),
]
const sentences = new Set(messages.flatMap(toClips).filter((clip) => !clip.includes(X)).map(toReadableText))

async function main() {
  await getModel()
  const started = Date.now()
  for (const sentence of sentences) writeFileSync(path.join(out, madeName(sentence)), await makeClip(sentence))
  console.log(`Voice: ${sentences.size} sentences read with the ${existsSync(model) ? 'full' : 'small'} model in ${Math.round((Date.now() - started) / 1000)} s`)
}

// The voice's own thread would keep this running.
main().then(
  () => process.exit(0),
  (error) => {
    console.error(error)
    process.exit(1)
  },
)
