'use client'

import L from 'leaflet'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { useEffect, useRef } from 'react'
import { useMap } from 'react-leaflet'
import { MAP_COLORS } from '@/lib/bus-data'
import { BUSY_BELOW, JAM_BELOW, TRAFFIC_AREA, TRAFFIC_LAYER, TRAFFIC_MAX_ZOOM, TRAFFIC_MIN_ZOOM, TRAFFIC_REFRESH_MS, trafficTiles } from '@/lib/traffic'

type Point = { x: number; y: number }
type Road = { lines: Point[][]; level: 'free' | 'busy' | 'jam'; closed: boolean; main: boolean; twoWay: boolean }
type RoadTile = { roads: Road[]; extent: number }

const SIZE = 512
const DRAW_ORDER = { free: 0, busy: 1, jam: 2 }
/** With a route or a trip on the map, the traffic stays behind it. */
const FAINT = 0.45

function readTile(data: ArrayBuffer): RoadTile {
  const layer = new VectorTile(new PbfReader(new Uint8Array(data))).layers[TRAFFIC_LAYER]
  const roads: Road[] = []
  for (let i = 0; i < (layer?.length ?? 0); i++) {
    const feature = layer.feature(i)
    const { relative_speed: speed, road_closure: closed, road_category: category, part_of_two_way_road: twoWay } = feature.properties
    if (typeof speed !== 'number' && !closed) continue
    roads.push({
      lines: feature.loadGeometry(),
      level: closed || Number(speed) < JAM_BELOW ? 'jam' : Number(speed) < BUSY_BELOW ? 'busy' : 'free',
      closed: Boolean(closed),
      main: /^(motorway|trunk|primary)/.test(String(category)),
      twoWay: Boolean(twoWay),
    })
  }
  // The worst last, so that it is on top where roads meet.
  roads.sort((a, b) => DRAW_ORDER[a.level] - DRAW_ORDER[b.level])
  return { roads, extent: layer?.extent ?? 4096 }
}

/** The line moved `by` pixels to the right of the way it runs: the two directions of a road lie on the same line. */
function toTheRight(line: Point[], by: number): Point[] {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]
    const b = line[Math.min(line.length - 1, i + 1)]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    return { x: p.x - ((b.y - a.y) / length) * by, y: p.y + ((b.x - a.x) / length) * by }
  })
}

function draw(canvas: HTMLCanvasElement, tile: RoadTile, zoom: number, scale: number, left: number, top: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const sharp = canvas.width / SIZE
  ctx.setTransform(sharp, 0, 0, sharp, 0, 0)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const near = Math.max(0, zoom - TRAFFIC_MAX_ZOOM)
  for (const pass of ['edge', 'line'] as const) {
    for (const road of tile.roads) {
      const width = (road.main ? 3 : 2) + near
      ctx.lineWidth = pass === 'edge' ? width + 2 : width
      ctx.strokeStyle = pass === 'edge' ? '#ffffff' : MAP_COLORS[road.level]
      ctx.setLineDash(pass === 'line' && road.closed ? [1, width * 2] : [])
      ctx.beginPath()
      for (const part of road.lines) {
        const line = part.map((p) => ({ x: (p.x / tile.extent) * SIZE * scale - left, y: (p.y / tile.extent) * SIZE * scale - top }))
        const placed = road.twoWay ? toTheRight(line, width / 2 + 0.5) : line
        placed.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)))
      }
      ctx.stroke()
    }
  }
}

/** Live traffic drawn from TomTom's roads, under the routes and stops. Asks again every few minutes, but not while nobody looks at the page. */
export function TrafficLayer({ faint, onFailed }: { faint: boolean; onFailed?: (failed: boolean) => void }) {
  const map = useMap()
  const shown = useRef<L.GridLayer | null>(null)

  useEffect(() => {
    let address = trafficTiles(Date.now())
    // Close in, many tiles on the screen are parts of the same one from the server.
    let loaded = new Map<string, Promise<RoadTile>>()
    const load = (z: number, x: number, y: number) => {
      const url = address.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
      const known = loaded.get(url)
      if (known) return known
      const tile = fetch(url).then(async (res) => {
        if (!res.ok) throw new Error(String(res.status))
        return readTile(await res.arrayBuffer())
      })
      loaded.set(url, tile)
      tile.catch(() => loaded.delete(url))
      return tile
    }

    const Grid = L.GridLayer.extend({
      createTile(coords: L.Coords, done: L.DoneCallback) {
        const canvas = document.createElement('canvas')
        const sharp = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = canvas.height = SIZE * sharp
        // Leaflet counts zoom levels in tiles of 256 px, and these are twice as wide.
        const zoom = coords.z - 1
        const parts = 2 ** Math.max(0, zoom - TRAFFIC_MAX_ZOOM)
        const x = Math.floor(coords.x / parts)
        const y = Math.floor(coords.y / parts)
        load(Math.min(zoom, TRAFFIC_MAX_ZOOM), x, y).then(
          (tile) => {
            draw(canvas, tile, zoom, parts, (coords.x - x * parts) * SIZE, (coords.y - y * parts) * SIZE)
            onFailed?.(false)
            done(undefined, canvas)
          },
          (error: Error) => {
            onFailed?.(true)
            done(error, canvas)
          },
        )
        return canvas
      },
    }) as unknown as new (options: L.GridLayerOptions) => L.GridLayer

    const layer = new Grid({
      tileSize: SIZE,
      minZoom: TRAFFIC_MIN_ZOOM + 1,
      maxZoom: 20,
      bounds: [
        [TRAFFIC_AREA.south, TRAFFIC_AREA.west],
        [TRAFFIC_AREA.north, TRAFFIC_AREA.east],
      ],
      zIndex: 2,
      attribution: '&copy; <a href="https://www.tomtom.com">TomTom</a>',
    }).addTo(map)
    shown.current = layer

    const refresh = () => {
      const next = trafficTiles(Date.now())
      if (document.hidden || next === address) return
      address = next
      loaded = new Map()
      layer.redraw()
    }
    const timer = setInterval(refresh, 30_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      layer.remove()
    }
  }, [map, onFailed])

  useEffect(() => {
    shown.current?.setOpacity(faint ? FAINT : 1)
  }, [map, faint, onFailed])

  return null
}
