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
const START = [fake('Start: gain 1 life', 'Instant', 'You gain 1 life.'), fake('Start: a creature arrives', 'Instant', 'Create a 1/1 white, blue, black, red, and green Human creature token.'), fake('Start: a creature dies', 'Instant', 'Sacrifice a creature.'), fake('Start: 1 damage', 'Instant', 'Start: 1 damage deals 1 damage to target opponent.'), fake('Start: a card is drawn', 'Instant', 'Draw a card.')];
const FOREST = card('Forest');
const BODY = { ...fake('Bystander', 'Creature — Human', '', '{1}') }; BODY.f[0].p = '2'; BODY.f[0].o = '2';
const isType = (c, t) => makeDefs(c)[0].types.includes(t), quiet = n => /^(Start: |Blank$|Bystander$|Forest$)/.test(n);
export const unread = c => makeDefs(c).some(d => d.abilities.some(a => a.unknown));

const inHand = c => { const d = makeDefs(c)[0]; return ['instant', 'sorcery'].some(t => d.types.includes(t)) || d.subtypes.includes('Aura'); };
/** Cards that only work when they arrive, or arrive with something. */
const arrives = c => makeDefs(c)[0].abilities.some(a => a.kind === 'triggered' && a.trig?.on?.includes('enters') && a.trig.s?.self || a.kind === 'replacement' && a.r === 'enters' && a.self && (a.counters || a.choose || a.copy));
const digs = c => /graveyard/.test(JSON.stringify(makeDefs(c)[0].abilities.map(a => [a.filter, a.grave, a.effect?.targets]))) || makeDefs(c)[0].abilities.some(a => a.kind === 'enchant' && a.grave);
/** The ways to begin: all of them on the table; the ones that do something on arriving still in the hand; or the creatures in the graveyard when another card gets them back. */
export function starts(cards) {
  const out = [{}], hand = cards.filter(c => !inHand(c) && arrives(c)); if (hand.length) out.push({ hand }); if (cards.some(digs)) { const grave = cards.filter(c => isType(c, 'creature') && !digs(c)); if (grave.length) out.push({ grave }); }
  if (cards.length < 3) for (const c of cards) if (isType(c, 'creature') && !hand.includes(c)) out.push({ hand: [c] }); return out;
}
/** A table with these cards, plenty of mana to begin with, and somebody to do it to. */
function setTable(cards, { hand: held = [], grave = [] } = {}) {
  const g = new Game({ players: [{ name: 'You', deck: [], life: 1000 }, { name: 'Ben', deck: [], life: 100000 }], seed: 3, first: 0, mulligans: false, shuffle: false, startStep: 'main1', setup(g) {
    for (const p of [0, 1]) for (let k = 0; k < 60; k++) g.newCard(BLANK, p, 'library');
    for (const c of cards) { const d = makeDefs(c)[0], hand = inHand(c) || held.includes(c) || grave.includes(c), id = g.newCard(c, 0, grave.includes(c) ? 'graveyard' : hand ? 'hand' : 'battlefield'), o = g.obj(id); if (!hand) { o.since = -2; if (o.def.loyalty) o.counters.loyalty = +o.def.loyalty || 3; if (d.types.includes('creature') && +d.toughness === 0) o.counters['+1/+1'] = 3; const q = /has (three|four|five|six|seven|ten) or more (\w+) counters on it/.exec(d.text || ''); if (q) o.counters[q[2]] = { three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 }[q[1]]; } }
    g.obj(g.newCard(FOREST, 0, 'battlefield')).since = -2; for (const c of START) g.newCard(c, 0, 'hand'); for (const p of [0, 1]) { const o = g.obj(g.newCard(BODY, p, 'battlefield')); o.since = -2; }
  } });
  for (const c of W) for (let k = 0; k < 4; k++) g.answer({ manual: { op: 'mana', by: 0, player: 0, mana: c, quiet: true } }); return g;
}
/** What must be the same again, and what may only grow. */
function look(g) {
  const s = g.s, same = [], n = { life: s.players[0].life, 'damage or loss of life for them': -s.players[1].life, 'cards drawn': s.did[0]?.drew || 0, 'cards milled': -s.players[1].library.length, poison: s.players[1].poison, energy: s.players[0].energy, 'extra turns': s.extraTurns.filter(x => x === 0).length, 'creatures dying': s.did.all?.creatureDied || 0, 'spells cast': s.did[0]?.cast || 0 }; const add = (k, v = 1) => { n[k] = (n[k] || 0) + v; };
  for (const c of W) n['mana ' + c] = 0; for (const m of s.players[0].mana) add('mana ' + (m.c || m.color || m));
  if (s.zones.battlefield.length > 60) throw new Error('too many permanents');
  for (const o of Object.values(s.objs)) {
    const name = o.def?.name || o.name; if (o.zone === 'library' || o.zone === 'stack' && o.kind !== 'card' || !name || /^(Start|Blank)/.test(name)) continue;
    if (o.token) { if (o.zone === 'battlefield' && o.controller === 0) { add(`tokens: ${name}`); if (!o.tapped) add(`untapped ${name}`); } continue; }
    const host = o.attachedTo != null ? g.name(o.attachedTo) : ''; same.push(`${name}|${o.zone}|${o.zone === 'battlefield' ? o.controller : o.owner}|${o.tapped}|${host}|${o.usedLoyalty || o.loyaltyUsed || ''}`);
    if (o.zone === 'battlefield') for (const [k, v] of Object.entries(o.counters)) if (v) k === '-1/-1' ? add(`${name} -1/-1`, -v) : add(`${k} counters on ${name}`, v);
  }
  return { same: same.sort().join('\n'), n };
}
/** What grew from a to b, or null when something was used up. */
function gain(a, b, loose) { if (a.same !== b.same) return null; const out = {}; if (loose) { const all = x => Object.entries(x.n).reduce((n, [k, v]) => n + (/^mana |^tokens: Treasure/.test(k) ? v : 0), 0), cut = x => ({ same: '', n: { 'mana of any kind': all(x), ...Object.fromEntries(Object.entries(x.n).filter(([k]) => !/^mana |Treasure/.test(k))) } }); return gain(cut(a), cut(b)); } for (const k of new Set([...Object.keys(a.n), ...Object.keys(b.n)])) { const d = (b.n[k] || 0) - (a.n[k] || 0); if (d < 0) return null; if (d > 0) out[k] = d; } return Object.keys(out).length ? out : null; }
const gain0 = (a, b) => { const out = {}; for (const k of new Set([...Object.keys(a.n), ...Object.keys(b.n)])) { const d = (b.n[k] || 0) - (a.n[k] || 0); if (d > 0) out[k] = d; } return out; };
const worth = d => Object.entries(d).filter(([k]) => !k.startsWith('untapped '));

