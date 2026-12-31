// Reads a deck and says what its cards do together. It doesn't look anything up: it puts small groups of cards on a table in the
// real engine, tries what a player could do with them, and watches.
//   node tools/combos.mjs deck.txt|"name of a ready deck" [--three] [--part 1/3] [--out file.json]     --three: also groups of three
//   node tools/combos.mjs --cards "Basalt Monolith|Rings of Brighthearth" [--show]                 just this group
// A loop: the same cards end up in the same state, nothing was used up, and something grew. It's only reported after it has been done three times over.
import { readFileSync, writeFileSync } from 'node:fs';
import { Game } from '../engine/game.js';
import { makeDefs } from '../engine/oracle.js';
import { DECKS, readDeck } from '../web/decks.js';
import { card } from './cards.mjs';
const W = ['W', 'U', 'B', 'R', 'G', 'C'], fake = (n, t, x, c = '{0}') => ({ n, f: [{ n, c, t, x }], i: '', cmd: 'legal' }), BLANK = { ...fake('Blank', 'Artifact', '', '{90}') };
const START = [fake('Start: gain 1 life', 'Instant', 'You gain 1 life.'), fake('Start: a creature arrives', 'Instant', 'Create a 1/1 white Human creature token.'), fake('Start: a creature dies', 'Instant', 'Sacrifice a creature.'), fake('Start: 1 damage', 'Instant', 'Start: 1 damage deals 1 damage to target opponent.'), fake('Start: a card is drawn', 'Instant', 'Draw a card.')];
const BODY = { ...fake('Bystander', 'Creature — Human', '', '{1}') }; BODY.f[0].p = '2'; BODY.f[0].o = '2';
const isType = (c, t) => makeDefs(c)[0].types.includes(t), quiet = n => /^(Start: |Blank$|Bystander$)/.test(n);
export const unread = c => makeDefs(c).some(d => d.abilities.some(a => a.unknown));

/** A table with these cards, plenty of mana to begin with, and somebody to do it to. */
function setTable(cards) {
  const g = new Game({ players: [{ name: 'You', deck: [], life: 1000 }, { name: 'Ben', deck: [], life: 100000 }], seed: 3, first: 0, mulligans: false, shuffle: false, startStep: 'main1', setup(g) {
    for (const p of [0, 1]) for (let k = 0; k < 40; k++) g.newCard(BLANK, p, 'library');
    for (const c of cards) { const d = makeDefs(c)[0], hand = ['instant', 'sorcery'].some(t => d.types.includes(t)) || d.subtypes.includes('Aura'), id = g.newCard(c, 0, hand ? 'hand' : 'battlefield'), o = g.obj(id); if (!hand) { o.since = -2; if (o.def.loyalty) o.counters.loyalty = +o.def.loyalty || 3; if (d.types.includes('creature') && +d.toughness === 0) o.counters['+1/+1'] = 3; } }
    for (const c of START) g.newCard(c, 0, 'hand'); for (const p of [0, 1]) { const o = g.obj(g.newCard(BODY, p, 'battlefield')); o.since = -2; }
  } });
  for (const c of W) for (let k = 0; k < 4; k++) g.answer({ manual: { op: 'mana', by: 0, player: 0, mana: c, quiet: true } }); return g;
}
/** What must be the same again, and what may only grow. */
function look(g) {
  const s = g.s, same = [], n = { life: s.players[0].life, 'damage or loss of life for them': -s.players[1].life, cards: s.players[0].library.length * -1, 'cards milled': -s.players[1].library.length, poison: s.players[1].poison, energy: s.players[0].energy }; const add = (k, v = 1) => { n[k] = (n[k] || 0) + v; };
  for (const c of W) n['mana ' + c] = 0; for (const m of s.players[0].mana) add('mana ' + (m.c || m.color || m));
  for (const o of Object.values(s.objs)) {
    const name = o.def?.name || o.name; if (o.zone === 'library' || !name || /^(Start|Blank)/.test(name)) continue;
    if (o.token) { if (o.zone === 'battlefield' && o.controller === 0) { add(`tokens: ${name}`); if (!o.tapped) add(`untapped ${name}`); } continue; }
    const host = o.attachedTo != null ? g.name(o.attachedTo) : ''; same.push(`${name}|${o.zone}|${o.zone === 'battlefield' ? o.controller : o.owner}|${o.tapped}|${host}|${o.usedLoyalty || o.loyaltyUsed || ''}`);
    if (o.zone === 'battlefield') for (const [k, v] of Object.entries(o.counters)) if (v) k === '-1/-1' ? add(`${name} -1/-1`, -v) : add(`${k} counters on ${name}`, v);
  }
  return { same: same.sort().join('\n'), n };
}
/** What grew from a to b, or null when something was used up. */
function gain(a, b) { if (a.same !== b.same) return null; const out = {}; for (const k of new Set([...Object.keys(a.n), ...Object.keys(b.n)])) { const d = (b.n[k] || 0) - (a.n[k] || 0); if (d < 0) return null; if (d > 0) out[k] = d; } return Object.keys(out).length ? out : null; }
const worth = d => Object.entries(d).filter(([k]) => !k.startsWith('untapped '));

