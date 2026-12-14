/** How a line is named in a page: its number tile, and the chip that leads along it. */
import type { CSSProperties } from 'react'
import { inkOn } from '../../lib/color'
import type { Line } from '../../types/network'
import { ChevronIcon } from './icons'

/** Line number tile in the official colour. */
export function LineMark({ line, size = 'md' }: { line: Line; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`line-mark line-mark-${size} lc`} style={{ '--c': line.color, color: inkOn(line.color) } as CSSProperties}>
      {line.shortName}
    </span>
  )
}

/**
 * Line tile + name on a station's page: picks the line to tour, and once active leads to
 * that line's own page. A compact chip folds its name away unless it is the active one,
 * so busy interchanges stay on one row.
 */
export function LineChip({
  line,
  active,
  compact,
  onClick,
  title,
}: {
  line: Line
  active?: boolean
  compact?: boolean
  onClick?: () => void
  title?: string
}) {
  return (
    <button
      type="button"
      className={`chip lc${active ? ' is-active' : ''}${compact ? ' is-compact' : ''}`}
      style={{ '--c': line.color } as CSSProperties}
      onClick={onClick}
      aria-pressed={active}
      aria-label={compact ? line.name : undefined}
      title={title}
    >
      <LineMark line={line} size="sm" />
      <span className="chip-name">{line.name}</span>
      <ChevronIcon className="chip-go" />
    </button>
  )
}
