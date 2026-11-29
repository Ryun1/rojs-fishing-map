/* Hash routes, so the app works from any static host and subpath (GitHub Pages): #/, #/spot/<id>, #/fish, #/fish/<id>,
   #/week, #/about. Back and forward are the browser's own. */
export type RouteName = 'home' | 'spot' | 'fish' | 'week' | 'about';
export type Route = { name: RouteName; id?: string };

/* The legacy app's tab hashes (#forecast, #seasons, #about) still open the matching screen. */
const LEGACY: Record<string, RouteName> = { forecast: 'home', seasons: 'fish', about: 'about' };

export function parse(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (LEGACY[h]) return { name: LEGACY[h] };
  const [a, b] = h.replace(/^\//, '').split('/').map(decodeURIComponent);
  if (a === 'spot' && b) return { name: 'spot', id: b };
  if (a === 'fish') return b ? { name: 'fish', id: b } : { name: 'fish' };
  if (a === 'week' || a === 'about') return { name: a };
  return { name: 'home' };
}

export const route: Route = $state(parse(typeof location === 'undefined' ? '' : location.hash));

function sync(): void {
  const r = parse(location.hash);
  route.name = r.name;
  route.id = r.id;
}

/** Go to a path such as '/spot/madalena' or '/'. Only the hash changes, so the page's own path is kept. */
export function go(path: string): void {
  const next = '#' + (path.startsWith('/') ? path : '/' + path);
  if (location.hash === next) return;
  location.hash = next;
}

if (typeof window !== 'undefined') window.addEventListener('hashchange', sync);

export type TabId = 'home' | 'fish' | 'week' | 'about';
/** The tab a route belongs to: a spot is pushed on top of Forecast. */
export function tabOf(r: Route): TabId { return r.name === 'spot' ? 'home' : r.name; }
