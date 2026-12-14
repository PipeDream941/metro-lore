/**
 * Loads a city and holds what is on screen together: what is open, the URL, the keys.
 *
 * One panel, three levels: the map, a line's page, a station's page.
 * - `nav` is the open station. `openLine` is the line whose page is open, or lies beneath
 *   that station. `tour.lineId` is the line the station is being read along.
 * - Esc goes up one level, × closes everything, → and ← travel along the line.
 *   A platform date opens its archive temporarily, then returns to the station and tour.
 * - Every state has its link: ?line= ?station= ?view=era&year= ?districts=1 ?roads=1 ?hk=1 ?city=
 * - `spot` lights all lines at an interchange. Only `tour` controls where the arrows go.
 * - `compact` (720px and under) is the phone layout, with the panel as a sheet from below.
 */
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
import { buildEra } from './lib/era'
import { serviceEnds, stationLines } from './lib/line'
import { crossingStop, crossingStops } from './lib/crossing'
import type { CityEras } from './types/era'
import type { MapLayers } from './types/network'
import { useMediaQuery, useTheme, useViewport } from './hooks/useEnvironment'
import { buildModel, sequenceOf, stepFrom, type NetworkModel } from './lib/model'

const DEFAULT_CITY = 'shenzhen'

export default function App() {
  const [entry] = useState(() => new URLSearchParams(location.search))
  const [state, setState] = useState<{ model: NetworkModel } | { error: string } | null>(null)
  const [eras, setEras] = useState<CityEras | null>()

  useEffect(() => {
    const city = entry.get('city') ?? DEFAULT_CITY
    loadCity(city)
      .then(({ network, lore }) => setState({ model: buildModel(network, lore) }))
      .catch((e: unknown) => setState({ error: e instanceof Error ? e.message : String(e) }))
    loadEras(city).then(setEras).catch(() => setEras(null))
  }, [entry])

  // Only a direct archive link needs the dates at first paint. Otherwise show the map as soon as it loads.
  const waiting = entry.get('view') === 'era' && eras === undefined
  if (!state || ('model' in state && waiting)) return <div className="boot" aria-busy="true" />
  if ('error' in state)
    return (
      <div className="boot is-error" role="alert">
        <p>线网数据没能载入</p>
        <p className="boot-detail">{state.error}</p>
      </div>
    )
  return (
    <MotionConfig reducedMotion="user">
      <Atlas model={state.model} eras={eras ?? null} />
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

function Atlas({ model, eras }: { model: NetworkModel; eras: CityEras | null }) {
  const { theme, toggle: toggleTheme } = useTheme()
  const compact = useMediaQuery('(max-width: 720px)')
  const viewport = useViewport()
  const reducedMotion = !!useReducedMotion()
  const mapRef = useRef<MetroMapHandle>(null)
  const counter = useRef(1)
  const [intro] = useState(readIntroFlag)
  const crossing = model.city.context?.crossing

  const [nav, setNav] = useState<MapNav | null>(() => {
    if (new URL(location.href).searchParams.get('view') === 'era') return null
    const id = new URL(location.href).searchParams.get('station')
    return id && (model.stationById.has(id) || crossingStop(crossing, id)) ? { id, via: 'url', n: 0 } : null
  })
  const borderStop = crossingStop(crossing, nav?.id)
  // The line whose page is open, or lies beneath the station opened from it.
  const [openLine, setOpenLine] = useState<string | null>(() => {
    const id = new URL(location.href).searchParams.get('line')
    const lines = nav ? model.stationById.get(nav.id)?.lines ?? [] : [...model.lineById.keys()]
    return id && lines.includes(id) ? id : null
  })
  const [tour, setTour] = useState<{ lineId: string; seq?: string } | null>(() =>
    nav && !borderStop ? { lineId: openLine ?? model.stationById.get(nav.id)!.lines[0]! } : null,
  )
  const [direction, setDirection] = useState(0)
  // Kept apart: a pointer reaches a legend tile before the map has seen it leave.
  const [trackLine, setTrackLine] = useState<string | null>(null)
  const [tileLine, setTileLine] = useState<string | null>(null)
  const hoverLine = tileLine ?? trackLine
  /** On a line's page: the stop the reader came back from, and the one they point at. */
  const [place, setPlace] = useState<string | null>(null)
  const [peek, setPeek] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [layers, setLayers] = useState<MapLayers>(() => {
    const q = new URLSearchParams(location.search)
    return {
      districts: !!model.city.districtOverlay && q.get('districts') === '1',
      roads: !!model.city.context?.roads?.length && q.get('roads') === '1',
      hk: !!borderStop || (!!crossing && q.get('hk') === '1'),
    }
  })
  const [touched, setTouched] = useState(!!nav || !!openLine)
  const [, setSheetFull] = useState(false)
  // 年代: the network year by year, from sourced opening dates (?view=era&year=2009).
  const [view, setView] = useState<'map' | 'era'>(() => (new URLSearchParams(location.search).get('view') === 'era' ? 'era' : 'map'))
  const [eraYear, setEraYear] = useState<number>()
  const archive = useMemo(() => eras && buildEra(model, eras), [model, eras])
  const eraOn = view === 'era' && !!archive
  const returnTo = useRef<{ id: string; line: string | null } | null>(null)

  const eraNote = useMemo(() => {
    if (!archive) return undefined
    const name = openLine && model.lineById.get(openLine)?.name
    return { tag: `年代 · ${name || archive.scopeLabel}`, rest: archive.network ? '' : `其余 ${archive.missing.length} 条线路尚未核实，未绘入` }
  }, [model, archive, openLine])

  const station = nav ? model.stationById.get(nav.id) : undefined
  const lineId = station && tour && station.lines.includes(tour.lineId) ? tour.lineId : station?.lines[0]
  // Touring onto another line takes the page beneath along.
  const homeLine = openLine && (lineId ?? openLine)
  const pageLine = station || eraOn ? null : openLine
  const panelOpen = !!station || !!borderStop || !!pageLine

  const go = useCallback((id: string, via: NavVia, extra?: Partial<MapNav>) => {
    setNav({ id, via, n: ++counter.current, ...extra })
    setTileLine(null)
    setPeek(null)
    setTouched(true)
  }, [])

  const select = useCallback(
    (id: string, via: NavVia) => {
      if (crossingStop(crossing, id)) {
        setLayers((l) => l.hk ? l : { ...l, hk: true })
        setDirection(0)
        setOpenLine(null)
        setTour(null)
        return go(id, via)
      }
      const s = model.stationById.get(id)
      if (!s) return
      // Stay on the line being read when it stops here too.
      const same = [homeLine, tour?.lineId].find((l) => l && s.lines.includes(l))
      setDirection(0)
      setTour({ lineId: same ?? s.lines[0]! })
      if (same !== homeLine) setOpenLine(null)
      go(id, via)
    },
    [model, homeLine, tour?.lineId, go, crossing],
  )

  /** A line's page. Back from one of its own stops, it reopens at that stop. */
  const showLine = useCallback(
    (id: string) => {
      setPlace(station && homeLine === id ? station.id : null)
      setOpenLine(id)
      setNav(null)
      setPeek(null)
      setTileLine(null)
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
    setTileLine(null)
    setSheetFull(false)
  }, [])

  const toggleLine = useCallback((id: string) => (pageLine === id ? close() : showLine(id)), [pageLine, close, showLine])

  /** Both sides of the crossing fit once the reading panel has stepped aside. */
  const showPorts = () => {
    close()
    setTouched(true)
    setLayers((l) => ({ ...l, hk: true }))
    requestAnimationFrame(() => mapRef.current?.showPorts())
  }

  // A transfer's platform can have a different opening year and line from the reader's tour.
  const showEra = useCallback(
    (year?: number, platformLine?: string) => {
      returnTo.current = station && platformLine ? { id: station.id, line: homeLine } : null
      setNav(null)
      setOpenLine(platformLine ?? homeLine)
      setPlace(null)
      setPeek(null)
      setTileLine(null)
      setSheetFull(false)
      setSearchOpen(false)
      setEraYear(year)
      setView('era')
      setTouched(true)
    },
    [homeLine, station],
  )
  const toggleEra = useCallback(() => {
    if (view === 'map') return showEra()
    const back = returnTo.current
    if (back) {
      returnTo.current = null
      setOpenLine(back.line)
      go(back.id, 'link')
    }
    setView('map')
  }, [view, showEra, go])

  // The archive writes its line and year together. Either view keeps the independent layers.
  useEffect(() => {
    const url = new URL(location.href)
    const keep = (key: string, value?: string | null | false) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key))
    if (!eraOn) {
      keep('line', homeLine)
      keep('station', nav?.id)
    }
    for (const [key, enabled] of Object.entries(layers)) keep(key, enabled && '1')
    if (url.href !== location.href) history.replaceState(null, '', url)
  }, [homeLine, nav, eraOn, layers])

  useEffect(() => {
    /** Keyboard navigation takes over from the pointer, including a pending track preview. */
    const clearPreview = () => {
      setTileLine(null)
      mapRef.current?.clearHover()
    }
    const onKey = (e: KeyboardEvent) => {
      // The era view keeps its own keys; only closing About falls through.
      if (eraOn && !(aboutOpen && e.key === 'Escape')) return
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]')
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault()
        clearPreview()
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
          } else if (borderStop) {
            e.preventDefault()
            const stops = crossingStops(crossing)
            const next = stops[stops.indexOf(borderStop) + dir]
            if (next) select(next.id, 'link')
          } else if (pageLine && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
            // Set off from the end the key points away from.
            const seq = model.sequencesByLine.get(pageLine)?.[0]
            const { first, last } = serviceEnds(model, pageLine)
            const end = dir === 1 ? first : last
            if (end) board(end.id, seq?.key, dir)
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
        default:
          return
      }
      clearPreview()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen, aboutOpen, model, station, pageLine, homeLine, panelOpen, close, showLine, board, step, eraOn, borderStop, crossing, select])

  const spot: Spot | null = useMemo(() => {
    if (hoverLine) return { lineId: hoverLine, lines: [hoverLine], mode: 'hover' }
    if (borderStop && crossing) return { lineId: crossing.id, lines: [], mode: 'read' }
    if (station && lineId) return { lineId, lines: stationLines(model, station, lineId), mode: 'read' }
    if (pageLine) return { lineId: pageLine, lines: [pageLine], mode: 'line' }
    return null
  }, [hoverLine, pageLine, station, lineId, model, borderStop, crossing])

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
        layers={layers}
        onSelect={(id) => select(id, 'map')}
        onSelectLine={showLine}
        onHoverLine={setTrackLine}
        onInteract={onInteract}
      />
      <Masthead city={model.city.name} lines={stats.lines} stations={stats.stations} lore={stats.lore} note={eraOn ? eraNote : undefined} />
      <Toolbar
        theme={theme}
        compact={compact}
        aboutOpen={aboutOpen}
        city={model.city}
        layers={layers}
        onToggleLayer={(key) => {
          setTouched(true)
          if (key === 'hk' && borderStop) close()
          setLayers((l) => ({ ...l, [key]: !l[key] }))
        }}
        onLocate={showPorts}
        onSearch={() => setSearchOpen(true)}
        onTheme={toggleTheme}
        onAbout={() => setAboutOpen((o) => !o)}
        era={hasEras(model.city.cityId) ? { on: eraOn, onToggle: eras ? toggleEra : undefined } : undefined}
      />
      {!eraOn && (
        <LineLegend lines={model.lines} spot={spot?.lines} current={pageLine ?? lineId ?? null} onHover={setTileLine} onToggle={toggleLine} />
      )}
      {!compact && !eraOn && <ZoomControls onZoom={(f) => mapRef.current?.zoomBy(f)} onFit={() => mapRef.current?.fitAll()} />}
      {!eraOn && layers.districts && model.city.districtOverlay?.credit && (
        <a className="map-credit" href={model.city.districtOverlay.credit.url} target="_blank" rel="noreferrer">{model.city.districtOverlay.credit.title}</a>
      )}
      <Hint show={!touched && !eraOn} compact={compact} />
      <AnimatePresence>
        {eraOn && (
          <EraView
            key="era"
            model={model}
            archive={archive!}
            lineId={homeLine}
            onLine={setOpenLine}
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
            borderStop={borderStop}
            lineId={(pageLine ?? lineId ?? crossing?.id)!}
            seqKey={tour?.seq}
            archive={archive}
            place={place}
            direction={direction}
            compact={compact}
            viewportHeight={viewport.h}
            onLineChange={(id) => {
              setTour({ lineId: id })
              if (station) go(station.id, 'platform')
            }}
            onLine={showLine}
            onBoard={board}
            onPeek={setPeek}
            onEra={showEra}
            onStep={step}
            onAlong={along}
            onJump={(id) => select(id, 'link')}
            onShowPorts={showPorts}
            onClose={close}
            onSheetChange={setSheetFull}
          />
        )}
      </AnimatePresence>
      <SearchPalette open={searchOpen} model={model} onClose={() => setSearchOpen(false)} onPick={(id) => select(id, 'search')} />
      <AboutPanel open={aboutOpen} city={model.city} loreCount={stats.lore} onClose={() => setAboutOpen(false)} />
    </div>
  )
}
