/** Non-interactive roads and a border inset behind the rail network, in schematic units. */
import { memo, type CSSProperties } from 'react'
import type { Coord, MapContext } from '../../types/network'

/** Stay attached to a map point while keeping a constant size on screen. */
const anchor = ({ x, y }: Coord) => ({ '--x': `${x}px`, '--y': `${y}px` }) as CSSProperties

/** Paired edges with an unbroken centre distinguish road corridors from the railway. */
export const Roads = memo(function Roads({ roads }: { roads: NonNullable<MapContext['roads']> }) {
  return (
    <g className="road-layer" textAnchor="middle" dominantBaseline="central">
      {roads.map((road) => (
        <g key={road.name}>
          <path d={road.path} className="road-edge" />
          <path d={road.path} className="road-surface" />
          <g className="pin" style={anchor(road.label)}>
            <text className="road-label" transform={`rotate(${road.label.angle ?? 0})`}>{road.name}</text>
          </g>
        </g>
      ))}
    </g>
  )
})

/** Stop at the two checkpoints. Both trains continue south from the same junction. */
export const Crossing = memo(function Crossing({ crossing }: { crossing: NonNullable<MapContext['crossing']> }) {
  const { via, ports, towards, name } = crossing
  return (
    <g className="crossing-layer" textAnchor="middle">
      {ports.map((port) => {
        const side = Math.sign(via.x - port.x)
        return (
          <g key={port.name}>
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
      <g className="pin" style={anchor(via)}>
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
