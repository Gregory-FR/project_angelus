// The dark grey bar at the bottom: the words being spoken, card names in their own colour, how far the video is, and which part this is.
import { el, clamp, ramp, out } from '../kit.js';
export const COLOURS = { ratadrabik: '#c2b0ff', boromir: '#ffe7a3', zulaport: '#ea78a6', ring: '#f5a32c' };
const NAMES = [['Ratadrabik of Urborg', 'ratadrabik'], ['Ratadrabik', 'ratadrabik'], ['Warden of the Tower', 'boromir'], ['Boromir', 'boromir'], ['Zulaport Cutthroat', 'zulaport'], ['The Ring', 'ring'], ['Ring-bearer', 'ring'], ['Ring', 'ring']];
const PARTS = [['r-name', '1', 'Ratadrabik', 'ratadrabik'], ['b-name', '2', 'Boromir', 'boromir'], ['how', '3', 'How it works', 'ring'], ['win', '4', 'The win', 'zulaport'], ['outro']];
const Y = 1410, H = 200, X = 50, W = 980, SIZE = 58, EARLY = .07, bare = w => w.replace(/[’']s\b/, '').replace(/[.,:;?!]/g, '');
const MANA = '<svg viewBox="0 0 100 104" style="width:.92em;height:.957em;vertical-align:-.17em"><circle cx="50" cy="54" r="49" fill="#0008"/><circle cx="50" cy="50" r="49" fill="#cbc5bf"/><text x="50" y="76" text-anchor="middle" style="font:800 78px Text;font-variant-numeric:lining-nums" fill="#17181b">2</text></svg>';

/** Spoken words become written ones: 'two two' is 2/2, 'ward two' is ward {2}, 'loses one' is loses 1. */
function written(words) {
  const l = [];
  for (let i = 0; i < words.length; i++) {
    const [w, a, b] = words[i], prev = i ? bare(words[i - 1][0]).toLowerCase() : '', next = words[i + 1], end = w.match(/[.,:;?!]*$/)[0], me = bare(w).toLowerCase();
    if (me === 'two' && next && bare(next[0]) === 'two') { l.push({ w: '2/2' + next[0].slice(3), a, b: next[2] }); i++; }
    else if (me === 'two' && prev === 'ward') l.push({ w: '2' + end, html: MANA + end, a, b, glue: true });
    else if (me === 'one' && /^(loses?|gains?)$/.test(prev)) l.push({ w: '1' + end, a, b });
    else l.push({ w, a, b, glue: me === 'life' && prev === 'one' });
  }
  for (let i = 0; i < l.length; i++) for (const [name, c] of NAMES) {
    const n = name.split(' '); if (!n.every((x, k) => l[i + k] && bare(l[i + k].w) === x)) continue;
    n.forEach((_, k) => { l[i + k].c = COLOURS[c]; if (k) l[i + k].glue = true; }); i += n.length - 1; break;
  }
  return l;
}
/** How bad it is to break before word i: free after a full stop, cheap after a comma, dear in the middle of a phrase. */
function gap(l, i) {
  if (l[i].glue) return 1e6; const p = l[i - 1].w, w = l[i].w.toLowerCase();
  if (/Boromir,/.test(p) && l[i].w === 'Warden') return 60;
  if (w === 'you' && /creatures?$/i.test(p)) return 40;
  return /[.?!:]$/.test(p) ? 0 : /,$/.test(p) ? 2 : /^(that's|if|until|except|as|makes|create|gain|in|on|to|is)$/.test(w) ? 6 : /^(and|you|with|or)$/.test(w) ? 9 : 15;
}
/** The best way to cut a line into captions of about 3 to 8 words. */
function groups(l) {
  const best = [[0, []]];
  for (let j = 1; j <= l.length; j++) for (let i = 0; i < j; i++) {
    const n = j - i, long = l.slice(i, j).map(x => x.w).join(' ').length; if (n > 1 && long > 60 || !best[i]) continue;
    let c = best[i][0] + 5 + (n < 3 ? 6 * (3 - n) : 0) + (n > 9 ? 4 * (n - 9) : 0) + (i ? gap(l, i) : 0); for (let k = i + 1; k < j; k++) if (!l[k].glue && gap(l, k) === 0) c += 4;
    if (!best[j] || c < best[j][0]) best[j] = [c, [...best[i][1], l.slice(i, j)]];
  }
  return best[l.length][1];
}

export default ctx => {
  const caps = ctx.ep.lines.flatMap(x => groups(written(ctx.words(x.id).filter(w => !w[3])))).map(words => ({ words, from: words[0].a - EARLY })); caps.forEach((c, i) => c.to = caps[i + 1]?.from ?? 1e9); caps[0].from = -1;
  const parts = PARTS.map(([id, n, name, c]) => ({ from: ctx.start(id) - EARLY, n, name, c: COLOURS[c] || '#e9b949' })); parts.forEach((p, i) => p.to = parts[i + 1]?.from ?? 1e9);
  let fill, edge, shown = -2;
  return {
    from: 0, to: 1e9,
    async mount(root) {
      await Promise.all(['700 40px Text', '800 58px Text', '700 40px Title'].map(f => document.fonts.load(f)));
      const bar = el(root, `position:absolute;left:${X}px;top:${Y}px;width:${W}px;height:${H}px;background:#2b2f33;border-radius:6px;overflow:hidden;box-shadow:0 14px 40px #000a,0 0 0 1px #0008`);
      const line = el(bar, 'position:absolute;left:0;top:0;width:100%;height:7px;background:#454a51'); fill = el(line, 'width:100%;height:100%;background:var(--gold);transform-origin:0 0');
      for (const p of parts.slice(0, 4)) el(line, `position:absolute;top:0;width:4px;height:7px;background:#2b2f33;left:${(p.from / ctx.total * W - 2).toFixed(1)}px`);
      edge = el(bar, 'position:absolute;left:0;top:7px;width:9px;bottom:0');
      for (const p of parts) if (p.name) p.e = el(bar, 'position:absolute;left:36px;top:15px;font:700 38px/42px Text;font-variant-numeric:lining-nums;color:#b4b7bb;white-space:nowrap;visibility:hidden', `<span style="color:${p.c};font-weight:800">${p.n}</span> · ${p.name}`);
      for (const c of caps) {
        const label = parts.some(p => p.name && c.from >= p.from - .01 && c.from < p.to - .01);
        c.e = el(bar, `position:absolute;left:28px;width:862px;top:${label ? 55 : 7}px;bottom:${label ? 5 : 0}px;display:flex;align-items:center;visibility:hidden`);
        const box = el(c.e, `font:800 ${SIZE}px/66px Text;text-wrap:balance;font-variant-numeric:lining-nums;color:#f4f1ea`); let into = box;
        c.words.forEach((w, i) => {
          if (!w.glue || !i) { if (i) box.append(' '); into = c.words[i + 1]?.glue || w.w.includes('-') ? el(box, 'white-space:nowrap', '', 'span') : box; } else into.append(' ');
          const [, core, end] = w.w.match(/^(.*?)([.,:;?!]*)$/);
          w.e = el(into, 'display:inline-block;position:relative;padding:0 8px;margin:0 -5px;line-height:62px;white-space:nowrap', `<i style="position:absolute;inset:3px 0 1px;border-radius:9px;background:#50565e;opacity:0"></i><span style="position:relative">${w.html || `<span style="color:${w.c || 'inherit'}">${core}</span>${end}`}</span>`, 'span'); w.pill = w.e.firstChild; w.ink = w.e.lastChild;
        });
        for (let s = SIZE; box.offsetHeight > 140 && s > 44;) box.style.fontSize = --s + 'px';
        if (box.offsetHeight > 140) console.error('caption too long', c.words.map(w => w.w).join(' '));
      }
    },
    draw(t) {
      fill.style.transform = `scaleX(${clamp(t / ctx.total)})`;
      const part = parts.find(p => t >= p.from && t < p.to); edge.style.background = part?.c || '#e9b949';
      for (const p of parts) if (p.e) { p.e.style.visibility = p === part ? 'inherit' : 'hidden'; if (p === part) p.e.style.opacity = ramp(t, p.from, .3); }
      const n = caps.findIndex(c => t >= c.from && t < c.to), c = caps[n]; if (n !== shown) { if (caps[shown]) caps[shown].e.style.visibility = 'hidden'; if (c) c.e.style.visibility = 'inherit'; shown = n; } if (!c) return;
      const k = n ? ramp(t, c.from, .16, out) : 1; c.e.style.opacity = k; c.e.style.transform = `translateY(${(1 - k) * 12}px)`;
      c.words.forEach((w, i) => {
        const a = w.a - .04, next = c.words[i + 1], b = next && next.a - w.b < .25 ? next.a - .04 : w.b + .06, lit = Math.min(clamp((t - a) / .07), 1 - clamp((t - b) / .09));
        w.pill.style.opacity = lit; w.ink.style.opacity = t < a ? .62 : 1;
      });
    },
    captions: caps
  };
};
