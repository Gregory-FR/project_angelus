// Plays a story with the real rules engine and writes down what the table looks like at every moment: node films/film.mjs films/stories/x.mjs times.json out.json
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { table } from '../playtest/tests/helper.mjs';
const story = (await import(pathToFileURL(resolve(process.argv[2])))).default, times = JSON.parse(readFileSync(process.argv[3])); // when each line starts and ends
const t = table(story.players, {}), g = t.g, frames = []; let mark = null;

function snap(note = {}) {
  const cards = [];
  for (const c of g.field().values()) { const o = g.obj(c.id); cards.push({ id: c.id, name: c.name, who: c.controller, tapped: !!o.tapped, token: !!o.token, land: c.types.includes('land'), creature: c.types.includes('creature'), pt: c.types.includes('creature') ? `${c.power}/${c.toughness}` : '', counters: { ...o.counters }, on: o.attachedTo ?? null, attacking: o.attacking ?? null }); }
  const stack = g.s.zones.stack.map(i => { const o = g.obj(i); return { id: i, name: g.name(i), who: o.controller, card: o.kind === 'card' }; });
  return { cards, stack, life: g.s.players.map(p => p.life), graves: g.s.players.map(p => p.graveyard.map(i => ({ id: i, name: g.obj(i).def.name }))), hands: g.s.players.map(p => p.hand.length), lost: g.s.players.map(p => !!p.lost), ...note };
}
const key = f => JSON.stringify([f.cards, f.stack, f.life, f.graves, f.lost]);
// who dealt damage to whom since the last moment: for lunges and numbers
let hits = []; const fire = g.fire.bind(g); g.fire = (events, before) => { for (const e of events) if (e.type === 'damage') hits.push({ from: e.source, name: e.ch?.name, to: e.to, n: e.amount, fight: !!e.combat }); return fire(events, before); };
let line = -1, last = '';
function keep(note) { const f = snap(note); const k = key(f); if (k === last && !note?.did) return; last = k; if (g.s.over) f.won = g.s.over.winner ?? null; if (hits.length) f.hits = hits; hits = []; frames.push({ line, ...f }); }
// Each thing that resolves becomes one moment
const answer = g.answer.bind(g);
const dull = q => (story.order && q.what === 'orderTriggers' ? story.order(t, q) : q.options).slice(0, q.what === 'orderTriggers' ? q.options.length : q.min ?? 1).map(o => o.key); // the answer to a question that doesn't matter
let open = null; // an ability that asked something while resolving
g.answer = a => { const top = g.s.zones.stack.at(-1), o = top !== undefined && g.obj(top), was = o && { name: g.name(top), who: o.controller, card: o.kind === 'card', text: o.ability?.text || '' }, size = g.s.log.length; const r = answer(a); const done = g.s.log.slice(size).find(l => l.resolves !== undefined); if (done && was) open = was; if (open && g.decision && g.decision.kind !== 'priority' && !g.s.over) return r; keep(open ? { did: open } : {}); open = null; return r; };

/** Lets things happen. 'tokens' and 'wipe': one resolution. 'some', n: n resolutions. 'rest': everything, 'all': everything, and through combat */
t.step = (how, n = 999) => {
  if (how === 'tokens' || how === 'wipe') n = 1; let guard = 0; const count = () => frames.filter(f => f.did).length, start = count();
  while (guard++ < 3000 && g.decision && !g.s.over) {
    const q = g.decision, done = count() - start;
    if (q.kind === 'priority') { if (done >= n) break; if (!g.s.zones.stack.length && !(how === 'all' && g.s.combat)) break; g.answer({ do: 'pass' }); }
    else if (q.what === 'orderTriggers') g.answer({ pick: dull(q) });
    else if (q.kind === 'choose') { const yes = q.options.find(o => o.key === 'yes' || /^yes/i.test(o.label)), want = typeof story.target === 'function' ? story.target(t, q) : story.target, aim = want && q.options.find(o => o.key === want); g.answer({ pick: aim ? [aim.key] : yes ? [yes.key] : dull(q) }); }
    else if (q.kind === 'block') g.answer({ blocks: {} });
    else if (q.kind === 'attack') g.answer({ attacks: {} });
    else if (q.kind === 'name') g.answer({ name: story.name || 'Black Lotus' });
    else throw new Error(`Don't know how to answer: ${q.kind} ${q.title}`);
  }
  return t;
};
t.endTurn = () => { const now = g.s.turn; let guard = 0; while (g.s.turn === now && guard++ < 300) { const q = g.decision; if (q.kind === 'priority') g.answer({ do: 'pass' }); else if (q.kind === 'attack') g.answer({ attacks: {} }); else if (q.kind === 'block') g.answer({ blocks: {} }); else g.answer({ pick: dull(q) }); } return t; };

/** Goes on until a player draws from an empty library, or somebody loses */
t.untilLoss = () => { let guard = 0; while (!g.s.over && !g.s.players.some(p => p.lost) && guard++ < 300 && g.decision) { const q = g.decision; g.answer(q.kind === 'priority' ? { do: 'pass' } : q.kind === 'attack' ? { attacks: {} } : q.kind === 'block' ? { blocks: {} } : { pick: dull(q) }); } return t; };

/** One small step on, without a wish for anything */
t.quiet = () => { const q = g.decision; g.answer(q.kind === 'priority' ? { do: 'pass' } : q.kind === 'attack' ? { attacks: {} } : q.kind === 'block' ? { blocks: {} } : { pick: dull(q) }); return t; };

if (story.before) { story.before(t); frames.length = 0; last = ''; hits = []; } // what happened before the film starts
keep({});
story.lines.forEach((l, i) => { line = i; if (l[2]) { try { l[2](t); } catch (e) { throw new Error(`Line ${i + 1} ("${l[1].slice(0, 40)}..."): ${e.message}`); } } });

// When each moment happens: spread over the line it belongs to, and on into the pause after it
const out = [];
for (let i = -1; i < story.lines.length; i++) {
  const mine = frames.filter(f => f.line === i); if (!mine.length) continue;
  if (i < 0) { mine.forEach(f => out.push({ t: 0, ...f })); continue; }
  let next = i + 1; while (next < story.lines.length && !story.lines[next][2]) next++; // quiet lines after it leave room
  const [a, b] = times[i], end = next < story.lines.length ? times[next][0] - .3 : times.at(-1)[1], from = a + Math.min(.45 * (b - a), 1.6), gap = Math.min(mine.length > 12 ? .9 : 1.1, Math.max(.12, (end - from - .4) / mine.length)); mine.forEach((f, k) => out.push({ t: +(from + k * gap).toFixed(2), ...f }));
}
writeFileSync(process.argv[4], JSON.stringify({ title: story.title, players: story.players.map(p => p.name), lines: story.lines.map((l, i) => ({ text: l[1], show: l[4] ? [].concat(l[4]) : undefined, from: times[i][0], to: times[i][1] })), frames: out, log: g.s.log.map(l => l.text) }));
console.log(out.length, 'moments;', t.g.s.players.map(p => `${p.name} ${p.life}`).join(', '), g.s.over?.text || '');
