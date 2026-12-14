/** What the app adapts to: media queries, the size of the window, the reader's theme. */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const m = matchMedia(query)
      m.addEventListener('change', notify)
      return () => m.removeEventListener('change', notify)
    },
    () => matchMedia(query).matches,
    () => false,
  )
}

export function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}

export type Theme = 'light' | 'dark'
const THEME_KEY = 'metro-lore:theme'

function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' ? v : null
  } catch {
    return null
  }
}

/** Paper Light / Ink Dark. Follows the system until the reader picks one. */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#121211' : '#f3efe6')
  }, [theme])

  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)')
    const on = () => {
      if (!storedTheme()) setTheme(m.matches ? 'dark' : 'light')
    }
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])

  const toggle = (origin?: { x: number; y: number }) => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      /* preference just won't persist */
    }
    const apply = () => {
      flushSync(() => setTheme(next))
      document.documentElement.dataset.theme = next
    }
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!origin || reduce || !document.startViewTransition) return apply()
    const radius = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y))
    const transition = document.startViewTransition(apply)
    transition.ready
      .then(() =>
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${origin.x}px ${origin.y}px)`, `circle(${radius}px at ${origin.x}px ${origin.y}px)`] },
          { duration: 720, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
        ),
      )
      .catch(() => undefined)
  }

  return { theme, toggle }
}
