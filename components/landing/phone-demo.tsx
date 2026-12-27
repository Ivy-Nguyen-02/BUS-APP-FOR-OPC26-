'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { ListenButton, usePlaying } from './listen-button'
import { SCENES } from './scenes'

const SCENE_MS = 4500

/** A phone going through one ride in accessibility mode. It can be paused, and stands still for people who ask for less motion. */
export function PhoneDemo() {
  const [index, setIndex] = useState(0)
  const [moving, setMoving] = useState(false)
  const talking = usePlaying() !== null
  const scene = SCENES[index]

  useEffect(() => setMoving(!window.matchMedia('(prefers-reduced-motion: reduce)').matches), [])
  useEffect(() => {
    if (!moving || talking) return
    const timer = setTimeout(() => setIndex((i) => (i + 1) % SCENES.length), SCENE_MS)
    return () => clearTimeout(timer)
  }, [moving, talking, index])

  return (
    <div role="group" aria-label="Một chuyến đi trong chế độ khiếm thị" className="mx-auto flex w-full max-w-xs flex-col items-center">
      <div className="w-64 rounded-[2.75rem] bg-foreground p-2.5 shadow-2xl shadow-passenger/25 sm:w-72">
        <div className="overflow-hidden rounded-[2.2rem] bg-white">
          <div className="flex h-7 items-center justify-center bg-white" aria-hidden="true">
            <span className="h-4 w-20 rounded-full bg-foreground" />
          </div>
          <div className="relative aspect-[390/844]">
            {SCENES.map((s, i) => (
              <Image
                key={s.id}
                src={`/gioi-thieu/${s.id}.webp`}
                alt={i === index ? s.alt : ''}
                aria-hidden={i !== index}
                width={640}
                height={1385}
                preload={i === 0}
                fetchPriority={i === 0 ? undefined : 'low'}
                className={cn('absolute inset-0 size-full object-cover object-top transition-opacity duration-500 motion-reduce:transition-none', i === index ? 'opacity-100' : 'opacity-0')}
              />
            ))}
          </div>
        </div>
      </div>

      <p className="mt-5 text-center font-bold">{scene.title}</p>
      <div className="mt-2 flex items-center">
        {SCENES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-label={`Màn hình ${i + 1}: ${s.title}`}
            aria-current={i === index ? 'step' : undefined}
            onClick={() => {
              setIndex(i)
              setMoving(false)
            }}
            className="flex h-11 w-9 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-passenger"
          >
            <span className={cn('h-2.5 rounded-full transition-all', i === index ? 'w-7 bg-passenger' : 'w-2.5 bg-passenger/30')} />
          </button>
        ))}
        <button
          type="button"
          onClick={() => setMoving(!moving)}
          aria-label={moving ? 'Dừng chuyển màn hình' : 'Tự chuyển màn hình'}
          className="flex size-11 items-center justify-center rounded-full text-passenger hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-passenger"
        >
          {moving ? <Pause className="size-5" aria-hidden="true" /> : <Play className="size-5" aria-hidden="true" />}
        </button>
      </div>
      <ListenButton scene={scene.id} label="Nghe màn hình này" className="mt-1 min-h-11 rounded-full border border-passenger/25 bg-white px-5 text-sm text-passenger hover:border-passenger" />
    </div>
  )
}