/** Does one thing and answers what is asked, by the plan and then in the plainest way. Returns the questions there were, or null if it can't be done. */
function doIt(g, act, plan, seen) {
  const asked = [], find = q => q.actions.find(a => label(g, a) === act); let q = g.decision, a = find(q); if (!a) return null; g.answer({ do: a.key }); let n = 0, first = null;
  while (g.decision && !g.s.over) {
    q = g.decision; if (q.kind === 'priority') {
      if (!g.s.zones.stack.length) return { asked };
      if (++n > 70) { const x = look(g), top = g.name(g.s.zones.stack.at(-1)); if (!first) first = []; const old = first.find(y => y.top === top && y.depth === g.s.zones.stack.length && gain(y.x, x)); if (old) return { asked, self: gain(old.x, x) }; first.push({ x, top, depth: g.s.zones.stack.length }); if (n > 130) return null; }
      g.answer({ do: 'pass' }); continue;
    }
    if (asked.length > 40) return null; let l;
    if (q.kind === 'pay') l = [{ auto: true }]; else if (q.kind === 'number') l = [...new Set([Math.min(q.max, Math.max(q.min, 1)), q.min, q.max])].map(n => ({ n }));
    else if (q.kind === 'choose') {
      if (q.what === 'orderTriggers' || q.ordered && q.min === q.max && q.min === q.options.length) { const k = q.options.map(o => o.key); l = [{ pick: k }, ...(k.length > 1 ? [{ pick: [...k].reverse() }] : [])]; }
      else { const names = new Set(), one = q.options.filter(o => { const c = o.id != null ? g.obj(o.id) : null, k = `${o.label}|${c?.tapped}|${c?.controller}`; return !names.has(k) && names.add(k); }); one.sort((x, y) => quiet(x.label) - quiet(y.label)); l = q.min > 1 ? [{ pick: q.options.slice(0, q.min).map(o => o.key) }] : one.map(o => ({ pick: [o.key] })); if (q.min === 0) l.push({ pick: [] }); if (q.max > 1 && q.min <= 1 && q.options.length > 1) l.splice(1, 0, { pick: q.options.slice(0, q.max).map(o => o.key) }); if (q.player) l = l.slice(0, 1); if (q.cancel && !l.length) return null; }
    } else l = [q.kind === 'attack' ? { attacks: {} } : { blocks: {} }];
    const k = plan[asked.length] || 0; if (k >= l.length) return null; asked.push(l.length); g.answer(l[k]); if (g.error) { g.error = null; return null; }
  }
  return null;
}
const label = (g, a) => a.key === 'pass' ? 'pass' : a.key.replace(/:(\d+)/, (_, id) => ':' + (g.obj(+id)?.def?.name || g.name(+id)));
const say = act => { const [kind, name] = act.split(/:(.*)/); return name?.startsWith('Start: ') || /^Start: /.test(name || '') ? null : `${{ act: 'use', cast: 'cast', play: 'play', mana: 'tap' }[kind] || kind} ${(name || '').replace(/:.*$/, '')}`; };

