'use client'

import { Mic, MicOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { A11Y_COLORS, type A11yColor } from './big-button'
import { MIC_LABEL, useVoiceInput } from './voice-input'

/** Shows that the microphone is on. It need not be pressed; a press cuts in on the voice. */
export function MicButton({ color = 'blue' }: { color?: A11yColor }) {
  const { state, hears, onMic } = useVoiceInput()
  const Icon = hears ? Mic : MicOff
  return (
    <button
      type="button"
      onClick={onMic}
      className={cn(
        'relative mx-auto flex size-56 flex-col items-center justify-center gap-2 rounded-full p-6 shadow-xl focus-visible:outline-none focus-visible:ring-8 md:size-64',
        A11Y_COLORS[color],
      )}
    >
      {state === 'listening' && <span className="absolute inset-0 animate-ping rounded-full bg-current opacity-20 motion-reduce:animate-none" aria-hidden="true" />}
      <Icon className="size-20" strokeWidth={2.4} aria-hidden="true" />
      <span className="text-xl font-extrabold leading-tight">{MIC_LABEL[state]}</span>
    </button>
  )
}
