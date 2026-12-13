import { AnimatePresence, MotionConfig, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EraView } from './components/era/EraView'
import { DRAWER_WIDTH, LoreDrawer } from './components/lore/LoreDrawer'
import { MetroMap, type MapNav, type MetroMapHandle, type NavVia, type Spot } from './components/map/MetroMap'
import { AboutPanel } from './components/ui/AboutPanel'
import { Hint, LineLegend, Masthead, Toolbar, ZoomControls } from './components/ui/Chrome'
import { SearchPalette } from './components/ui/SearchPalette'
import { HMR_RELOAD_FLAG, loadCity } from './data/cities'
import { hasEras, loadEras } from './data/eras'
import { scopeOf } from './lib/era'
import type { CityEras } from './types/era'
import { useMediaQuery, useTheme, useViewport } from './hooks/useEnvironment'
import { buildModel, sequenceOf, stepFrom, type NetworkModel } from './lib/model'

const DEFAULT_CITY = 'shenzhen'

export default function App() {
  const [state, setState] = useState<{ model: NetworkModel } | { error: string } | null>(null)

  useEffect(() => {
    const city = new URL(location.href).searchParams.get('city') ?? DEFAULT_CITY
    loadCity(city)
      .then(({ network, lore }) => setState({ model: buildModel(network, lore) }))
      .catch((e: unknown) => setState({ error: e instanceof Error ? e.message : String(e) }))
  }, [])

  if (!state) return <div className="boot" aria-busy="true" />
  if ('error' in state)
    return (
      <div className="boot is-error" role="alert">
        <p>线网数据没能载入</p>
        <p className="boot-detail">{state.error}</p>
      </div>
    )
  return (
    <MotionConfig reducedMotion="user">
      <Atlas model={state.model} />
    </MotionConfig>
  )
}

function readIntroFlag() {
  try {
    const reloaded = sessionStorage.getItem(HMR_RELOAD_FLAG)
    sessionStorage.removeItem(HMR_RELOAD_FLAG)
    return !reloaded
  } catch {
    return true
  }
}

