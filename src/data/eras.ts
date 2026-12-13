import type { CityEras } from '../types/era'

// Opening dates per city, code-split so the map never waits on them.
const eras = import.meta.glob<CityEras>('/data/cities/*/eras.json', { import: 'default' })

export function hasEras(cityId: string): boolean {
  return `/data/cities/${cityId}/eras.json` in eras
}

export async function loadEras(cityId: string): Promise<CityEras | null> {
  const load = eras[`/data/cities/${cityId}/eras.json`]
  return load ? load() : null
}
