import type { CityNetwork, DistrictOverlay, LoreEntry, MapContext } from '../types/network'

// Every city lives in /data/cities/<id>/ and is code-split on demand.
const networks = import.meta.glob<CityNetwork>('/data/cities/*/network.json', { import: 'default' })
const lore = import.meta.glob<LoreEntry[]>('/data/cities/*/lore.json', { import: 'default' })
const districts = import.meta.glob<DistrictOverlay>('/data/cities/*/districts.json', { import: 'default' })
const contexts = import.meta.glob<MapContext>('/data/cities/*/context.json', { import: 'default' })

export const cityIds = Object.keys(networks).map((path) => path.split('/')[3]!)

export async function loadCity(cityId: string): Promise<{ network: CityNetwork; lore: LoreEntry[] }> {
  const loadNetwork = networks[`/data/cities/${cityId}/network.json`]
  if (!loadNetwork) throw new Error(`没有找到城市数据：${cityId}`)
  const loadLore = lore[`/data/cities/${cityId}/lore.json`]
  const loadDistricts = districts[`/data/cities/${cityId}/districts.json`]
  const loadContext = contexts[`/data/cities/${cityId}/context.json`]
  const [network, entries, districtOverlay, context] = await Promise.all([
    loadNetwork(),
    loadLore ? loadLore().catch(() => [] as LoreEntry[]) : Promise.resolve([] as LoreEntry[]),
    loadDistricts?.().catch(() => undefined),
    loadContext?.().catch(() => undefined),
  ])
  return { network: { ...network, districtOverlay, context }, lore: Array.isArray(entries) ? entries : [] }
}

// Data files are rewritten by the research pipeline while the dev server runs.
// Reload with the current URL (which carries the open station) instead of
// hot-swapping half-built state, and skip the intro on the way back.
export const HMR_RELOAD_FLAG = 'metro-lore:data-reload'
if (import.meta.hot) {
  import.meta.hot.accept(() => {
    try {
      sessionStorage.setItem(HMR_RELOAD_FLAG, '1')
    } catch {
      /* storage unavailable: the intro simply plays again */
    }
    location.reload()
  })
}