function Atlas({ model }: { model: NetworkModel }) {
  const { theme, toggle: toggleTheme } = useTheme()
  const compact = useMediaQuery('(max-width: 720px)')
  const viewport = useViewport()
  const reducedMotion = !!useReducedMotion()
  const mapRef = useRef<MetroMapHandle>(null)
  const counter = useRef(1)
  const [intro] = useState(readIntroFlag)

  const [nav, setNav] = useState<MapNav | null>(() => {
    const id = new URL(location.href).searchParams.get('station')
    return id && model.stationById.has(id) ? { id, via: 'url', n: 0 } : null
  })
  // The line whose page is open, or lies beneath the station opened from it.
  const [openLine, setOpenLine] = useState<string | null>(() => {
    const id = new URL(location.href).searchParams.get('line')
    const lines = nav ? model.stationById.get(nav.id)!.lines : [...model.lineById.keys()]
    return id && lines.includes(id) ? id : null
  })
  const [tour, setTour] = useState<{ lineId: string; seq?: string } | null>(() =>
    nav ? { lineId: openLine ?? model.stationById.get(nav.id)!.lines[0]! } : null,
  )
  const [direction, setDirection] = useState(0)
  const [hoverLine, setHoverLine] = useState<string | null>(null)
  /** On a line's page: the stop the reader came back from, and the one they point at. */
  const [place, setPlace] = useState<string | null>(null)
  const [peek, setPeek] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [districtsVisible, setDistrictsVisible] = useState(() => new URLSearchParams(location.search).get('districts') === '1')
  const [touched, setTouched] = useState(!!nav || !!openLine)
  const [, setSheetFull] = useState(false)
  // 年代: the network year by year, from sourced opening dates (?view=era&year=2009).
  const [view, setView] = useState<'map' | 'era'>(() => (new URLSearchParams(location.search).get('view') === 'era' ? 'era' : 'map'))
  const [eraYear, setEraYear] = useState<number>()
  const [eras, setEras] = useState<CityEras | null>(null)
  const eraOn = view === 'era' && !!eras

  useEffect(() => {
    if (!hasEras(model.city.cityId)) return
    let live = true
    loadEras(model.city.cityId)
      .then((data) => live && setEras(data))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [model])

  const eraNote = useMemo(() => {
    if (!eras) return undefined
    const scope = scopeOf(model, eras)
    return { tag: `年代 · ${scope.label}`, rest: scope.network ? '' : `其余 ${scope.missing.length} 条线路尚未核实，未绘入` }
  }, [model, eras])

  const station = nav ? model.stationById.get(nav.id) : undefined
  const lineId = station && tour && station.lines.includes(tour.lineId) ? tour.lineId : station?.lines[0]
  // Touring onto another line takes the page beneath along.
  const homeLine = openLine && (lineId ?? openLine)
  const pageLine = station || eraOn ? null : openLine
  const panelOpen = !!station || !!pageLine
  const districtOverlay = model.city.districtOverlay

  const go = useCallback((id: string, via: NavVia, extra?: Partial<MapNav>) => {
    setNav({ id, via, n: ++counter.current, ...extra })
    setPeek(null)
    setTouched(true)
  }, [])

  const select = useCallback(
    (id: string, via: NavVia) => {
      const s = model.stationById.get(id)
      if (!s) return
      // Stay on the line being read when it stops here too.
      const same = [homeLine, tour?.lineId].find((l) => l && s.lines.includes(l))
      setDirection(0)
      setTour({ lineId: same ?? s.lines[0]! })
      if (same !== homeLine) setOpenLine(null)
      go(id, via)
    },
    [model, homeLine, tour?.lineId, go],
  )

  /** A line's page. Back from one of its own stops, it reopens at that stop. */
  const showLine = useCallback(
    (id: string) => {
      setPlace(station && homeLine === id ? station.id : null)
      setOpenLine(id)
      setNav(null)
      setPeek(null)
      setHoverLine(null)
      setDirection(0)
      setTouched(true)
    },
    [station, homeLine],
  )

  const board = useCallback(
    (id: string, seq?: string, dir: 1 | -1 | 0 = 0) => {
      if (!pageLine) return
      setDirection(dir)
      setTour({ lineId: pageLine, seq })
      go(id, 'link')
    },
    [pageLine, go],
  )

  const step = useCallback(
    (dir: 1 | -1) => {
      if (!station || !lineId) return
      const next = stepFrom(model, station.id, lineId, dir, tour?.seq)
      if (!next) return
      setDirection(dir)
      setTour({ lineId: next.lineId, seq: next.seqKey })
      go(next.id, 'tour', { from: station.id, lineId: next.lineId })
    },
    [model, station, lineId, tour?.seq, go],
  )

  const along = useCallback(
    (id: string) => {
      if (!station || !lineId) return
      const seq = sequenceOf(model, station.id, lineId, tour?.seq)
      if (!seq || !seq.stationIds.includes(id)) return select(id, 'link')
      setDirection(Math.sign(seq.stationIds.indexOf(id) - seq.stationIds.indexOf(station.id)))
      setTour({ lineId, seq: seq.key })
      go(id, 'tour', { from: station.id, lineId })
    },
    [model, station, lineId, tour?.seq, go, select],
  )

  const close = useCallback(() => {
    setNav(null)
    setOpenLine(null)
    setPeek(null)
    setSheetFull(false)
  }, [])

  const toggleLine = useCallback((id: string) => (pageLine === id ? close() : showLine(id)), [pageLine, close, showLine])

  // An open line stays open underneath, to come back to.
  const showEra = useCallback(
    (year?: number) => {
      setNav(null)
      setOpenLine(homeLine)
      setPlace(null)
      setPeek(null)
      setHoverLine(null)
      setSheetFull(false)
      setSearchOpen(false)
      setEraYear(year)
      setView('era')
      setTouched(true)
    },
    [homeLine],
  )
  const toggleEra = useCallback(() => (view === 'map' ? showEra() : setView('map')), [view, showEra])

  // Keep the open page and the district layer in the shareable map URL.
  useEffect(() => {
    const url = new URL(location.href)
    const keep = (key: string, value?: string | null | false) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key))
    keep('line', !eraOn && homeLine)
    keep('station', station?.id)
    keep('districts', districtsVisible && districtOverlay && '1')
    history.replaceState(null, '', url)
  }, [homeLine, station, eraOn, districtsVisible, districtOverlay])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The era view keeps its own keys; only closing About falls through.
      if (eraOn && !(aboutOpen && e.key === 'Escape')) return
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        setSearchOpen(true)
        return
      }
      if (typing || searchOpen || e.metaKey || e.ctrlKey || e.altKey) return
      switch (e.key) {
        case 'Escape':
          // One level up: from a station to the line it was opened from, then to the map.
          if (aboutOpen) setAboutOpen(false)
          else if (station && homeLine) showLine(homeLine)
          else if (panelOpen) close()
          break
        case 'ArrowRight':
        case 'ArrowDown':
        case 'ArrowLeft':
        case 'ArrowUp': {
          const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
          if (station) {
            e.preventDefault()
            step(dir)
          } else if (pageLine && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
            // Set off from the end the key points away from.
            const seq = model.sequencesByLine.get(pageLine)?.[0]
            const end = seq?.stationIds.at(dir === 1 ? 0 : -1)
            if (end) board(end, seq!.key, dir)
          }
          break
        }
        case '+':
        case '=':
          mapRef.current?.zoomBy(1.6)
          break
        case '-':
        case '_':
          mapRef.current?.zoomBy(1 / 1.6)
          break
        case '0':
          mapRef.current?.fitAll()
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen, aboutOpen, model, station, pageLine, homeLine, panelOpen, close, showLine, board, step, eraOn])

  const spot: Spot | null = useMemo(() => {
    if (hoverLine) return { lineId: hoverLine, mode: 'hover' }
    if (station && lineId) return { lineId, mode: 'read' }
    if (pageLine) return { lineId: pageLine, mode: 'line' }
    return null
  }, [hoverLine, pageLine, station, lineId])

  const occlusion = useMemo(() => {
    if (!panelOpen) return { right: 0, bottom: 0 }
    return compact ? { right: 0, bottom: Math.round(viewport.h * 0.5) } : { right: DRAWER_WIDTH + 32, bottom: 0 }
  }, [panelOpen, compact, viewport.h])

  const stats = useMemo(
    () => ({
      lines: model.lines.length,
      stations: model.stations.length,
      lore: new Set([...model.lore.keys()].map((id) => model.stationById.get(id)!.name)).size,
    }),
    [model],
  )

  const onInteract = useCallback(() => setTouched(true), [])

  // On a phone the legend rides above the line's sheet, to move on to another line.
  const panel = compact ? (pageLine ? 'line-sheet' : undefined) : panelOpen ? 'open' : undefined

  return (
    <div className="app" data-panel={panel} data-view={eraOn ? 'era' : undefined}>
      <MetroMap
        ref={mapRef}
        model={model}
        nav={nav}
        line={pageLine}
        peek={pageLine && peek}
        spot={spot}
        occlusion={occlusion}
        intro={intro}
        reducedMotion={reducedMotion}
        compact={compact}
        districtsVisible={districtsVisible}
        onSelect={(id) => select(id, 'map')}
        onSelectLine={showLine}
        onHoverLine={setHoverLine}
        onInteract={onInteract}
      />
      <Masthead city={model.city.name} lines={stats.lines} stations={stats.stations} lore={stats.lore} note={eraOn ? eraNote : undefined} />
      <Toolbar
        theme={theme}
        compact={compact}
        aboutOpen={aboutOpen}
        districtsVisible={districtsVisible}
        onToggleDistricts={districtOverlay ? () => setDistrictsVisible((visible) => !visible) : undefined}
        onSearch={() => setSearchOpen(true)}
        onTheme={toggleTheme}
        onAbout={() => setAboutOpen((o) => !o)}
        era={eras ? { on: eraOn, onToggle: toggleEra } : undefined}
      />
      {!eraOn && (
        <LineLegend lines={model.lines} spot={spot?.mode === 'read' ? null : (spot?.lineId ?? null)} current={pageLine ?? lineId ?? null} onHover={setHoverLine} onToggle={toggleLine} />
      )}
      {!compact && !eraOn && <ZoomControls onZoom={(f) => mapRef.current?.zoomBy(f)} onFit={() => mapRef.current?.fitAll()} />}
      <Hint show={!touched && !eraOn} compact={compact} />
      <AnimatePresence>
        {eraOn && (
          <EraView
            key="era"
            model={model}
            eras={eras!}
            compact={compact}
            reducedMotion={reducedMotion}
            viewportHeight={viewport.h}
            startYear={eraYear}
            paused={aboutOpen}
            onExit={toggleEra}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {panelOpen && !eraOn && (
          <LoreDrawer
            key="lore"
            model={model}
            station={station}
            lineId={(pageLine ?? lineId)!}
            seqKey={tour?.seq}
            eras={eras}
            place={place}
            direction={direction}
            compact={compact}
            viewportHeight={viewport.h}
            onLineChange={(id) => setTour({ lineId: id })}
            onLine={showLine}
            onBoard={board}
            onPeek={setPeek}
            onEra={showEra}
            onStep={step}
            onAlong={along}
            onJump={(id) => select(id, 'link')}
            onClose={close}
            onSheetChange={setSheetFull}
          />
        )}
      </AnimatePresence>
      <SearchPalette open={searchOpen} model={model} onClose={() => setSearchOpen(false)} onPick={(id) => select(id, 'search')} />
      <AboutPanel open={aboutOpen} source={model.city.source} districtOverlay={districtOverlay} loreCount={stats.lore} onClose={() => setAboutOpen(false)} />
    </div>
  )
}
