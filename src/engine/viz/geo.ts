import type { GeoPermissibleObjects, GeoProjection } from 'd3-geo';
import type { Topology, GeometryCollection } from 'topojson-specification';

/**
 * Real geography, on this computer: Natural Earth borders (public domain,
 * packaged by world-atlas) projected by d3-geo. Loaded only when a scene
 * needs a world map (about 60 kB gzip). No map service, no key, no network.
 */
export interface Geo {
  d3: typeof import('d3-geo');
  land: GeoPermissibleObjects;
  borders: GeoPermissibleObjects;
  countries: { id: string; name: string; shape: GeoPermissibleObjects }[];
}
let geo: Geo | null = null;
let loading: Promise<Geo | null> | null = null;

export const geoNow = () => geo;
export function ensureGeo(): Promise<Geo | null> {
  loading ??= (async () => {
    const [d3, topo, atlas] = await Promise.all([import('d3-geo'), import('topojson-client'), import('world-atlas/countries-110m.json')]);
    const w = (atlas.default ?? atlas) as unknown as Topology<{ countries: GeometryCollection<{ name: string }>; land: GeometryCollection }>;
    const fc = topo.feature(w, w.objects.countries);
    geo = {
      d3, land: topo.feature(w, w.objects.land) as GeoPermissibleObjects, borders: topo.mesh(w, w.objects.countries, (a, b) => a !== b) as GeoPermissibleObjects,
      countries: fc.features.map((f) => ({ id: String(f.id), name: f.properties.name, shape: f as GeoPermissibleObjects })),
    };
    return geo;
  })().catch(() => { loading = null; return null; });
  return loading;
}

/** places a comics video names often; others are typed as coordinates. [lat, lon] */
const PLACES: Record<string, [number, number]> = {
  'new york': [40.71, -74.01], manhattan: [40.78, -73.97], washington: [38.9, -77.04], 'los angeles': [34.05, -118.24], 'san francisco': [37.77, -122.42], chicago: [41.88, -87.63], boston: [42.36, -71.06], 'nouvelle-orleans': [29.95, -90.07], 'las vegas': [36.17, -115.14], houston: [29.76, -95.37], miami: [25.76, -80.19], toronto: [43.65, -79.38], montreal: [45.5, -73.57], mexico: [19.43, -99.13], 'rio de janeiro': [-22.91, -43.17], 'buenos aires': [-34.6, -58.38], lima: [-12.05, -77.04],
  paris: [48.86, 2.35], lyon: [45.76, 4.84], marseille: [43.3, 5.37], londres: [51.51, -0.13], berlin: [52.52, 13.4], rome: [41.9, 12.5], madrid: [40.42, -3.7], athenes: [37.98, 23.73], moscou: [55.76, 37.62], stockholm: [59.33, 18.07], oslo: [59.91, 10.75], bruxelles: [50.85, 4.35], geneve: [46.2, 6.14], vienne: [48.21, 16.37], prague: [50.08, 14.44], varsovie: [52.23, 21.01], kiev: [50.45, 30.52], istanbul: [41.01, 28.98],
  'le caire': [30.04, 31.24], dakar: [14.72, -17.47], abidjan: [5.36, -4.01], lagos: [6.52, 3.38], kinshasa: [-4.44, 15.27], nairobi: [-1.29, 36.82], johannesburg: [-26.2, 28.05], 'le cap': [-33.92, 18.42], alger: [36.75, 3.06], tunis: [36.81, 10.18], casablanca: [33.57, -7.59],
  jerusalem: [31.77, 35.21], bagdad: [33.31, 44.37], teheran: [35.69, 51.39], kaboul: [34.56, 69.21], 'new delhi': [28.61, 77.21], bombay: [19.08, 72.88], pekin: [39.9, 116.41], shanghai: [31.23, 121.47], 'hong kong': [22.32, 114.17], tokyo: [35.68, 139.69], hiroshima: [34.39, 132.46], seoul: [37.57, 126.98], singapour: [1.35, 103.82], sydney: [-33.87, 151.21], auckland: [-36.85, 174.76],
  france: [46.6, 2.5], 'etats-unis': [39.5, -98.4], canada: [57, -106], bresil: [-10.8, -53], 'royaume-uni': [53, -1.5], allemagne: [51.1, 10.4], italie: [42.8, 12.6], espagne: [40.2, -3.6], russie: [61.5, 99], chine: [35.5, 103.8], japon: [36.5, 138], inde: [22.4, 79], egypte: [26.6, 29.8], kenya: [0.5, 37.9], congo: [-2.9, 23.6], senegal: [14.4, -14.5], nigeria: [9.6, 8.1], australie: [-25.7, 134.5], antarctique: [-80, 0], groenland: [74.7, -41.3], islande: [65, -18.7], sibir: [62, 100], himalaya: [28, 86.9],
};
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").trim();

/** place named by a label (« Tokyo, 1945 » → Tokyo), or coordinates typed as « 48.85, 2.35 »; null when unknown: nothing is invented */
export function findPlace(label: string): { lat: number; lon: number } | null {
  const c = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(label);
  if (c && Math.abs(+c[1]) <= 90 && Math.abs(+c[2]) <= 180) return { lat: +c[1], lon: +c[2] };
  const n = norm(label);
  const hit = PLACES[n] ?? Object.entries(PLACES).filter(([k]) => new RegExp(`(^|[^a-z])${k}($|[^a-z])`).test(n)).sort((a, b) => b[0].length - a[0].length)[0]?.[1];
  if (hit) return { lat: hit[0], lon: hit[1] };
  const g = geo?.countries.find((x) => norm(x.name) === n);
  if (g) { const [lon, lat] = geo!.d3.geoCentroid(g.shape as Parameters<Geo['d3']['geoCentroid']>[0]); return { lat, lon }; }
  return null;
}

export type { GeoProjection };
