'use client'

import { useRef, useState } from 'react'
import { ArrowLeftRight, BusFront, Footprints, Heart, MapPinCheck, type LucideIcon } from 'lucide-react'
import { type GuideStep, type Trip } from '@/lib/bus-data'
import { SAY } from '@/lib/guide-script'
import { useSavedTrips } from '@/lib/persistent-store'
import { buzz, speak } from '@/lib/speech'
import type { GpsFix } from '@/lib/use-geolocation'
import { cn } from '@/lib/utils'
import type { HelpControls, Pickup } from '@/lib/use-assistance'
import { AssistanceRequest } from './assistance-request'
import { BackBar } from './back-bar'
import { JourneyGuide } from './journey-guide'
import { A11Y_COLORS, type A11yColor } from './big-button'

const STEP_STYLE: Record<GuideStep['kind'], { icon: LucideIcon; color: A11yColor }> = {
  walk: { icon: Footprints, color: 'green' },
  bus: { icon: BusFront, color: 'blue' },
  transfer: { icon: ArrowLeftRight, color: 'orange' },
  arrive: { icon: MapPinCheck, color: 'red' },
}

const sameTrip = (a: Trip, b: Trip) => a.name === b.name && a.route === b.route && a.fromStopId === b.fromStopId
const MAX_SAVED = 7

export function TripView({ trip, gps, locating, onBack }: { trip: Trip; gps: GpsFix | null; locating: boolean; onBack: () => void }) {
  const [saved, setSaved] = useSavedTrips()
  const isSaved = saved.some((t) => sameTrip(t, trip))
  // Trips found by voice can be kept; the built-in favourites and "wait for this bus" cannot.
  const canSave = trip.id === -1 && Boolean(trip.legs?.[0]?.toStopId)

  // The guide knows which bus is waited for, and speaks when nothing else is being said or asked.
  const guided = Boolean(trip.legs?.length)
  const [pickup, setPickup] = useState<Pickup | null>(null)
  const [news, setNews] = useState<string | null>(null)
  const help = useRef<HelpControls | null>(null)

  function toggleSaved() {
    buzz()
    if (isSaved) {
      setSaved(saved.filter((t) => !sameTrip(t, trip)))
      speak(SAY.favoriteRemoved)
    } else if (saved.length >= MAX_SAVED) {
      speak(SAY.favoritesFull(MAX_SAVED))
    } else {
      setSaved([...saved, trip])
      speak(SAY.favoriteSaved(trip.name))
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <BackBar title={trip.name} onBack={onBack} onRepeat={() => speak(SAY.trip(trip))} />

      <div className="mb-4 flex items-center gap-4 rounded-3xl bg-a11y-blue p-4 text-white">
        <span className="flex h-20 min-w-20 items-center justify-center rounded-2xl bg-white px-3 text-5xl font-extrabold text-a11y-blue">
          {trip.route}
        </span>
        <div>
          <p className="text-xl font-bold">Xe buýt số {trip.route}</p>
          {/* Without a destination it is the wait when the bus was chosen; the guide below counts it down. */}
          {(!guided || trip.legs?.at(-1)?.toStopId) && <p className="text-3xl font-extrabold">{trip.duration}</p>}
        </div>
      </div>

      {trip.legs?.length ? (
        <div className="mb-4">
          <JourneyGuide key={`${trip.name}.${trip.fromStopId}`} trip={trip} gps={gps} locating={locating} news={news} onNewsSaid={() => setNews(null)} onPickup={setPickup} help={help} />
        </div>
      ) : null}

      <div className="mb-4">
        <AssistanceRequest pickup={guided ? pickup : { stopId: trip.fromStopId, route: trip.route, missed: 0 }} controls={help} onNews={guided ? setNews : speak} />
      </div>

      <h2 className="mb-3 text-2xl font-extrabold">Các bước</h2>

      <ol className="flex flex-col gap-3">
        {trip.steps.map((step, i) => {
          const style = STEP_STYLE[step.kind]
          const Icon = style.icon
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => speak(step.text)}
                className="flex w-full items-center gap-4 rounded-3xl border-4 border-foreground bg-white p-3 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30"
              >
                <span
                  className={cn('flex size-20 shrink-0 items-center justify-center rounded-2xl', A11Y_COLORS[style.color])}
                  aria-hidden="true"
                >
                  <Icon className="size-12" strokeWidth={2.4} />
                </span>
                <span className="text-xl font-bold leading-snug">{step.text}</span>
              </button>
            </li>
          )
        })}
      </ol>

      {canSave && (
        <button
          type="button"
          onClick={toggleSaved}
          aria-pressed={isSaved}
          className={cn(
            'mt-4 flex w-full items-center gap-4 rounded-3xl border-4 border-foreground p-4 text-left focus-visible:outline-none focus-visible:ring-8 focus-visible:ring-foreground/30',
            isSaved ? 'bg-a11y-yellow text-foreground' : 'bg-white',
          )}
        >
          <Heart className="size-12 shrink-0" strokeWidth={2.4} fill={isSaved ? 'currentColor' : 'none'} aria-hidden="true" />
          <span className="text-2xl font-extrabold leading-tight">{isSaved ? 'Đã lưu. Chạm để bỏ khỏi yêu thích' : 'Lưu vào yêu thích'}</span>
        </button>
      )}
    </div>
  )
}
