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

/* Each history entry the app adds by a hash change remembers which screen it was added from (in history.state), so
   that a back link can step back in history when the entry before it is that screen, instead of adding another entry.
   The first page of a visit has no such record. */
function sync(): void {
  const r = parse(location.hash);
  if (history.state == null) {
    try { history.replaceState({ from: route.name }, ''); } catch { /* not allowed: the back link then adds an entry */ }
  }
  route.name = r.name;
  route.id = r.id;
}

/** Go to a path such as '/spot/madalena' or '/'. Only the hash changes, so the page's own path is kept. With `replace`
    the current history entry is replaced (a redirect), keeping its record of where it was opened from, so Back does
    not return to the path being left. */
export function go(path: string, opts: { replace?: boolean } = {}): void {
  const next = '#' + (path.startsWith('/') ? path : '/' + path);
  if (location.hash === next) return;
  if (opts.replace) {
    try {
      history.replaceState(history.state ?? { from: null }, '', next);
    } catch {
      location.replace(next);
      return;
    }
    sync();
    return;
  }
  location.hash = next;
}

if (typeof window !== 'undefined') {
  /* The first page of a visit is marked too, so coming back to it later is not mistaken for a new entry. */
  if (history.state == null) {
    try { history.replaceState({ from: null }, ''); } catch { /* ignore */ }
  }
  window.addEventListener('hashchange', sync);
}

/** The screen the current history entry was opened from, or null (the first page of a visit, or unknown). */
export function cameFrom(): RouteName | null {
  const st: unknown = typeof history === 'undefined' ? null : history.state;
  return st && typeof st === 'object' && 'from' in st ? (st as { from: RouteName | null }).from : null;
}

export type TabId = 'home' | 'fish';
/** The tab a route belongs to: a spot is pushed on top of Forecast. Week and About are reached from links, not tabs. */
export function tabOf(r: Route): TabId | null {
  if (r.name === 'home' || r.name === 'spot') return 'home';
  if (r.name === 'fish') return 'fish';
  return null;
}
