// Reads a card out loud: the line that is read stays bright, a gold marker follows the voice word by word. Works for every card studio/layout.py has looked at.
import { clamp, during, el, lerp, ramp } from './kit.js';
const plain = w => w.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9/{}+-]/g, ''), NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen'];
const SIGN = { t: 'tap', w: 'white', u: 'blue', b: 'black', r: 'red', g: 'green', c: 'colorless', x: 'x', q: 'untap' };
/** How a printed word is said: '2/2' is 'two two', '{2}{G}' is 'two green', '1' is 'one'. */
export const spoken = w => { const s = plain(w).replace(/\+/g, 'plus').replace(/-(?=\d)/g, 'minus'); return (s.match(/\{[^}]*\}|plus|minus|\d+|[a-z-]+/g) || [s]).map(x => x[0] === '{' ? SIGN[x.slice(1, -1)] || NUM[+x.slice(1, -1)] || x.slice(1, -1) : NUM[+x] || x); };

/** Pairs printed words with said words. said: [[word, from, to], ...]. A printed word nobody said gets no time; one said a little differently gets the time between its neighbours. */
export function pair(printed, said) {
  const P = printed.flatMap((w, i) => spoken(w).map(s => [s, i])), S = said.filter(w => !w[3]), n = P.length, m = S.length, same = (a, b) => a === b ? 3 : a[0] === b[0] && Math.abs(a.length - b.length) < 3 ? .6 : -.4;
  const best = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) best[i][j] = Math.max(best[i - 1][j], best[i][j - 1], best[i - 1][j - 1] + same(P[i - 1][0], plain(S[j - 1][0])));
  const time = printed.map(() => null); let i = n, j = m;
  while (i && j) if (best[i][j] === best[i - 1][j]) i--; else if (best[i][j] === best[i][j - 1]) j--; else { const k = P[--i][1], w = S[--j]; time[k] = [w[1], Math.max(time[k]?.[1] ?? 0, w[2])]; }
  return time;
}

/** layout: from layout.py. parts: [{ id, name: true } or { id }] the spoken lines that read this card, in order; words: id -> said words. */
export function reading(layout, parts, words) {
  const lines = [], take = (from, said, name) => {
    const flat = from.flatMap((l, i) => l.words.map(w => ({ w: w[0], l: w[1], r: w[2], i }))), t = pair(flat.map(x => x.w), said);
    from.forEach((l, i) => { const own = flat.map((x, k) => ({ ...x, t: t[k] })).filter(x => x.i === i && x.t); if (own.length) lines.push({ name, top: l.top, bottom: l.bottom, left: own[0].l, right: own.at(-1).r, words: own.map(x => ({ a: x.t[0], b: x.t[1], x0: x.l, x1: x.r })), a: own[0].t[0], b: own.at(-1).t[1] }); });
  };
  for (const p of parts.filter(p => p.name)) take([layout.name], words(p.id), true);
  const rest = parts.filter(p => !p.name).flatMap(p => words(p.id)); if (rest.length) take(layout.text, rest);
  return lines.sort((a, b) => a.a - b.a);
}

/** The card itself, 745 x 1040, to be placed with camera.js. */
export function card(root, picture, lines = [], { gold = '#ffd05c', dim = .55, size = [745, 1040] } = {}) {
  const [w, h] = size, box = el(root, `position:absolute;left:0;top:0;width:${w}px;height:${h}px;transform-origin:0 0;border-radius:38px;box-shadow:0 26px 70px rgba(0,0,0,.7),0 0 0 1.5px rgba(255,255,255,.1)`), clip = el(box, 'position:absolute;inset:0;border-radius:38px;overflow:hidden;background:#0b0b0d;isolation:isolate');
  el(clip, `position:absolute;inset:0;width:${w}px;height:${h}px`, '', 'img').src = picture;
  const mark = el(clip, `position:absolute;left:0;top:0;border-radius:7px;background:${gold};mix-blend-mode:multiply;opacity:0`), hole = el(clip, 'position:absolute;border-radius:9px;box-shadow:0 0 0 1400px #0c0d12;opacity:0'), shade = el(clip, 'position:absolute;inset:0;background:#0c0d12;opacity:0');
  const first = lines.find(l => !l.name)?.a ?? 1e9, last = lines.at(-1)?.b ?? -1e9;
  return { box, lines, from: lines[0]?.a ?? 1e9, to: last,
    /** until: how long the last line stays marked; back: 0 to 1, the whole card steps back; dark: how dark the other lines are */
    draw(t, { until = last + .45, back = 0, dark = dim } = {}) {
      shade.style.opacity = back; if (!lines.length) return;
      let i = 0; while (i < lines.length - 1 && t >= lines[i + 1].a - .14) i++;
      const l = lines[i], p = lines[Math.max(0, i - 1)], k = i && !p.name ? ramp(t, l.a - .14, .26) : 1, g = q => lerp(p[q], l[q], k);
      Object.assign(hole.style, { left: g('left') - 9 + 'px', width: g('right') - g('left') + 18 + 'px', top: g('top') - 1 + 'px', height: g('bottom') - g('top') + 2 + 'px', opacity: dark * during(t, first - .4, until, .5, .3) });
      let to = l.left; for (const w of l.words) if (t >= w.a - .02) to = lerp(w.x0, w.x1, clamp((t - w.a + .05) / Math.max(.12, (w.b - w.a) * .8)));
      const stop = lines[i + 1] ? Math.min(lines[i + 1].a, l.b + .5) : until;
      Object.assign(mark.style, { left: l.left - 6 + 'px', width: Math.max(0, to - l.left + 11) + 'px', top: l.top + 1 + 'px', height: l.bottom - l.top - 2 + 'px', opacity: to > l.left ? .8 * clamp(during(t, l.a - .02, stop, .08, .12)) : 0 });
    } };
}
