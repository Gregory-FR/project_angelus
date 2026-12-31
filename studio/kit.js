// Small helpers every scene uses. A picture depends only on the time t, so any frame can be drawn on its own.
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const out = x => 1 - (1 - clamp(x)) ** 4;                       // fast, then settles
export const back = x => { x = clamp(x) - 1; return 1 + 2.2 * x ** 3 + 1.2 * x * x; }; // a little too far, then settles
export const lerp = (a, b, x) => a + (b - a) * x;
/** 0 before `from`, 1 after `from + len`, eased in between. */
export const ramp = (t, from, len = .5, ease = smooth) => ease((t - from) / len);
/** Something that comes in at `a` and goes out at `b`. */
export const during = (t, a, b, into = .4, away = .3) => Math.min(ramp(t, a, into, out), 1 - ramp(t, b - away, away));
export const el = (parent, css = '', html = '', tag = 'div') => { const e = document.createElement(tag); e.style.cssText = css; e.innerHTML = html; parent.append(e); return e; };
export function context(ep, times, pictures = 'pictures/') {
  const at = id => { if (!times[id]) throw new Error('no line ' + id); return times[id]; };
  /** When a word of a line starts; n for the 2nd, 3rd time it is said. */
  const word = (id, w, n = 0) => { const l = at(id).words.filter(x => x[0].toLowerCase().replace(/[^a-z0-9'-]/g, '').startsWith(w.toLowerCase())); return (l[n] || l.at(-1) || at(id).words[0])[1]; };
  return { ep, times, total: times.total, start: id => at(id).start, end: id => at(id).end, words: id => at(id).words, word, size: ep.size || [1920, 1080], picture: n => pictures + n, layout: async n => (await fetch(pictures + n + '.words.json')).json() };
}
