/** Non-interactive roads and a border inset behind the rail network, in schematic units. */
import { memo, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react'
import type { Camera } from '../../lib/camera'
import type { Coord, DistrictOverlay, MapContext } from '../../types/network'
import { roadMarks, roadZoom, visibleFrom, type RoadAtlas } from './roads'
import type { OverviewLabel, Scene } from './scene'

/** Stay attached to a map point while keeping a constant size on screen. */
const anchor = ({ x, y }: Coord) => ({ '--x': `${x}px`, '--y': `${y}px` }) as CSSProperties

interface RoadProps {
  atlas: RoadAtlas
  cam: Camera
  scene: Scene
  hubs: OverviewLabel[]
  districts?: DistrictOverlay
}

/** Paint the edges first so the lighter surfaces merge at junctions. */
const Corridors = memo(function Corridors({ atlas, k }: Pick<RoadProps, 'atlas'> & { k: number }) {
  return (['arterial', 'express', 'motorway'] as const).map((kind) => {
    if (k < visibleFrom[kind]) return null
    const group = atlas.routes.filter(({ road }) => road.kind === kind)
    return (
      <g key={kind} data-kind={kind}>
        {group.map(({ road }) => <path key={road.name} d={road.path} className="road-edge" />)}
        {group.map(({ road }) => <path key={road.name} d={road.path} className="road-surface" />)}
      </g>
    )
  })
})

/** Subscribe only while the layer is visible. Pan and zoom inside a band use SVG transforms alone. */
export const Roads = memo(function Roads({ atlas, cam, scene, hubs, districts }: RoadProps) {
  const [k, setZoom] = useState(() => cam.width > 1 ? roadZoom(cam.view.k) : 0)
  useLayoutEffect(() => {
    let previous = -1
    return cam.subscribe((view) => {
      const scale = roadZoom(cam.destination?.k ?? view.k)
      if (scale === previous) return
      previous = scale
      setZoom(scale)
    })
  }, [cam])
  const marks = useMemo(() => roadMarks(atlas, k, scene, hubs, districts), [atlas, k, scene, hubs, districts])
  return (
    <g className="road-layer" data-scale={k} textAnchor="middle" dominantBaseline="central">
      <Corridors atlas={atlas} k={k} />
      {marks.map(({ text, road, angle, x, y, shieldWidth: w }) => (
        <g key={`${road.name}-${text}-${x}-${y}`} className="pin" style={anchor({ x, y })} data-road={road.name} data-kind={road.kind}>
          {w ? (
            <g className="road-shield">
              <rect x={-w / 2} y={-8} width={w} height={16} rx={4} />
              <text>{text}</text>
            </g>
          ) : (
            <text className="road-label" writingMode={angle === 90 ? 'vertical-rl' : undefined}
              transform={angle && angle !== 90 ? `rotate(${angle})` : undefined}>{text}</text>
          )}
        </g>
      ))}
    </g>
  )
})

/** Stop at the two checkpoints. Both trains continue south from the same junction. */
export const Crossing = memo(function Crossing({ crossing, active }: { crossing: NonNullable<MapContext['crossing']>; active?: string | null }) {
  const { via, ports, towards, name } = crossing
  return (
    <g className="crossing-layer" textAnchor="middle">
      {ports.map((port) => {
        const side = Math.sign(via.x - port.x)
        return (
          <g key={port.id} data-crossing={port.id} data-active={active === port.id}>
            <path className="crossing-track" d={`M ${port.x} ${port.y} V ${via.y - 62} q 0 18 ${side * 18} 18 H ${via.x - side * 44} q ${side * 44} 0 ${side * 44} 44`} />
            <g className="pin" style={anchor(port)}>
              <circle className="crossing-stop" r="4" />
              <text className="crossing-stop-name" y="-10">{port.name}</text>
              <text className="crossing-gate" y="-29">经{port.checkpoint}过关</text>
            </g>
          </g>
        )
      })}
      <path className="crossing-track" d={`M ${via.x} ${via.y} v 66`} />
      <g className="pin" style={anchor({ x: via.x, y: via.y - 44 })}>
        <text className="crossing-title" y="-10">{name}</text>
      </g>
      <g className="pin" style={anchor(via)} data-crossing={via.id} data-active={active === via.id}>
        <circle className="crossing-stop" r="4" />
        <text className="crossing-stop-name" x="15" y="4" textAnchor="start">{via.name}</text>
      </g>
      <g className="pin" style={anchor({ x: via.x, y: via.y + 66 })}>
        <path className="crossing-arrow" d="M-4 -4 L0 1 L4 -4" />
        <text className="crossing-compact" y="13">{name}</text>
        <text className="crossing-destination" x="15" y="2" textAnchor="start">往{towards}</text>
      </g>
    </g>
  )
})
