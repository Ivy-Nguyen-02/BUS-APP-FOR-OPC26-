import { View } from 'react-native'
import { ArrowUp, CornerUpLeft, CornerUpRight, Footprints, MapPinCheck, MoveUpLeft, MoveUpRight, Undo2, type LucideIcon } from 'lucide-react-native'
import type { LatLng } from '@/lib/bus-data'
import { WALK_STATUS, type WalkTo } from '@/lib/use-walk-route'
import type { WalkRoute } from '@/lib/walk'
import { stepAt, walkLabel, walkSteps, type WalkStep } from '@/lib/walk-steps'
import { Button, Notice, T } from '~/components/ui'
import { api } from '~/lib/api'
import { C, R } from '~/lib/theme'

const TURN_ICON: Record<WalkStep['turn'], LucideIcon> = {
  start: ArrowUp,
  left: CornerUpLeft,
  right: CornerUpRight,
  'slight-left': MoveUpLeft,
  'slight-right': MoveUpRight,
  back: Undo2,
  there: MapPinCheck,
}

export const askTheWay = (from: LatLng, to: LatLng) => api('/api/walk', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from, to }) })

/** The turns of a walk; with `along`, the one the rider is at stands out. */
export function WalkSteps({ route, destination, along }: { route: WalkRoute; destination: string; along?: number }) {
  const steps = walkSteps(route, destination)
  const current = along === undefined ? -1 : stepAt(steps, along)
  return (
    <View style={{ gap: 4 }}>
      {steps.map((step, i) => {
        const Icon = TURN_ICON[step.turn]
        const color = i === current ? C.passenger : i < current ? C.mutedForeground : C.foreground
        return (
          <View
            key={i}
            accessible
            accessibilityLabel={i === current ? `Đang ở bước này: ${step.text}` : step.text}
            style={{ flexDirection: 'row', gap: 12, borderRadius: R.xl, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: i === current ? C.passengerSoft : undefined }}
          >
            <Icon size={16} color={color} style={{ marginTop: 3 }} />
            <T size={14} weight={i === current ? 600 : 400} color={color} style={{ flex: 1 }}>
              {step.text}
            </T>
          </View>
        )
      })}
    </View>
  )
}

/** Leads the rider on foot to a stop, once they ask for it. `walk` is null until then. */
export function WalkPanel({ walk, stopName, onToggle }: { walk: WalkTo | null; stopName: string; onToggle: () => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Button label={walk ? 'Tắt chỉ đường đi bộ' : 'Chỉ đường đi bộ tới trạm'} icon={Footprints} tone="outline" onPress={onToggle} />
      {walk?.route && (
        <View style={{ gap: 6 }}>
          <T weight={700} style={{ paddingHorizontal: 12 }}>
            Còn {walkLabel(Math.max(0, walk.route.meters - walk.along))}
          </T>
          <WalkSteps route={walk.route} destination={`trạm ${stopName.replace(/^Trạm /, '')}`} along={walk.along} />
        </View>
      )}
      {walk && walk.status !== 'ready' && (
        <Notice action={walk.status === 'failed' ? 'Thử lại' : undefined} onAction={walk.retry}>
          {WALK_STATUS[walk.status]}
        </Notice>
      )}
    </View>
  )
}