/** Does one thing and answers what is asked, by the plan and then in the plainest way. Returns the questions there were, or null if it can't be done. */
function doIt(g, act, plan, seen) {
  const asked = [], ask = l => { const k = plan[asked.length] || 0; if (asked.length > 14) return 0; if (k >= l) return -1; asked.push(l); return k; }, tops = new Set(), find = q => q.actions.find(a => label(g, a) === act); let q = g.decision, a = find(q); if (!a) return null; g.answer({ do: a.key }); let n = 0, total = 0, first = null;
  while (g.decision && !g.s.over) {
    q = g.decision; if (q.kind === 'priority') {
      if (!g.s.zones.stack.length) return { asked };
      if (q.player === 0 && n < 12) { // respond? Once for each thing on top of the stack
        const top = g.s.zones.stack.at(-1), names = seen.names, l = q.actions.filter(a => a.key !== 'pass' && a.type !== 'concede' && names.has(g.obj(a.id)?.def?.name) && a.key !== act).filter((a, i, all) => all.findIndex(b => label(g, b) === label(g, a)) === i);
        if (l.length && !tops.has(top + '/' + l.map(a => label(g, a)))) { tops.add(top + '/' + l.map(a => label(g, a))); const k = ask(l.length + 1); if (k < 0) return null; if (k) { seen.said.push(label(g, l[k - 1])); g.answer({ do: l[k - 1].key }); if (g.error) { g.error = null; return null; } n++; continue; } }
      }
      if (++n > 24) { const x = look(g), top = g.name(g.s.zones.stack.at(-1)); if (!first) first = []; const old = first.find(y => y.top === top && y.depth <= g.s.zones.stack.length && gain(y.x, x)); if (old) return { asked, self: gain(old.x, x) }; first.push({ x, top, depth: g.s.zones.stack.length }); if (n > 90) return null; }
      g.answer({ do: 'pass' }); continue;
    }
    if (++total > 400) return null; let l;
    if (q.kind === 'pay') l = [{ auto: true }]; else if (q.kind === 'number') l = [...new Set([Math.min(q.max, Math.max(q.min, 1)), q.min, q.max])].map(n => ({ n }));
    else if (q.kind === 'choose') {
      if (q.what === 'orderTriggers' || q.ordered && q.min === q.max && q.min === q.options.length) { const k = q.options.map(o => o.key); l = [{ pick: k }, ...(k.length > 1 ? [{ pick: [...k].reverse() }] : [])]; }
      else { const names = new Set(), one = q.options.filter(o => { const c = o.id != null ? g.obj(o.id) : null, k = `${o.label}|${c?.tapped}|${c?.controller}`; return !names.has(k) && names.add(k); }); one.sort((x, y) => quiet(x.label) - quiet(y.label) || (seen.wants?.has(y.label) || 0) - (seen.wants?.has(x.label) || 0) || (x.key === 'p0') - (y.key === 'p0')); l = q.min > 1 ? [{ pick: q.options.slice(0, q.min).map(o => o.key) }] : one.map(o => ({ pick: [o.key] })); if (q.min === 0) l.push({ pick: [] }); if (q.max > 1 && q.min <= 1 && q.options.length > 1) l.splice(1, 0, { pick: q.options.slice(0, q.max).map(o => o.key) }); if (q.player) l = l.slice(0, 1); if (q.cancel && !l.length) return null; }
    } else if (q.kind === 'name') l = [{ name: 'Wastes' }]; else l = [q.kind === 'attack' ? { attacks: {} } : { blocks: {} }];
    if (!l.length) return null; const k = ask(l.length); if (k < 0) return null; g.answer(l[k]); if (g.error) { g.error = null; return null; } if (g.s.zones.battlefield.length > 70) return null;
  }
  return g.s.over ? { asked } : null;
}
const label = (g, a) => a.key === 'pass' ? 'pass' : a.key.replace(/:(\d+)/, (_, id) => ':' + (g.obj(+id)?.def?.name || g.name(+id)));
const say = act => { const [kind, name] = act.split(/:(.*)/); return name?.startsWith('Start: ') || /^Start: /.test(name || '') ? null : `${{ act: 'use', cast: 'cast', play: 'play', mana: 'tap' }[kind] || kind} ${(name || '').replace(/:.*$/, '')}`; };

