/** What a station's page and a line's page share. */
import type { Variants } from 'motion/react'

/** How each block of a page settles in, one after another. They leave with the page, see LoreDrawer. */
export const item: Variants = {
  enter: { opacity: 0, y: 12 },
  center: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 30 } },
}

export function SectionHead({ cn, en }: { cn: string; en: string }) {
  return (
    <div className="sec-head">
      <span className="sec-cn">{cn}</span>
      <span className="sec-en">{en}</span>
      <span className="sec-rule" />
    </div>
  )
}
