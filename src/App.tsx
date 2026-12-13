/**
 * Loads a city and holds what is on screen together: what is open, the URL, the keys.
 *
 * One panel, three levels: the map, a line's page, a station's page.
 * - `nav` is the open station. `openLine` is the line whose page is open, or lies beneath
 *   that station. `tour.lineId` is the line the station is being read along.
 * - Esc goes up one level, × closes everything, → and ← travel along the line.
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
import { scopeOf } from './lib/era'
import { stationLines } from './lib/line'
import type { CityEras } from './types/era'
import type { MapLayers } from './types/network'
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
      hk: !!model.city.context?.crossing && q.get('hk') === '1',
    }
  })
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

  const go = useCallback((id: string, via: NavVia, extra?: Partial<MapNav>) => {
    setNav({ id, via, n: ++counter.current, ...extra })
    setTileLine(null)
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

  // An open line stays open underneath, to come back to.
  const showEra = useCallback(
    (year?: number) => {
      setNav(null)
      setOpenLine(homeLine)
      setPlace(null)
      setPeek(null)
      setTileLine(null)
      setSheetFull(false)
      setSearchOpen(false)
      setEraYear(year)
      setView('era')
      setTouched(true)
    },
    [homeLine],
  )
  const toggleEra = useCallback(() => (view === 'map' ? showEra() : setView('map')), [view, showEra])

  // Keep independent layers in the link, including when returning from 年代.
  useEffect(() => {
    const url = new URL(location.href)
    const keep = (key: string, value?: string | null | false) => (value ? url.searchParams.set(key, value) : url.searchParams.delete(key))
    keep('line', !eraOn && homeLine)
    keep('station', station?.id)
    for (const [key, enabled] of Object.entries(layers)) keep(key, enabled && '1')
    history.replaceState(null, '', url)
  }, [homeLine, station, eraOn, layers])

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
        default:
          return
      }
      clearPreview()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [searchOpen, aboutOpen, model, station, pageLine, homeLine, panelOpen, close, showLine, board, step, eraOn])

  const spot: Spot | null = useMemo(() => {
    if (hoverLine) return { lineId: hoverLine, lines: [hoverLine], mode: 'hover' }
    if (station && lineId) return { lineId, lines: stationLines(model, station, lineId), mode: 'read' }
    if (pageLine) return { lineId: pageLine, lines: [pageLine], mode: 'line' }
    return null
  }, [hoverLine, pageLine, station, lineId, model])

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
          setLayers((l) => ({ ...l, [key]: !l[key] }))
        }}
        onLocate={showPorts}
        onSearch={() => setSearchOpen(true)}
        onTheme={toggleTheme}
        onAbout={() => setAboutOpen((o) => !o)}
        era={eras ? { on: eraOn, onToggle: toggleEra } : undefined}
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