/** Tries everything that can be done with these cards, a few steps deep. Returns {loops, links}: links are "this set that off". */
export function explore(cards, { depth = 3, most = 260, show = false, start } = {}) {
  if (!start) { const all = starts(cards).map(start => explore(cards, { depth, most, show, start })), links = new Map(all.flatMap(r => [...r.links])); return { loops: best(all.flatMap(r => r.loops)), big: best(all.flatMap(r => r.big)), wins: best(all.flatMap(r => r.wins)), links, runs: all.reduce((n, r) => n + r.runs, 0) }; }
  let g = setTable(cards, start); const names = new Set(cards.map(c => makeDefs(c)[0].name)), links = new Map(), loops = [], big = [], wins = []; if (g.decision?.kind !== 'priority') return { loops, big, wins, links, runs: 0 };
  const hear = () => g.listeners.push(e => { if (e.trigger) links.set(`${e.text.split(' triggers: ')[0]}|${e.cause}`, e.text); }); hear();
  const back = s => { if (g.decision?.kind !== 'priority' || g.s.zones.stack.length || g.s.over) { g = setTable(cards, start); hear(); } g.restore(s); g.record.length = 0; try { g.answer({ manual: { op: 'note', text: '' } }); } catch { /* it only had to look again at what is possible */ } g.error = null; }, root = { snap: g.snapshot(), path: [], states: [look(g)] }, queue = [root], been = new Set(), wants = new Set(cards.flatMap(c => (c.f[0].c + ' ' + (c.f[0].x || '').replace(/Add [^.]*/g, '')).match(/\{[WUBRG]\}/g) || [])), uses = cards.some(c => /land/i.test(c.f[0].x || '')); let runs = 0;
  while (queue.length && runs < most) {
    const at = queue.shift(); back(at.snap); const acts = [...new Set(g.decision.actions.filter(a => a.key !== 'pass').map(a => label(g, a)))].filter(a => { const start = a.includes('Start: '); return (!start || !at.path.length || cards.length < 3 && !at.path.some(x => x.act.includes('Start: '))) && !/:(Blank|Bystander)/.test(a) && !(at.path.length === 0 && /:Forest/.test(a) && !uses) && !/^play:/.test(a); }).sort((a, b) => a.includes('Start: ') - b.includes('Start: '));
    for (const act of acts) {
      const plans = [[]]; let tries = 0;
      while (plans.length && tries++ < 16 && runs++ < most) {
        const plan = plans.shift(); back(at.snap); let r; const seen = { names, wants, said: [] }; try { r = doIt(g, act, plan, seen); } catch (e) { if (show) console.log('trouble', act, e.message); r = null; }
        if (!r) { continue; }
        for (let k = plan.length; k < r.asked.length; k++) for (let v = 1; v < Math.min(r.asked[k], 5); v++) plans.push([...plan, ...Array(k - plan.length).fill(0), v]);
        const step = { act, plan, said: seen.said };
        if (r.self) { loops.push({ self: true, steps: [...at.path, step], gain: r.self }); continue; }
        let now; try { now = look(g); } catch { continue; } const key = now.same + JSON.stringify(now.n); if (g.s.over && !g.s.players[0].lost && g.s.players[1].lost || g.s.over?.winner === 0) { wins.push({ steps: [...at.path, step], text: g.s.log.at(-1)?.text || '' }); continue; } const jump = worth(gain0(at.states.at(-1), now)).filter(([k, v]) => v >= 15 && !k.startsWith('mana ') && !(k === 'spells cast')); if (jump.length && !act.includes('Start: ')) big.push({ steps: [...at.path, step], gain: Object.fromEntries(jump) });
        if (g.s.over || g.decision?.kind !== 'priority' || g.decision.player !== 0 || g.s.step !== 'main1') continue;
        let hit = false; for (let k = at.states.length - 1; k >= 0 && !hit; k--) { const strict = gain(at.states[k], now), d = strict || gain(at.states[k], now, true); if (d && worth(d).length) { const cycle = [...at.path.slice(k), step]; if (cycle.some(x => x.act.includes('Start: '))) continue; const snap = g.snapshot(); let ok = true; for (let t = 0; t < (strict ? 2 : 9) && ok; t++) { const a = look(g); for (const x of cycle) { try { if (!doIt(g, x.act, x.plan, { names, wants, said: [] })) ok = false; } catch { ok = false; } if (!ok) break; } ok &&= !!gain(a, look(g), !strict); } if (ok) { loops.push({ before: at.path.slice(0, k), steps: cycle, gain: d }); hit = true; } else back(snap); } }
        if (!hit && at.path.length + 1 < depth && !been.has(key)) { been.add(key); queue.push({ snap: g.snapshot(), path: [...at.path, step], states: [...at.states, now] }); }
      }
    }
  }
  return { loops: best(loops), big: best(big), wins: best(wins), links, names, runs };
}
/** One of each kind: the shortest, and of those the one that gives most. */
function best(loops) {
  const kind = l => l.self ? 'self' : l.steps.map(s => s.act.replace(/:\d.*$/, '')).join('+'), top = new Map();
  for (const l of loops) { const k = kind(l), o = top.get(k), size = x => (x.before?.length || 0) * 100 + x.steps.length * 10 - Math.min(9, worth(x.gain || {}).length); if (!o || size(l) < size(o)) top.set(k, l); }
  return [...top.values()].sort((a, b) => a.steps.length - b.steps.length);
}
const told = s => [say(s.act), ...(s.said || []).map(a => `(in response: ${say(a)})`)].filter(Boolean).join(' ');
const words = d => worth(d).map(([k, v]) => k.startsWith('mana ') ? `{${k.slice(5)}} ×${v}` : `${v} ${k}`).join(', ');
export const tellLoop = l => l.self ? `goes on by itself once ${l.steps.map(s => /Start: (.+?)(?::|$)/.exec(s.act)?.[1] || say(s.act)).join(', then ')}; each round: ${words(l.gain)}` : `${l.before.length ? `first ${l.before.map(told).filter(Boolean).join(', ') || 'start it'}; then ` : ''}${l.steps.map(told).join(', ')}, over and over; each round: ${words(l.gain)}`;

