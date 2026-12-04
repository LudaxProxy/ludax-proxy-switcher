/**
 * The countries, states and cities each LudaxProxy pool supports (src/data/geo-*.json, built
 * by scripts/build-geo.mjs from the site's public geo files). Loaded on demand: the data is
 * large and only the profile editor and the popup's location picker need it.
 */
export type Pool = 'residential' | 'premium';
type Pair = [code: string, name: string];
export type GeoCountry = { n: string; s: Pair[]; c: Record<string, Pair[]> };
export type Geo = Record<string, GeoCountry>;

const cache: Partial<Record<Pool, Promise<Geo>>> = {};

export function loadGeo(pool: Pool): Promise<Geo> {
  cache[pool] ??= (pool === 'premium' ? import('../data/geo-premium.json') : import('../data/geo-normal.json')).then(
    (m) => (m.default ?? m) as unknown as Geo,
  );
  return cache[pool]!;
}

export function statesOf(geo: Geo | null, cc: string): Pair[] {
  return geo?.[cc.toUpperCase()]?.s ?? [];
}

export function citiesOf(geo: Geo | null, cc: string, state: string): Pair[] {
  return geo?.[cc.toUpperCase()]?.c[state] ?? [];
}
