import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { inkOn } from '../../lib/color'
import type { Line } from '../../types/network'
import { EraIcon } from '../era/icons'
import { DistrictIcon, FitIcon, InfoIcon, MinusIcon, MoonIcon, PlusIcon, SearchIcon, SunIcon } from './icons'

const cls = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

export function Masthead({
  city,
  lines,
  stations,
  lore,
  note,
}: {
  city: string
  lines: number
  stations: number
  lore: number
  /** Replaces the network stats while another view (年代) is up. */
  note?: { tag: string; rest: string }
}) {
  return (
    <motion.header className="masthead" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}>
      <span className="seal" aria-hidden="true">
        {city.slice(0, 1)}
      </span>
      <div>
        <h1 className="mh-title">Metro Lore</h1>
        <p className="mh-sub">{city} · 城市地下风物志</p>
        {note ? (
          <p className="mh-note">
            <span className="mh-note-tag">{note.tag}</span>
            {note.rest && <span className="mh-note-rest">{note.rest}</span>}
          </p>
        ) : (
          <p className="mh-stats">
            {lines} 条线路 · {stations} 个站点
            {lore > 0 && (
              <>
                {' · '}
                <i className="mh-dot" aria-hidden="true" />
                {lore} 站已考据
              </>
            )}
          </p>
        )}
      </div>
    </motion.header>
  )
}

export function Toolbar({
  theme,
  compact,
  aboutOpen,
  districtsVisible,
  onToggleDistricts,
  onSearch,
  onTheme,
  onAbout,
  era,
}: {
  theme: 'light' | 'dark'
  compact: boolean
  aboutOpen: boolean
  districtsVisible: boolean
  onToggleDistricts?: () => void
  onSearch(): void
  onTheme(origin: { x: number; y: number }): void
  onAbout(): void
  /** 年代 toggle, when the city has opening dates. */
  era?: { on: boolean; onToggle(): void }
}) {
  return (
    <motion.div className="toolbar" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}>
      {!era?.on && (
        <button type="button" className="tool tool-search glass" onClick={onSearch} aria-label="搜索站名">
          <SearchIcon />
          {!compact && (
            <>
              <span>搜索站名</span>
              <kbd>/</kbd>
            </>
          )}
        </button>
      )}
      {era && (
        <button
          type="button"
          className={cls('tool tool-era glass', era.on && 'is-on')}
          onClick={era.onToggle}
          aria-pressed={era.on}
          aria-label={era.on ? '回到现状线网' : '年代：按年份看线路开通'}
          title={era.on ? '回到现状线网（Esc）' : '年代：按年份看线路开通'}
        >
          <EraIcon />
          {!compact && <span>年代</span>}
        </button>
      )}
      {onToggleDistricts && !era?.on && (
        <button
          type="button"
          className={cls('tool glass', districtsVisible && 'is-on')}
          onClick={onToggleDistricts}
          aria-label="区划示意"
          aria-pressed={districtsVisible}
          title={districtsVisible ? '关闭区划示意' : '显示区划示意'}
        >
          <DistrictIcon />
        </button>
      )}
      <button
        type="button"
        className="tool glass"
        onClick={(e) => onTheme({ x: e.clientX, y: e.clientY })}
        aria-label={theme === 'dark' ? '切换到纸感浅色' : '切换到墨夜深色'}
        title={theme === 'dark' ? 'Paper Light' : 'Ink Dark'}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={theme}
            className="tool-icon"
            initial={{ opacity: 0, rotate: -60, scale: 0.6 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 60, scale: 0.6 }}
            transition={{ type: 'spring', stiffness: 300, damping: 22 }}
          >
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </motion.span>
        </AnimatePresence>
      </button>
      <button type="button" className={cls('tool glass', aboutOpen && 'is-on')} onClick={onAbout} aria-label="关于与图例" aria-expanded={aboutOpen}>
        <InfoIcon />
      </button>
    </motion.div>
  )
}

/** Every line as a tile: rest on one to light it up, press it for the line's page. */
export function LineLegend({
  lines,
  spot,
  current,
  onHover,
  onToggle,
}: {
  lines: Line[]
  spot: string | null
  /** The line being read, as a page or along a station's tour. */
  current: string | null
  onHover(id: string | null): void
  onToggle(id: string): void
}) {
  const ref = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()
  // The row scrolls sideways on a phone; keep the current tile in sight.
  useEffect(() => {
    const nav = ref.current
    const tile = nav?.querySelector<HTMLElement>('[aria-current]')
    if (nav && tile) nav.scrollTo({ left: tile.offsetLeft - (nav.clientWidth - tile.offsetWidth) / 2, behavior: reducedMotion ? 'auto' : 'smooth' })
  }, [current, reducedMotion])
  const hoverOnly = (fn: () => void) => (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse') fn()
  }
  return (
    <motion.nav ref={ref} className="legend glass" aria-label="线路" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.5, ease: [0.22, 1, 0.36, 1] }}>
      {lines.map((l) => (
        <button
          key={l.id}
          type="button"
          className={cls('legend-btn lc', spot && spot !== l.id && 'is-dim', current === l.id && 'is-active', l.shortName.length > 2 && 'is-wide')}
          style={{ '--c': l.color, color: inkOn(l.color) } as CSSProperties}
          onPointerEnter={hoverOnly(() => onHover(l.id))}
          onPointerLeave={hoverOnly(() => onHover(null))}
          onFocus={() => onHover(l.id)}
          onBlur={() => onHover(null)}
          onClick={() => onToggle(l.id)}
          aria-current={current === l.id ? 'true' : undefined}
          aria-label={l.name}
          title={l.name}
        >
          {l.shortName}
        </button>
      ))}
    </motion.nav>
  )
}

export function ZoomControls({ onZoom, onFit }: { onZoom(f: number): void; onFit(): void }) {
  return (
    <motion.div className="zoom glass" role="group" aria-label="缩放" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}>
      <button type="button" onClick={() => onZoom(1.6)} aria-label="放大" title="放大（+）">
        <PlusIcon />
      </button>
      <button type="button" onClick={() => onZoom(1 / 1.6)} aria-label="缩小" title="缩小（−）">
        <MinusIcon />
      </button>
      <button type="button" onClick={onFit} aria-label="查看全图" title="全图（0）">
        <FitIcon />
      </button>
    </motion.div>
  )
}

export function Hint({ show, compact }: { show: boolean; compact: boolean }) {
  return (
    <AnimatePresence>
      {show && (
        <motion.p
          className="hint"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0, transition: { delay: 2.6, duration: 0.8 } }}
          exit={{ opacity: 0, transition: { duration: 0.3 } }}
        >
          {compact ? '双指缩放 · 轻点站点或线路阅读' : '拖拽平移 · 滚轮或双指缩放 · 点击站点或线路阅读'}
        </motion.p>
      )}
    </AnimatePresence>
  )
}
