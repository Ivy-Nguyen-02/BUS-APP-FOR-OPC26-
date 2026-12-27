import { createContext, useContext, useEffect, useRef, type RefObject } from 'react'
import type { VoiceControlState } from '~/lib/speech'

/**
 * Uses what was heard on the open screen. False leaves it to the commands that work everywhere. With `certain` it takes only
 * what fits: the recogniser may have heard it in another way that does.
 */
export type HeardHandler = (text: string, certain?: boolean) => boolean

type VoiceInput = {
  state: VoiceControlState
  /** True when the microphone is on all the time. False where the rider presses a button to speak. */
  hears: boolean
  /** False when the rider cannot speak to the app at all: no permission, or no Vietnamese on the phone. */
  speaks: boolean
  /** Cuts in on the voice so the rider can speak at once. */
  onMic: () => void
  screen: RefObject<HeardHandler | null>
  /** True while a bus is being followed, which nothing overheard may end. */
  guiding: RefObject<boolean>
}

export const VoiceInputContext = createContext<VoiceInput | null>(null)

export function useVoiceInput() {
  const input = useContext(VoiceInputContext)
  if (!input) throw new Error('useVoiceInput outside the accessible screens')
  return input
}

/** Lets the open screen answer first to what the microphone, always on, has heard. */
export function useHeard(handler: HeardHandler) {
  const { screen } = useVoiceInput()
  const latest = useRef(handler)
  useEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    const mine: HeardHandler = (text, certain) => latest.current(text, certain)
    screen.current = mine
    return () => {
      if (screen.current === mine) screen.current = null
    }
  }, [screen])
}

/** What the microphone is doing, for the buttons that show it. */
export const MIC_LABEL: Record<VoiceControlState, string> = {
  off: 'Đang bật micro…',
  listening: 'Đang nghe, bạn cứ nói',
  speaking: 'Chạm để ngắt lời',
  offline: 'Mất mạng, chưa nghe được',
}
