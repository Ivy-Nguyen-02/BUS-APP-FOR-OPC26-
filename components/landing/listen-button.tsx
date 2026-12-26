'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { speak, stopSpeaking } from '@/lib/speech'
import { cn } from '@/lib/utils'
import { SCENES } from './scenes'

// One voice, several buttons: starting one shows the others as stopped.
let playing: string | null = null
const listeners = new Set<() => void>()
function setPlaying(id: string | null) {
  playing = id
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const usePlaying = () => useSyncExternalStore(subscribe, () => playing, () => null)

/** Plays what the app's own voice says in one scene. */
export function ListenButton({ scene, label, className }: { scene: string; label: string; className?: string }) {
  const active = usePlaying() === scene
  useEffect(
    () => () => {
      if (playing !== scene) return
      stopSpeaking()
      setPlaying(null)
    },
    [scene],
  )

  function toggle() {
    if (active) {
      stopSpeaking()
      return setPlaying(null)
    }
    setPlaying(scene)
    speak(SCENES.find((s) => s.id === scene)!.say(), { remember: false, onEnd: () => playing === scene && setPlaying(null) })
  }

  const Icon = active ? Square : Volume2
  return (
    <button type="button" onClick={toggle} className={cn('inline-flex items-center justify-center gap-2 font-semibold focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-passenger/40', className)}>
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      {active ? 'Dừng đọc' : label}
    </button>
  )
}
