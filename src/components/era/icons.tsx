/** Icons of the 年代 view. */
import type { SVGProps } from 'react'

const base = (props: SVGProps<SVGSVGElement>) => ({
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...props,
})

/** Tree rings: one per year. */
export const EraIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <circle cx="12" cy="12" r="8.4" />
    <path d="M12 7.3a4.7 4.7 0 1 1-4.7 4.7" />
    <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
  </svg>
)

export const PlayIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M8.6 6.6c0-.8.9-1.3 1.6-.9l8.2 5.4c.6.4.6 1.4 0 1.8l-8.2 5.4c-.7.4-1.6-.1-1.6-.9z" fill="currentColor" strokeWidth={1.2} />
  </svg>
)

export const PauseIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M9 6.5v11M15 6.5v11" strokeWidth={2.6} />
  </svg>
)

export const ReplayIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M5.2 12a6.8 6.8 0 1 0 2-4.8" />
    <path d="M6.6 3.8v3.6h3.6" />
  </svg>
)

export const ArchiveIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base(p)}>
    <path d="M6 4.5h9.5l3 3V19a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5Z" />
    <path d="M9 10h6.5M9 13.5h6.5M9 17h3.5" />
  </svg>
)
