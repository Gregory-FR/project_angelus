// The dark grey bar with the words being spoken: each word lights up as it's said, names have their own colour, a line on top shows how far the film is.
import { el, clamp, ramp, out } from './kit.js';
const EARLY = .07, bare = w => w.replace(/[’']s\b/, '').replace(/[.,:;?!]/g, '');
const mana = n => `<svg viewBox="0 0 100 104" style="width:.92em;height:.957em;vertical-align:-.17em"><circle cx="50" cy="54" r="49" fill="#0008"/><circle cx="50" cy="50" r="49" fill="#cbc5bf"/><text x="50" y="76" text-anchor="middle" style="font:800 78px Text;font-variant-numeric:lining-nums" fill="#17181b">${n}</text></svg>`;

/** Spoken words become written ones: 'two two' is 2/2, 'ward two' is ward {2}, 'loses one' is loses 1. */
function written(words, names, numbers) {
  const l = [];
  for (let i = 0; i < words.length; i++) {
    const [w, a, b] = words[i], prev = i ? bare(words[i - 1][0]).toLowerCase() : '', next = words[i + 1], end = w.match(/[.,:;?!]*$/)[0], me = bare(w).toLowerCase();
    if (me === 'two' && next && bare(next[0]) === 'two') { l.push({ w: '2/2' + next[0].slice(3), a, b: next[2] }); i++; }
    else if (me === 'two' && prev === 'ward') l.push({ w: '2' + end, html: mana(2) + end, a, b, glue: true });
    else if (numbers[me] && /^(loses?|gains?|draws?|deals?|mills?)$/.test(prev)) l.push({ w: numbers[me] + end, a, b });
    else l.push({ w, a, b, glue: me === 'life' && !!numbers[prev] });
  }
  for (let i = 0; i < l.length; i++) for (const [name, c] of names) {
    const n = name.split(' '); if (!n.every((x, k) => l[i + k] && bare(l[i + k].w) === bare(x))) continue;
    n.forEach((_, k) => { l[i + k].c = c; if (k) l[i + k][/,$/.test(l[i + k - 1].w) ? 'glued' : 'glue'] = true; }); i += n.length - 1; break;
  }
  return l;
}
/** How bad it is to break before word i: free after a full stop, cheap after a comma, dear in the middle of a phrase. */
function gap(l, i) {
  if (l[i].glue) return 1e6; const p = l[i - 1].w, w = l[i].w.toLowerCase();
  if (/,$/.test(p) && l[i].glued) return 60;  // a name with a comma in it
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

/** names: [[name, colour]], longest first. parts: [[line id, number, name, colour]], a line id alone ends the last part. box: [left, top, width, height]. */
export default (ctx, { names = [], parts: PARTS = [], box: [X, Y, W, H] = [50, 1410, 980, 200], size: SIZE = 58, numbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 }, from: start = 0, to: stop = 1e9 } = {}) => {
  const caps = ctx.ep.lines.flatMap(x => groups(written(ctx.words(x.id).filter(w => !w[3]), names, numbers))).map(words => ({ words, from: words[0].a - EARLY })); caps.forEach((c, i) => c.to = caps[i + 1]?.from ?? 1e9); caps[0].from = -1;
  const parts = PARTS.map(([id, n, name, c]) => ({ from: ctx.start(id) - EARLY, n, name, c: c || '#e9b949' })); parts.forEach((p, i) => p.to = parts[i + 1]?.from ?? 1e9);
  let fill, edge, shown = -2;
  return {
    from: start, to: stop,
    async mount(root) {
      await Promise.all(['700 40px Text', '800 58px Text', '700 40px Title'].map(f => document.fonts.load(f)));
      const bar = el(root, `position:absolute;left:${X}px;top:${Y}px;width:${W}px;height:${H}px;background:#2b2f33;border-radius:6px;overflow:hidden;box-shadow:0 14px 40px #000a,0 0 0 1px #0008`);
      const line = el(bar, 'position:absolute;left:0;top:0;width:100%;height:7px;background:#454a51'); fill = el(line, 'width:100%;height:100%;background:var(--gold);transform-origin:0 0');
      for (const p of parts) if (p.name) el(line, `position:absolute;top:0;width:4px;height:7px;background:#2b2f33;left:${(p.from / ctx.total * W - 2).toFixed(1)}px`);
      edge = el(bar, 'position:absolute;left:0;top:7px;width:9px;bottom:0');
      for (const p of parts) if (p.name) p.e = el(bar, 'position:absolute;left:36px;top:15px;font:700 38px/42px Text;font-variant-numeric:lining-nums;color:#b4b7bb;white-space:nowrap;visibility:hidden', `<span style="color:${p.c};font-weight:800">${p.n}</span> · ${p.name}`);
      for (const c of caps) {
        const label = parts.some(p => p.name && c.from >= p.from - .01 && c.from < p.to - .01);
        c.e = el(bar, `position:absolute;left:28px;width:${W - 118}px;top:${label ? 55 : 7}px;bottom:${label ? 5 : 0}px;display:flex;align-items:center;visibility:hidden`);
        const box = el(c.e, `font:800 ${SIZE}px/${SIZE + 8}px Text;text-wrap:balance;font-variant-numeric:lining-nums;color:#f4f1ea`); let into = box;
        c.words.forEach((w, i) => {
          if (!w.glue || !i) { if (i) box.append(' '); into = c.words[i + 1]?.glue || w.w.includes('-') ? el(box, 'white-space:nowrap', '', 'span') : box; } else into.append(' ');
          const [, core, end] = w.w.match(/^(.*?)([.,:;?!]*)$/);
          w.e = el(into, 'display:inline-block;position:relative;padding:0 8px;margin:0 -5px;line-height:${SIZE + 4}px;white-space:nowrap', `<i style="position:absolute;inset:3px 0 1px;border-radius:9px;background:#50565e;opacity:0"></i><span style="position:relative">${w.html || `<span style="color:${w.c || 'inherit'}">${core}</span>${end}`}</span>`, 'span'); w.pill = w.e.firstChild; w.ink = w.e.lastChild;
        });
        for (let s = SIZE; box.offsetHeight > H - 60 && s > SIZE * .7;) box.style.fontSize = --s + 'px';
        if (box.offsetHeight > H - 60) console.error('caption too long', c.words.map(w => w.w).join(' '));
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