/** What was found with one group, in plain words: wins first, then loops, then big turns. */
export const tellAll = r => [...r.wins.slice(0, 1).map(w => `WIN   ${w.steps.map(told).filter(Boolean).join(', ')}: ${w.text}`), ...r.loops.slice(0, 2).map(l => `LOOP  ${tellLoop(l)}`), ...(r.wins.length || r.loops.length ? [] : r.big.slice(0, 1).map(b => `BIG   ${b.steps.map(told).filter(Boolean).join(', ')}: ${words(b.gain)}`))];

function groups(l, n) { const out = []; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (n === 2) out.push([l[i], l[j]]); else for (let k = j + 1; k < l.length; k++) out.push([l[i], l[j], l[k]]); } return out; }
if (process.argv[1]?.endsWith('combos.mjs')) {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; }, has = n => process.argv.includes('--' + n), t0 = Date.now();
  if (arg('cards')) { const r = explore(arg('cards').split('|').map(n => card(n.trim())), { depth: 4, most: 1500, show: has('show') }); for (const l of tellAll(r)) console.log(l); if (!tellAll(r).length) console.log('nothing special'); for (const [k] of r.links) if (!/Bystander|Start:/.test(k)) console.log('  ' + k.replace('|', ' <- ')); console.log(r.runs, 'tries', Date.now() - t0, 'ms'); }
}