/** Tries everything that can be done with these cards, a few steps deep. Returns {loops, links}: links are "this set that off". */
export function explore(cards, { depth = 3, most = 260, show = false } = {}) {
  let g = setTable(cards); const names = new Set(cards.map(c => makeDefs(c)[0].name)), links = new Map(), loops = []; if (g.decision?.kind !== 'priority') return { loops, links };
  const hear = () => g.listeners.push(e => { if (e.trigger) links.set(`${e.text.split(' triggers: ')[0]}|${e.cause}`, e.text); }); hear();
  const back = s => { if (g.decision?.kind !== 'priority' || g.s.zones.stack.length || g.s.over) { g = setTable(cards); hear(); } g.restore(s); g.record.length = 0; try { g.answer({ manual: { op: 'nothing' } }); } catch { /* it only had to look again at what is possible */ } g.error = null; }, root = { snap: g.snapshot(), path: [], states: [look(g)] }, queue = [root], been = new Set(); let runs = 0;
  while (queue.length && runs < most) {
    const at = queue.shift(); back(at.snap); const acts = [...new Set(g.decision.actions.filter(a => a.key !== 'pass').map(a => label(g, a)))].filter(a => { const start = a.includes('Start: '); return (!start || !at.path.length) && !/:(Blank|Bystander)/.test(a) && !/^play:/.test(a); });
    for (const act of acts) {
      const plans = [[]]; let tries = 0;
      while (plans.length && tries++ < 10 && runs++ < most) {
        const plan = plans.shift(); back(at.snap); let r; try { r = doIt(g, act, plan); } catch (e) { if (show) console.log('trouble', act, e.message); r = null; }
        if (!r) { continue; }
        for (let k = plan.length; k < r.asked.length; k++) for (let v = 1; v < Math.min(r.asked[k], 5); v++) plans.push([...plan, ...Array(k - plan.length).fill(0), v]);
        const step = { act, plan };
        if (r.self) { loops.push({ self: true, steps: [...at.path, step], gain: r.self }); continue; }
        const now = look(g), key = now.same + JSON.stringify(now.n); if (g.s.over || g.decision?.kind !== 'priority' || g.decision.player !== 0 || g.s.step !== 'main1') continue;
        let hit = false; for (let k = at.states.length - 1; k >= 0 && !hit; k--) { const d = gain(at.states[k], now); if (d && worth(d).length) { const cycle = [...at.path.slice(k), step]; if (cycle.some(x => x.act.includes('Start: '))) continue; const snap = g.snapshot(); let ok = true; for (let t = 0; t < 2 && ok; t++) { const a = look(g); for (const x of cycle) { try { if (!doIt(g, x.act, x.plan)) ok = false; } catch { ok = false; } if (!ok) break; } ok &&= !!gain(a, look(g)); } if (ok) { loops.push({ before: at.path.slice(0, k), steps: cycle, gain: d }); hit = true; } else back(snap); } }
        if (!hit && at.path.length + 1 < depth && !been.has(key)) { been.add(key); queue.push({ snap: g.snapshot(), path: [...at.path, step], states: [...at.states, now] }); }
      }
    }
  }
  const kind = l => l.self ? 'self' : l.steps.map(s => s.act.replace(/:\d.*$/, '')).join('+'), best = new Map(); // one of each kind: the shortest, and of those the one that gives most
  for (const l of loops) { const k = kind(l), o = best.get(k), size = x => (x.before?.length || 0) * 100 + x.steps.length * 10 - Math.min(9, worth(x.gain).length); if (!o || size(l) < size(o)) best.set(k, l); }
  return { loops: [...best.values()].sort((a, b) => a.steps.length - b.steps.length), links, names, runs };
}
const words = d => worth(d).map(([k, v]) => k.startsWith('mana ') ? `{${k.slice(5)}} ×${v}` : `${v} ${k}`).join(', ');
export const tellLoop = l => l.self ? `goes on by itself once ${l.steps.map(s => /Start: (.+?)(?::|$)/.exec(s.act)?.[1] || say(s.act)).join(', then ')}; each round: ${words(l.gain)}` : `${l.before.length ? `first ${l.before.map(s => say(s.act)).filter(Boolean).join(', ')}; then ` : ''}${l.steps.map(s => say(s.act)).join(', ')}, over and over; each round: ${words(l.gain)}`;

function groups(l, n) { const out = []; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (n === 2) out.push([l[i], l[j]]); else for (let k = j + 1; k < l.length; k++) out.push([l[i], l[j], l[k]]); } return out; }
if (process.argv[1]?.endsWith('combos.mjs')) {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; }, has = n => process.argv.includes('--' + n), t0 = Date.now();
  if (arg('cards')) { const r = explore(arg('cards').split('|').map(n => card(n.trim())), { depth: 4, most: 1500, show: has('show') }); for (const l of r.loops.slice(0, 6)) console.log('LOOP ' + tellLoop(l)); if (!r.loops.length) console.log('no loop'); for (const [k] of r.links) if (!/Bystander|Start:/.test(k)) console.log('  ' + k.replace('|', ' <- ')); console.log(r.runs, 'tries', Date.now() - t0, 'ms'); }
}
