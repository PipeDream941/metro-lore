/** A compact map key with independent switches for the available geographic layers. */
import { useEffect, useRef, useState } from 'react'
import type { CityNetwork, MapLayers } from '../../types/network'
import { DistrictIcon } from './icons'

interface Props {
  city: CityNetwork
  layers: MapLayers
  onToggle(id: keyof MapLayers): void
  onLocate(): void
}

/** Escape dismisses this menu before the map underneath can change pages. */
export function LayerPicker({ city, layers, onToggle, onLocate }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const { roads, crossing } = city.context ?? {}
  const options: { id: keyof MapLayers; title: string; detail: string }[] = []
  if (city.districtOverlay) options.push({ id: 'districts', title: '区域边界', detail: city.districtOverlay.scope.split('。')[0]! })
  if (roads?.length) options.push({ id: 'roads', title: '主要道路', detail: roads.map((road) => road.name).join('、') })
  if (crossing) options.push({ id: 'hk', title: crossing.name, detail: `${crossing.ports.map((p) => p.name).join('、')}两支线，经${crossing.via.name}往${crossing.towards}` })
  const enabled = options.some(({ id }) => layers[id])

  useEffect(() => {
    if (!open) return
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const dismiss = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    window.addEventListener('keydown', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
      window.removeEventListener('keydown', dismiss, true)
    }
  }, [open])

  if (!options.length) return null
  return (
    <div className="layer-picker" ref={root}>
      <button
        type="button"
        ref={trigger}
        className={`tool glass tool-layers${open || enabled ? ' is-on' : ''}`}
        aria-label="地图图层"
        aria-expanded={open}
        aria-controls={open ? 'map-layers' : undefined}
        title="地图图层"
        onClick={() => setOpen(!open)}
      >
        <DistrictIcon />
        <span>图层</span>
        {enabled && <i aria-hidden="true" />}
      </button>
      {open && (
        <section id="map-layers" className="layer-menu glass" aria-label="地图图层">
          {options.map(({ id, title, detail }) => (
            <button key={id} type="button" className="layer-option" aria-pressed={layers[id]} aria-label={title} onClick={() => onToggle(id)}>
              <i className={`layer-sample sample-${id}`} aria-hidden="true" />
              <span>{title}<small>{detail}</small></span>
              <i className="layer-switch" aria-hidden="true" />
            </button>
          ))}
          {layers.hk && crossing && (
            <button type="button" className="layer-locate" onClick={() => { setOpen(false); onLocate() }}>
              查看两处口岸 ↗
            </button>
          )}
          <p>图层按线网示意，放大可看细节。请勿用于导航或判定区属。</p>
        </section>
      )}
    </div>
  )
}
