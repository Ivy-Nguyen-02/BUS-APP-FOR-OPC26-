// On a computer, listen with its own microphone. Left alone, the browser may take another one, such as an iPhone lying
// nearby (Apple's Continuity). Phones are left to choose: there the headset is the better microphone.

/** How browsers label the microphone inside a computer. A phone nearby carries whatever name its owner gave it. */
const BUILT_IN = [/\bbuilt-?in\b|tích hợp/i, /\b(macbook|imac|mac mini|mac studio)\b/i, /\binternal\b|microphone array|realtek/i]

/** The microphone inside this computer, or undefined when none can be told apart. */
export function pickBuiltIn(devices: readonly Pick<MediaDeviceInfo, 'deviceId' | 'kind' | 'label'>[]) {
  // "default" is an alias of whatever the system uses now, which can change to the phone.
  const mics = devices.filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications')
  for (const pattern of BUILT_IN) {
    const found = mics.find((d) => pattern.test(d.label))
    if (found) return found
  }
}

/** Only Chrome and its relatives can recognise speech from a chosen microphone, and only their desktop versions need it. */
function canChoose() {
  const agent = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData
  return agent !== undefined && !agent.mobile && Boolean(navigator.mediaDevices)
}

let track: MediaStreamTrack | null = null
let opening: Promise<void> | null = null
let users = 0

const stopAll = (stream: MediaStream) => stream.getTracks().forEach((t) => t.stop())

async function open() {
  try {
    let devices = await navigator.mediaDevices.enumerateDevices()
    // Names are hidden until the microphone is allowed, so the first time it has to be asked for.
    if (!devices.some((d) => d.kind === 'audioinput' && d.label)) {
      stopAll(await navigator.mediaDevices.getUserMedia({ audio: true }))
      devices = await navigator.mediaDevices.enumerateDevices()
    }
    const mic = pickBuiltIn(devices)
    if (!mic || users === 0) return
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: mic.deviceId }, echoCancellation: true, noiseSuppression: true } })
    if (users === 0) return stopAll(stream)
    track = stream.getAudioTracks()[0] ?? null
  } catch {
    // Refused or busy: the recogniser uses the browser's own choice, and reports what is wrong.
  }
}

/** The computer's own microphone while it is held, or undefined to let the browser choose. */
export const nativeMic = () => (track?.readyState === 'live' ? track : undefined)

/** Keeps the microphone ready until the returned function is called. `ready` resolves in any case. */
export function holdNativeMic(): { ready: Promise<void>; release: () => void } {
  users++
  if (!nativeMic() && canChoose()) opening ??= open().finally(() => (opening = null))
  return {
    ready: opening ?? Promise.resolve(),
    release() {
      if (--users > 0) return
      track?.stop()
      track = null
    },
  }
}
