/* Accessibility helpers: a polite live region and roving arrow-key focus. */
import type { Action } from 'svelte/action';

export const ANNOUNCE_ID = 'announce';

/** Say `text` to screen readers through the polite live region (App renders it; created here if missing). */
export function announce(text: string): void {
  let el = document.getElementById(ANNOUNCE_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = ANNOUNCE_ID; el.className = 'sr-only'; el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  /* Clear first so the same message twice is still read out. */
  el.textContent = '';
  const target = el;
  setTimeout(() => { target.textContent = text; }, 50);
}

export type RovingOpts = { items: string; cols: number };

/** Arrow keys move focus within a group of buttons that is a single tab stop (legacy rove()).
    `items` selects the buttons inside the node; `cols` is items per row (0: one row, so Up and Down do nothing). */
export const roving: Action<HTMLElement, RovingOpts> = (node, opts) => {
  let o = opts;
  const onKey = (e: KeyboardEvent): void => {
    const t = e.target instanceof Element ? e.target.closest<HTMLElement>(o.items) : null;
    const d = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -o.cols, ArrowDown: o.cols } as Record<string, number>)[e.key];
    if (!t || !node.contains(t) || (d === undefined && e.key !== 'Home' && e.key !== 'End') || d === 0) return;
    const items = Array.from(node.querySelectorAll<HTMLElement>(o.items)), i = items.indexOf(t);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : i + d;
    if (j < 0 || j >= items.length) return;
    e.preventDefault();
    items.forEach(x => { x.tabIndex = -1; });
    items[j].tabIndex = 0;
    items[j].focus();
  };
  node.addEventListener('keydown', onKey);
  return {
    update(n: RovingOpts) { o = n; },
    destroy() { node.removeEventListener('keydown', onKey); },
  };
};
