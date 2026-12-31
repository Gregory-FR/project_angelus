// A camera for anything flat: a card, a graphic, a still of a game. A pose says which point (x, y) of the thing is at which point (X, Y) of the screen, how big, how turned and how visible.
import { clamp, lerp, ramp, smooth } from './kit.js';
export const pose = (x, y, X, Y, scale, turn = 0, see = 1) => [x, y, X, Y, scale, turn, see];
export const mix = (p, q, k) => p.map((v, i) => lerp(v, q[i], k));
/** The pose that shows a part of the thing [left, top, width, height] as big as it can be in a window of the screen [left, top, width, height]. */
export const show = ([l, t, w, h], [L, T, W, H], most = 9, turn = 0) => pose(l + w / 2, t + h / 2, L + W / 2, T + H / 2, Math.min(W / w, H / h, most), turn);
/** A route: [[moment it starts, seconds it takes, pose, ease], ...]. A pose may be a function of t, for a slow creep. */
export function route(t, stops) {
  const is = p => typeof p === 'function' ? p(t) : p; let p = is(stops[0][2]);
  for (const [at, long, to, ease = smooth] of stops.slice(1)) if (t > at) p = mix(p, is(to), ramp(t, at, long, ease));
  return p;
}
/** Slowly closer from a to b: so that a picture never stands quite still. */
export const creep = (a, b, p, more = 1.04) => t => { const q = [...p]; q[4] *= lerp(1, more, clamp((t - a) / Math.max(.1, b - a))); return q; };
/** Puts an element (transform-origin 0 0) in a pose. */
export function place(e, [x, y, X, Y, s, turn, see]) {
  const a = turn * Math.PI / 180, c = Math.cos(a) * s, n = Math.sin(a) * s;
  e.style.transformOrigin = '0 0'; e.style.transform = `matrix(${c},${n},${-n},${c},${X - c * x + n * y},${Y - n * x - c * y})`;
  e.style.opacity = see; e.style.visibility = see < .01 ? 'hidden' : 'inherit';
}
