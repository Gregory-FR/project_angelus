// A combo explained over a game (or on its own), for wide and upright films. The film's file says everything:
//   "cards": {"bond": {"name": "...", "colour": "#e77"}, ...}   the parts, in the order they stand on screen
//   lines with "read": "bond" are that card's own words ("read": "bond", "name": true for its name): the camera goes in and the marker follows
//   lines with "step": [{"card": "bond", "says": "Ana loses 1"}, ...] show what each card does; "round": true lets it go round faster and faster
//   a line with "drain": "word" makes the life totals of "players" run down to 0, the last one exactly on that word; "hits": "one" (one opponent after the other) or "each" (all at once)
import { back, clamp, during, el, lerp, out, ramp, smooth } from '../kit.js';
import { creep, mix, place, pose, route, show } from '../camera.js';
import { card, reading } from '../reader.js';
import captions from '../captions.js';
import { panel } from '../lives.js';

export default async ctx => {
  const { ep } = ctx, [W, H] = ctx.size, wide = W > H, ids = Object.keys(ep.cards), n = ids.length, of = f => ep.lines.filter(f), S = ctx.start, E = ctx.end, end = ctx.total;
  const u = Math.min(W / 1920, H / 1080) * (wide ? 1 : 1.55), CAP = wide ? 190 * u : 200, foot = wide ? H - CAP - 34 * u : H * .735, inset = ep.inset || 0;  // inset: room to leave above, for a frame with life totals
  const parts = Object.fromEntries(ids.map(id => [id, of(l => l.read === id).map(l => ({ id: l.id, name: l.name }))]));
  const words = Object.fromEntries(await Promise.all(ids.map(async id => [id, parts[id].length ? reading(await ctx.layout(id), parts[id], ctx.words) : []])));
  const steps = of(l => l.step), last = of(l => l.drain)[0], firstStep = steps[0] ? S(steps[0].id) : 1e9, players = ep.players || [], foes = players.filter(p => !p.me), me = players.find(p => p.me);
  const reads = ids.filter(id => words[id].length).map(id => ({ id, from: words[id][0].a - .55, text: (words[id].find(l => !l.name) || words[id][0]).a, to: words[id].at(-1).b + .3 })).sort((a, b) => a.from - b.from);
  // Where everything stands: the cards beside each other; the one that's read, large, with its text in the window; the others wait at the side.
  const room = [W * .04, inset + 30 * u, W * .92, foot - inset - 60 * u], big = Math.min(room[3] / 1040, room[2] / n / 745 * .86), gap = Math.min(room[2] / n, 745 * big * 1.55), cy = room[1] + room[3] / 2;
  const small = last ? Math.min(big, room[3] * .4 / 1040) : big, side = (i, s, y) => pose(372, 520, W / 2 + (i - (n - 1) / 2) * gap * (s / big), y, s), stepAt = i => side(i, big * .8, cy - 26 * u);
  const view = [room[0] + (wide ? room[2] * .13 : 0), room[1], room[2] * (wide ? .74 : 1), room[3]], loud = i => show([48, words[ids[i]].find(l => !l.name)?.top - (wide ? 90 : 330) || 600, 650, wide ? 350 : 640], view, 2.4 * u);
  // Rounds: which card acts when. First as slow as the voice says it, then faster and faster.
  const acts = []; for (const l of steps) l.step.forEach((s, k) => acts.push({ ...s, at: s.at ? ctx.word(l.id, s.at) : lerp(S(l.id), E(l.id), k / l.step.length), i: ids.indexOf(s.card) }));
  const round = steps.find(l => l.round), once = acts.filter(a => !round || a.at < S(round.id)), stopAt = last ? S(last.id) : end - .5;
  if (round && once.length) { acts.length = 0; acts.push(...once); for (let t = S(round.id) + .2, d = .8, k = 0; t < stopAt; t += d, d = Math.max(.16, d * .88), k++) acts.push({ ...once[k % once.length], at: t, fast: true }); }
  const deadAt = last && ctx.word(last.id, last.drain), d0 = last && S(last.id) + .15, most = Math.max(1, ...foes.map(p => p.life)), turns = ep.hits === 'one' ? foes.flatMap(p => Array(p.life).fill([p])) : Array.from({ length: most }, (_, i) => foes.filter(p => p.life > i)), many = Math.max(1, turns.length), when = k => d0 + (deadAt - d0) * Math.log(1 + 6 * k / many) / Math.log(7);
  let cards, dim, title, tags, wires, comets, table, boxes, over, flash;
  const scene = { from: 0, to: 1e9,
    mount(root) {
      dim = el(root, `position:absolute;inset:0;background:radial-gradient(ellipse 80% 75% at 50% 45%,rgba(12,13,18,.8),rgba(8,9,12,.93))`);
      flash = el(root, `position:absolute;left:${W / 2 - 900 * u}px;top:${cy - 900 * u}px;width:${1800 * u}px;height:${1800 * u}px;background:radial-gradient(circle,rgba(255,226,150,.9),rgba(233,185,73,.4) 30%,rgba(233,185,73,0) 66%)`);
      wires = ids.length > 1 ? ids.map(() => el(root, `position:absolute;height:${8 * u}px;border-radius:9px;background:linear-gradient(90deg,#e9b94900,#e9b949)`)) : [];
      cards = ids.map(id => card(root, ctx.picture(id + '.png'), words[id]));
      cards.forEach((c, i) => { c.glow = el(c.box, `position:absolute;inset:0;border-radius:38px;box-shadow:0 0 0 10px ${ep.cards[ids[i]].colour || '#e9b949'},0 0 90px 24px ${ep.cards[ids[i]].colour || '#e9b949'}99;opacity:0`); });
      tags = ids.map((id, i) => el(root, `position:absolute;white-space:nowrap;font:800 ${46 * u}px/1.25 Text;font-variant-numeric:lining-nums;padding:${4 * u}px ${22 * u}px;border-radius:${14 * u}px;background:${ep.cards[id].colour || '#e9b949'};color:#17130a`));
      comets = Array.from({ length: 10 }, () => el(root, `position:absolute;left:${-14 * u}px;top:${-14 * u}px;width:${28 * u}px;height:${28 * u}px;border-radius:50%;background:#fff3cf;box-shadow:0 0 ${14 * u}px ${6 * u}px #ffca55,0 0 ${40 * u}px ${14 * u}px #e9b94999`));
      title = el(root, `position:absolute;left:0;width:${W}px;top:${inset + (wide ? 26 : 130) * u}px;text-align:center;font:${(wide ? 104 : 120) * u}px/1 Title;color:var(--gold);text-shadow:0 5px 26px #000`, ep.title || '');
      table = el(root, 'position:absolute;inset:0');
      const pw = Math.min(330 * u, room[2] / Math.max(1, players.length) * .92), all = [...foes, ...(me ? [me] : [])]; boxes = all.map((p, i) => { const s = pw / 330, b = panel(table, { box: [0, 0, 320, 262], name: p.name, life: p.life, colour: p.colour, full: most }); b.box.style.transformOrigin = '0 0'; return { b, p, s, x: W / 2 + (i - (all.length - 1) / 2) * pw * 1.09 - pw * .485, y: foot - 262 * s - 26 * u }; });
      over = el(root, `position:absolute;left:0;width:${W}px;top:${inset + room[3] * .3}px;text-align:center;font:${190 * u}px/1 Title;color:var(--gold);text-shadow:0 8px 40px #000`, ep.over || '');
    },
    draw(t) {
      const away = ramp(t, end - .45, .42), into = ramp(t, 0, .4), firstRead = reads[0]?.from ?? firstStep; dim.style.opacity = into * (1 - away);
      title.style.opacity = during(t, .15, Math.min(firstRead, firstStep) + .1, .3, .3) * (1 - away); title.style.transform = `scale(${lerp(1.25, 1, ramp(t, .15, .45, out))})`;
      const act = acts.findLastIndex(a => t >= a.at), now = acts[act], next = acts[act + 1], since = now ? t - now.at : 9, hold = now?.fast ? 9 : 3, drainK = last ? ramp(t, S(last.id) - .35, .6) : 0, beat = now && t < (deadAt || 1e9) ? Math.exp(-since * hold) : 0;
      const at = ids.map((id, i) => {
        const stand = title.innerHTML ? side(i, big * .8, cy + 56 * u) : side(i, big, cy), off = [...stand]; off[2] += (i < n / 2 ? -1 : 1) * W * .7; off[5] = (i < n / 2 ? -1 : 1) * 16;
        const stops = [[0, 0, off], [.1 + i * .14, .55, creep(0, firstRead, stand, 1.03), back]];
        reads.forEach((r, k) => {
          if (r.id === id) { stops.push([r.from, .6, creep(r.from, r.text, show([0, 0, 745, 1040], view, big), 1.03)]); if (words[id].some(l => !l.name)) stops.push([r.text - .5, .65, creep(r.text, r.to, loud(i), 1.035)]); }
          else { const left = i < ids.indexOf(r.id), p = pose(372, 520, left ? W * .075 : W * .925, cy, wide ? big * .36 : big * .2, left ? -5 : 5, wide ? .8 : 0); stops.push([r.from, .5, p]); }
        });
        const back_ = Math.min(firstStep - .3, reads.length ? Math.max(...reads.map(r => r.to)) : 1e9); if (reads.length) stops.push([back_, .6, stepAt(i)]); else if (steps.length) stops.push([firstStep - .3, .5, stepAt(i)]);
        if (last) stops.push([S(last.id) - .35, .6, side(i, small, room[1] + 520 * small + 6 * u)]);
        const p = route(t, stops); if (now?.i === i && !away) p[4] *= 1 + .05 * beat; p[6] *= (1 - away) * (last && ep.over ? lerp(1, .22, ramp(t, deadAt, .2)) : 1); p[4] *= 1 - .08 * away; return p;
      });
      const reader = reads.findLast(r => t >= r.from && t < r.to + .3);
      cards.forEach((c, i) => { place(c.box, at[i]); c.box.style.zIndex = reader && ids[i] === reader.id ? 4 : 2; c.draw(t, { back: reader && ids[i] !== reader.id ? .45 * during(t, reader.from, reader.to + .3) : 0 }); c.glow.style.opacity = now?.i === i ? clamp(.25 + beat) * (1 - away) * (last && t > deadAt ? 0 : 1) : 0; });
      // What each card does, under it; and the light that goes from one to the next.
      const foot_ = i => [at[i][2], at[i][3] + 520 * at[i][4]];
      tags.forEach((g, i) => { const mine = acts.slice(0, act + 1).filter(a => a.i === i).at(-1), k = mine ? ramp(t, mine.fast ? firstStep : mine.at, .25, back) : 0, [x, y] = foot_(i); if (mine && g.textContent !== mine.says) g.textContent = mine.says; g.style.opacity = clamp(k) * (1 - away) * (1 - drainK); g.style.transform = `translate(${x}px,${y + 22 * u}px) translateX(-50%) scale(${lerp(.7, 1, k)})`; g.style.zIndex = 5; });
      wires.forEach(w => { w.style.opacity = 0; });
      comets.forEach((c, k) => {
        const a = acts[act - k], b = acts[act - k + 1]; c.style.visibility = 'hidden'; if (!a || a.i < 0) return; const j = b ? b.i : once[0]?.i ?? a.i, dur = b ? Math.max(.12, Math.min(.75, b.at - a.at)) : .7, x = (t - (b ? b.at - dur : a.at + .5)) / dur;
        if (j === a.i || !(x > 0 && x < 1) || last && t > deadAt || away) return; const [x0, y0, x1, y1] = [at[a.i][2], at[a.i][3], at[j][2], at[j][3]], q = smooth(x); c.style.zIndex = 6; c.style.visibility = 'inherit';
        c.style.transform = `translate(${lerp(x0, x1, q)}px,${lerp(y0, y1, q) - Math.sin(Math.PI * q) * (j > a.i ? 1 : -1) * 190 * u * at[a.i][4] / (big * .8)}px) scale(${1 + .4 * Math.sin(Math.PI * q)})`; c.style.opacity = Math.min(1, x * 6, (1 - x) * 6);
      });
      // The life totals run out.
      table.style.visibility = last && t > S(last.id) - .4 ? 'inherit' : 'hidden'; over.style.opacity = 0; flash.style.opacity = 0; if (!last) return;
      const k = Math.max(0, turns.filter((_, i) => t >= when(i + 1)).length), dead = t >= deadAt;
      boxes.forEach(({ b, p, s, x, y }, i) => {
        const inn = ramp(t, S(last.id) - .3 + i * .08, .45, back), mine = turns.slice(0, k).map((l, j) => l.includes(p) || p.me ? j + 1 : 0).filter(Boolean), hits = mine.length, n_ = p.me ? p.life + (ep.gain === 0 ? 0 : turns.slice(0, k).reduce((a, l) => a + (ep.gain === 'each' ? l.length : 1), 0)) : p.life - hits, since = hits ? t - when(mine.at(-1)) : 9, gone = !p.me && n_ <= 0;
        b.draw({ life: n_, since, change: hits ? p.me ? ep.gain === 'each' ? turns[k - 1].length : 1 : -1 : 0, crack: gone ? ramp(since, .15, .5, out) : 0, soft: .6 });
        if (p.me) { b.whole.n.style.color = 'var(--green)'; b.whole.f.style.borderColor = 'var(--gold)'; b.whole.hit.style.background = 'var(--green)'; b.pop.style.color = 'var(--green)'; b.whole.bar.parentNode.style.visibility = 'hidden'; }
        b.box.style.opacity = clamp(inn * 1.5) * (1 - away); b.box.style.transform = `translate(${x}px,${y + (1 - inn) * 120}px) scale(${s})`;
      });
      if (ep.over) { over.style.opacity = ramp(t, deadAt, .08) * (1 - away); over.style.transform = `scale(${lerp(1.7, 1, ramp(t, deadAt, .3, out))})`; over.style.zIndex = 9; }
      flash.style.opacity = dead ? Math.exp(-(t - deadAt) * 2.4) * (1 - away) : 0; flash.style.transform = `scale(${.6 + .6 * out((t - deadAt) / .7)})`;
    } };
  const names = ids.flatMap(id => { const f = ep.cards[id].name, c = ep.cards[id].colour || '#e9b949'; return [[f, c], ...(f.includes(',') ? [[f.split(',')[0], c]] : [])]; }).concat(players.map(p => [p.name, p.colour || '#e9b949'])).sort((a, b) => b[0].length - a[0].length);
  const bar = captions(ctx, { names, box: wide ? [W * .14, H - CAP - 26 * u, W * .72, CAP * .74] : [50, H * .745, W - 100, 170], size: Math.round((wide ? 60 : 38) * u) }), draw = bar.draw; let hold;
  return [scene, { ...bar, mount: r => { hold = r; return bar.mount(r); }, draw(t) { hold.style.opacity = ramp(t, 0, .3) * (1 - ramp(t, end - .45, .3)); draw(t); } }];
};
