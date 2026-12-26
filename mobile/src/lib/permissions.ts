import * as Location from 'expo-location'
import { Location as Next } from 'expo-location/next'
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition'
import { longestReadingMs } from '@/lib/boarding-dialogue'
import { SAY } from '@/lib/guide-script'
import { speak } from './speech'
import { inAccessibilityMode } from './store'

let asked: Promise<void> | null = null

/**
 * For the spoken mode: asks for the position and the microphone, once, one after the other. Without TalkBack Android's
 * own questions are silent and cover the whole screen, so the rider is told first that they are coming.
 */
export function askPermissions() {
  asked ??= ask().catch(() => {})
  return asked
}

/** For someone who presses the microphone button without having allowed it. */
export async function askMicrophone() {
  const { granted, canAskAgain } = await ExpoSpeechRecognitionModule.getPermissionsAsync()
  if (granted || !canAskAgain) return granted
  if (inAccessibilityMode()) await read(SAY.permissionMic)
  return (await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted
}

async function ask() {
  const canListen = ExpoSpeechRecognitionModule.isRecognitionAvailable()
  const place = await Location.getForegroundPermissionsAsync()
  const mic = canListen ? await ExpoSpeechRecognitionModule.getPermissionsAsync() : null
  const askPlace = !place.granted && place.canAskAgain
  const askMic = mic !== null && !mic.granted && mic.canAskAgain
  if (askPlace || askMic) await read(SAY.permissions)
  const { granted } = askPlace ? await Location.requestForegroundPermissionsAsync() : place
  if (askMic) await ExpoSpeechRecognitionModule.requestPermissionsAsync()
  if (granted && !(await Location.hasServicesEnabledAsync())) {
    await read(SAY.locationOff)
    await Next.enableLocationServices().catch(() => false)
  }
}

/** Reads a sentence to its end, or until something else has cut it off for a while. */
function read(text: string) {
  return new Promise<void>((resolve) => {
    speak(text, { onEnd: resolve, remember: false })
    setTimeout(resolve, longestReadingMs(text))
  })
}
