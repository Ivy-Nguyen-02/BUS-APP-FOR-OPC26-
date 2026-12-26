'use client'

import { ArrowUp, CornerUpLeft, CornerUpRight, Footprints, MapPinCheck, MoveUpLeft, MoveUpRight, Undo2, type LucideIcon } from 'lucide-react'
import type { LatLng } from '@/lib/bus-data'
import { WALK_STATUS, type WalkTo } from '@/lib/use-walk-route'
import { cn } from '@/lib/utils'
import type { WalkRoute } from '@/lib/walk'
import { stepAt, walkLabel, walkSteps, type WalkStep } from '@/lib/walk-steps'

const TURN_ICON: Record<WalkStep['turn'], LucideIcon> = {
  start: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  'slight-left': MoveUpLeft,
  'slight-right': MoveUpRight,
  back: Undo2,
  there: MapPinCheck,
}

export const askTheWay = (from: LatLng, to: LatLng) =>
  fetch('/api/walk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from, to }), signal: AbortSignal.timeout(9000) })

/** The turns of a walk; with `along`, the one the rider is at stands out. */
export function WalkSteps({ route, destination, along }: { route: WalkRoute; destination: string; along?: number }) {
  const steps = walkSteps(route, destination)
  const current = along === undefined ? -1 : stepAt(steps, along)
  return (
    <ol className="flex flex-col gap-1">
      {steps.map((step, i) => {
        const Icon = TURN_ICON[step.turn]
        return (
          <li
            key={i}
            aria-current={i === current ? 'step' : undefined}
            className={cn('flex items-start gap-3 rounded-xl px-3 py-2 text-sm', i === current && 'bg-passenger-soft font-semibold text-passenger', i < current && 'text-muted-foreground')}
          >
            <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{step.text}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** Leads the rider on foot to a stop, once they ask for it. `walk` is null until then. */
export function WalkPanel({ walk, stopName, onToggle }: { walk: WalkTo | null; stopName: string; onToggle: () => void }) {
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={walk !== null}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-passenger-soft text-sm font-bold text-passenger hover:bg-passenger-soft/70"
      >
        <Footprints className="size-5" aria-hidden="true" />
        {walk ? 'Tắt chỉ đường đi bộ' : 'Chỉ đường đi bộ tới trạm'}
      </button>
      {walk && (
        <div className="rounded-2xl border bg-white p-3 shadow-sm">
          {walk.route ? (
            <>
              <p className="px-3 pb-2 font-bold">Còn {walkLabel(Math.max(0, walk.route.meters - walk.along))}</p>
              <WalkSteps route={walk.route} destination={`trạm ${stopName.replace(/^Trạm /, '')}`} along={walk.along} />
            </>
          ) : (
            <p role="status" className="p-2 text-center text-sm text-muted-foreground">
              {walk.status !== 'ready' && WALK_STATUS[walk.status]}
              {walk.status === 'failed' && (
                <button type="button" onClick={walk.retry} className="mt-2 h-11 w-full rounded-xl border bg-white font-semibold text-foreground">
                  Thử lại
                </button>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
