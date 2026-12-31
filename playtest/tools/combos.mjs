// Reads a deck and says what its cards do together. It doesn't look anything up: it puts small groups of cards on a table in the
// real engine, tries what a player could do with them, and watches.
//   node tools/combos.mjs deck.txt|"name of a ready deck" [--three 300] [--out file.json]     --three: how many groups of three (300)
//   node tools/combos.mjs --cards "Basalt Monolith|Rings of Brighthearth" [--show]                 just this group
// A loop: the same cards end up in the same state, nothing was used up, and something grew. It's only reported after it has been done three times over.
import { readFileSync, writeFileSync } from 'node:fs';
import { Game } from '../engine/game.js';
import { makeDefs } from '../engine/oracle.js';
import { DECKS, readDeck } from '../web/decks.js';
import { card } from './cards.mjs';
const W = ['W', 'U', 'B', 'R', 'G', 'C'], fake = (n, t, x, c = '{0}') => ({ n, f: [{ n, c, t, x }], i: '', cmd: 'legal' }), BLANK = ['Artifact', 'Land', 'Creature — Wall', 'Sorcery'].map(t => { const c = fake('Blank ' + t.split(' ')[0].toLowerCase(), t, '', t === 'Land' ? '' : '{90}'); if (/^Cr/.test(t)) c.f[0].p = c.f[0].o = '0'; return c; }); // of every type, as nobody knows what comes next
const START = [fake('Start: gain 1 life', 'Instant', 'You gain 1 life.'), fake('Start: a creature arrives', 'Instant', 'Create a 1/1 white, blue, black, red, and green Human creature token.'), fake('Start: a creature dies', 'Instant', 'Sacrifice a creature.'), fake('Start: 1 damage', 'Instant', 'Start: 1 damage deals 1 damage to target opponent.'), fake('Start: a card is drawn', 'Instant', 'Draw a card.')];
const FOREST = card('Forest');
const BODY = { ...fake('Bystander', 'Creature — Human', '', '{1}') }; BODY.f[0].p = '2'; BODY.f[0].o = '2';
/** Somebody of every kind, so that cards which count something, or want company, have it. */
const FRIEND = { ...fake('Bystander of every kind', 'Enchantment Creature — Elf', 'Changeling', '{W}{U}{B}{R}{G}') }; FRIEND.f[0].p = '1'; FRIEND.f[0].o = '1'; const counts = c => /for each|number of|equal to|as long as you control|greatest|among|where X is/i.test(c.f[0].x || '');
const isType = (c, t) => makeDefs(c)[0].types.includes(t), quiet = n => /^(Start: |Blank .*|Bystander.*|Forest$)/.test(n);
export const unread = c => makeDefs(c).some(d => d.abilities.some(a => a.unknown));

const inHand = c => { const d = makeDefs(c)[0]; return ['instant', 'sorcery'].some(t => d.types.includes(t)) || d.subtypes.includes('Aura'); };
/** Cards that only work when they arrive, or arrive with something. */
const arrives = c => makeDefs(c)[0].abilities.some(a => a.kind === 'triggered' && a.trig?.on?.includes('enters') && a.trig.s?.self || a.kind === 'replacement' && a.r === 'enters' && a.self && (a.counters || a.choose || a.copy));
const digs = c => /graveyard/.test(JSON.stringify(makeDefs(c)[0].abilities.map(a => [a.filter, a.grave, a.effect?.targets]))) || makeDefs(c)[0].abilities.some(a => a.kind === 'enchant' && a.grave);
/** The ways to begin: all of them on the table; the ones that do something on arriving still in the hand; or the creatures in the graveyard when another card gets them back. */
export function starts(cards) {
  const out = [{}], hand = cards.filter(c => !inHand(c) && arrives(c)); if (hand.length) out.push({ hand }); if (cards.some(digs)) { const grave = cards.filter(c => isType(c, 'creature') && !digs(c)); if (grave.length) out.push({ grave }); }
  if (cards.length < 3) for (const c of cards) if (isType(c, 'creature') && !hand.includes(c)) out.push({ hand: [c] }); if (cards.some(counts)) out.splice(1, 0, { friends: true }); return out;
}
/** A table with these cards, plenty of mana to begin with, and somebody to do it to. */
function setTable(cards, { hand: held = [], grave = [], friends = false } = {}) {
  const g = new Game({ players: [{ name: 'You', deck: [], life: 1000 }, { name: 'Ben', deck: [], life: 100000 }], seed: 3, first: 0, mulligans: false, shuffle: false, startStep: 'main1', setup(g) {
    for (const p of [0, 1]) for (let k = 0; k < 60; k++) g.newCard(BLANK[k % 4], p, 'library');
    for (const c of cards) { const d = makeDefs(c)[0], hand = inHand(c) || held.includes(c) || grave.includes(c), id = g.newCard(c, 0, grave.includes(c) ? 'graveyard' : hand ? 'hand' : 'battlefield'), o = g.obj(id); if (!hand) { o.since = -2; if (o.def.loyalty) o.counters.loyalty = +o.def.loyalty || 3; if (d.types.includes('creature') && +d.toughness === 0) o.counters['+1/+1'] = 3; const q = /has (three|four|five|six|seven|ten) or more (\w+) counters on it/.exec(d.text || ''); if (q) o.counters[q[2]] = { three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 }[q[1]]; } }
    if (friends) { for (let k = 0; k < 5; k++) g.obj(g.newCard(FRIEND, 0, 'battlefield')).since = -2; for (const i of g.s.zones.battlefield) if (cards.some(c => c.f[0].n === g.obj(i).def.name && isType(c, 'creature'))) g.obj(i).counters['+1/+1'] = 5; }
    g.obj(g.newCard(FOREST, 0, 'battlefield')).since = -2; for (const c of START) g.newCard(c, 0, 'hand'); for (const p of [0, 1]) { const o = g.obj(g.newCard(BODY, p, 'battlefield')); o.since = -2; }
  } });
  for (const c of W) for (let k = 0; k < 4; k++) g.answer({ manual: { op: 'mana', by: 0, player: 0, mana: c, quiet: true } }); return g;
}
/** What must be the same again, and what may only grow. */
function look(g) {
  const s = g.s, same = [], n = { life: s.players[0].life, 'damage or loss of life for them': -s.players[1].life, 'cards drawn': s.did[0]?.drew || 0, 'cards milled': -s.players[1].library.length, poison: s.players[1].poison, energy: s.players[0].energy, 'extra turns': s.extraTurns.filter(x => x === 0).length, 'creatures dying': s.did.all?.creatureDied || 0, 'spells cast': s.did[0]?.cast || 0, 'permanents entering': (s.did[0]?.entered || 0) - (s.did[0]?.creaturesEntered || 0), 'creatures entering': s.did[0]?.creaturesEntered || 0 }; const add = (k, v = 1) => { n[k] = (n[k] || 0) + v; };
  for (const c of W) n['mana ' + c] = 0; for (const m of s.players[0].mana) add('mana ' + (m.c || m.color || m));
  if (s.zones.battlefield.length > 60) throw new Error('too many permanents');
  n['start cards'] = s.players[0].hand.filter(i => /^Start/.test(g.obj(i).def.name)).length; n['cards in hand'] = s.players[0].hand.length;
  const ring = g.ringBearer(0); if (ring != null) same.push(`Ring-bearer: ${g.name(ring)}`); same.push(`monarch ${s.monarch}`);
  for (const o of Object.values(s.objs)) {
    const name = o.def?.name || o.name; if (o.zone === 'library' || o.zone === 'stack' && o.kind !== 'card' || !name || /^(Start|Blank)/.test(name)) continue;
    if (o.token) { if (o.zone === 'battlefield' && o.controller === 0) { add(`tokens: ${name}`); if (!o.tapped) add(`untapped ${name}`); } continue; }
    const host = o.attachedTo != null ? g.name(o.attachedTo) : ''; same.push(`${name}|${o.zone}|${o.zone === 'battlefield' ? o.controller : o.owner}|${o.tapped}|${host}|${o.usedLoyalty || o.loyaltyUsed || ''}${o.chosen ? JSON.stringify(o.chosen) : ''}`);
    if (o.zone === 'battlefield') for (const [k, v] of Object.entries(o.counters)) if (v) k === '-1/-1' ? add(`${name} -1/-1`, -v) : add(`${k} counters on ${name}`, v);
  }
  for (const c of g.field().values()) if (!c.token && c.controller === 0 && c.types.includes('creature') && !/^(Start|Blank|Bystander)/.test(c.name) && c.power > 0) add(`power on ${c.name}`, c.power);
  return { same: same.sort().join('\n'), n };
}
/** What grew from a to b, or null when something was used up. */
function gain(a, b, loose) { if (a.same !== b.same) return null; const out = {}; if (loose) { const all = x => Object.entries(x.n).reduce((n, [k, v]) => n + (/^mana |^tokens: Treasure/.test(k) ? v : 0), 0), cut = x => ({ same: '', n: { 'mana of any kind': all(x), ...Object.fromEntries(Object.entries(x.n).filter(([k]) => !/^mana |Treasure/.test(k))) } }); return gain(cut(a), cut(b)); } for (const k of new Set([...Object.keys(a.n), ...Object.keys(b.n)])) { const d = (b.n[k] || 0) - (a.n[k] || 0); if (d < 0) return null; if (d > 0) out[k] = d; } return Object.keys(out).length ? out : null; }
const gain0 = (a, b) => { const out = {}; for (const k of new Set([...Object.keys(a.n), ...Object.keys(b.n)])) { const d = (b.n[k] || 0) - (a.n[k] || 0); if (d > 0) out[k] = d; } return out; };
const worth = d => Object.entries(d).filter(([k]) => !k.startsWith('untapped ') && k !== 'cards in hand' && !k.startsWith('power on '));
const bigger = d => Object.entries(d).filter(([k]) => k.startsWith('power on '));

/** Does one thing and answers what is asked, by the plan and then in the plainest way. Returns the questions there were, or null if it can't be done. */
function doIt(g, act, plan, seen) {
  const asked = [], ask = l => { const k = plan[asked.length] || 0; if (asked.length > 14) return 0; if (k >= l) return -1; asked.push(l); return k; }, tops = new Set(), find = q => q.actions.find(a => label(g, a) === act); let q = g.decision, a = act === FIGHT ? { key: 'pass' } : find(q); if (!a) return null; let fought = false, rounds = 0; g.answer({ do: a.key }); let n = 0, total = 0, first = null;
  while (g.decision && !g.s.over) {
    q = g.decision; if (q.kind === 'priority') {
      if (act === FIGHT && q.player === 0 && !g.s.zones.stack.length && fought && /main/.test(g.s.step)) return { asked }; if (act === FIGHT && ++rounds > 60) return null;
      if (!g.s.zones.stack.length && act !== FIGHT) return { asked };
      if (q.player === 0 && n < 12) { // respond? Once for each thing on top of the stack
        const top = g.s.zones.stack.at(-1), names = seen.names, l = q.actions.filter(a => a.key !== 'pass' && a.type !== 'concede' && names.has(g.obj(a.id)?.def?.name) && a.key !== act).filter((a, i, all) => all.findIndex(b => label(g, b) === label(g, a)) === i);
        if (l.length && !tops.has(top + '/' + l.map(a => label(g, a)))) { tops.add(top + '/' + l.map(a => label(g, a))); const k = ask(l.length + 1); if (k < 0) return null; if (k) { seen.said.push(label(g, l[k - 1])); g.answer({ do: l[k - 1].key }); if (g.error) { g.error = null; return null; } n++; continue; } }
      }
      if (++n > 24) { const x = look(g), top = g.name(g.s.zones.stack.at(-1)); if (!first) first = []; const now = { x, top, depth: g.s.zones.stack.length, times: 0 }; for (const y of first) if (y.top === top && y.depth <= now.depth && y.times + 1 > now.times && gain(y.x, x)) { now.times = y.times + 1; now.old = y; } if (now.times > 3) return { asked, self: gain(now.old.x, x) }; first.push(now); if (n > 90) return null; }
      g.answer({ do: 'pass' }); continue;
    }
    if (++total > 400) return null; let l;
    if (q.kind === 'pay') l = [{ auto: true }]; else if (q.kind === 'number') l = [...new Set([Math.min(q.max, Math.max(q.min, 1)), q.min, q.max])].map(n => ({ n }));
    else if (q.kind === 'choose') {
      if (q.what === 'orderTriggers' || q.ordered && q.min === q.max && q.min === q.options.length) { const k = q.options.map(o => o.key); l = [{ pick: k }, ...(k.length > 1 ? [{ pick: [...k].reverse() }] : [])]; }
      else { const names = new Set(), one = q.options.filter(o => { const c = o.id != null ? g.obj(o.id) : null, k = `${o.label}|${c?.tapped}|${c?.controller}`; return !names.has(k) && names.add(k); }); const hits = one.some(o => o.key === 'p1'), told = o => +!!seen.text?.includes(o.label), ours = o => hits ? 0 : +(q.what === 'target' || o.id != null) && +!!seen.names.has(g.obj(o.id)?.def?.name); one.sort((x, y) => quiet(x.label) - quiet(y.label) || told(y) - told(x) || (seen.partner ? ours(y) - ours(x) : 0) || (seen.wants?.has(y.label) || 0) - (seen.wants?.has(x.label) || 0) || (x.key === 'p0') - (y.key === 'p0')); if (one.every(o => /^(\{[WUBRGC]\})\1*$/.test(o.label))) { const w = one.filter(o => seen.wants?.has(o.label.slice(0, 3))); one.splice(0, 99, ...(w.length ? w : one.slice(0, 1))); } l = q.min > 1 ? [{ pick: [...one, ...q.options.filter(o => !one.includes(o))].slice(0, q.min).map(o => o.key) }] : one.map(o => ({ pick: [o.key] })); if (q.min === 0) l.push({ pick: [] }); if (q.max > 1 && q.min <= 1 && q.options.length > 1) l.splice(1, 0, { pick: q.options.slice(0, q.max).map(o => o.key) }); if (q.player) l = l.slice(0, 1); if (q.cancel && !l.length) return null; }
    } else if (q.kind === 'name') l = [{ name: 'Wastes' }]; else { if (q.kind === 'attack') fought = true; l = [q.kind === 'attack' ? { attacks: act === FIGHT ? Object.fromEntries(q.attackers.filter(a => seen.names.has(g.obj(a.id ?? +a.key)?.def?.name)).map(a => [a.key, 'p1'])) : {} } : { blocks: {} }]; }
    if (!l.length) return null; const k = ask(l.length); if (k < 0) return null; g.answer(l[k]); if (g.error) { g.error = null; return null; } if (g.s.zones.battlefield.length > 70) return null;
  }
  return g.s.over ? { asked } : null;
}
const FIGHT = 'fight: attack with everything';
const label = (g, a) => a.key === 'pass' ? 'pass' : a.key.replace(/:(\d+)/, (_, id) => ':' + (g.obj(+id)?.def?.name || g.name(+id)));
const say = act => { if (act === FIGHT) return 'attack'; const [kind, name] = act.split(/:(.*)/); return name?.startsWith('Start: ') || /^Start: /.test(name || '') ? null : `${{ act: 'use', cast: 'cast', play: 'play', mana: 'tap' }[kind] || kind} ${(name || '').replace(/:.*$/, '')}`; };

/** Tries everything that can be done with these cards, a few steps deep. Returns {loops, links}: links are "this set that off". */
export function explore(cards, { depth = 3, most = 260, show = false, start, enough = false } = {}) {
  if (!start) { const all = []; for (const start of starts(cards)) { all.push(explore(cards, { depth, most, show, start, enough })); if (enough && (all.at(-1).loops.length || all.at(-1).wins.length)) break; } const links = new Map(all.flatMap(r => [...r.links])); return { loops: best(all.flatMap(r => r.loops)), big: best(all.flatMap(r => r.big)), wins: best(all.flatMap(r => r.wins)), links, runs: all.reduce((n, r) => n + r.runs, 0) }; }
  let g = setTable(cards, start); const names = new Set(cards.map(c => makeDefs(c)[0].name)), links = new Map(), loops = [], big = [], wins = []; if (g.decision?.kind !== 'priority') return { loops, big, wins, links, runs: 0 };
  const hear = () => g.listeners.push(e => { if (e.trigger) links.set(`${e.text.split(' triggers: ')[0]}|${e.cause}`, e.text); }); hear();
  const back = s => { if (g.decision?.kind !== 'priority' || g.s.zones.stack.length || g.s.over) { g = setTable(cards, start); hear(); } g.restore(s); g.record.length = 0; try { g.answer({ manual: { op: 'note', text: '' } }); } catch { /* it only had to look again at what is possible */ } g.error = null; }, root = { snap: g.snapshot(), path: [], states: [look(g)] }, queue = [root], been = new Set(), wants = new Set(cards.flatMap(c => (c.f[0].c + ' ' + (c.f[0].x || '').replace(/Add [^.]*/g, '')).match(/\{[WUBRG]\}/g) || [])), text = cards.map(c => c.f[0].x).join(' '), uses = cards.some(c => /land/i.test(c.f[0].x || '')); let runs = 0;
  while (queue.length && runs < most && !(enough && (loops.length || wins.length))) {
    const at = queue.shift(); back(at.snap); const acts = [...new Set(g.decision.actions.filter(a => a.key !== 'pass').map(a => label(g, a)))].filter(a => { const start = a.includes('Start: '); return (!start || !at.path.length || cards.length < 3 && !at.path.some(x => x.act.includes('Start: '))) && !/:(Blank|Bystander)/.test(a) && !(at.path.length === 0 && /:Forest/.test(a) && !uses) && !/^play:/.test(a); }).sort((a, b) => a.includes('Start: ') - b.includes('Start: ')); if (/additional combat/.test(text) && (/main1/.test(g.s.step) || at.path.at(-1)?.act !== FIGHT)) acts.unshift(FIGHT);
    for (const act of acts) {
      if (enough && (loops.length || wins.length)) break; const plans = [[]]; let tries = 0;
      while (plans.length && tries++ < 16 && runs++ < most) {
        const plan = plans.shift(); back(at.snap); let r; const seen = { names, wants, text, said: [], partner: true }; try { r = doIt(g, act, plan, seen); } catch (e) { if (show) console.log('trouble', act, e.message); r = null; }
        if (!r) { continue; }
        for (let k = plan.length; k < r.asked.length; k++) for (let v = 1; v < Math.min(r.asked[k], 5); v++) plans.push([...plan, ...Array(k - plan.length).fill(0), v]);
        const step = { act, plan, said: seen.said };
        if (r.self) { loops.push({ self: true, steps: [...at.path, step], gain: r.self }); continue; }
        let now; try { now = look(g); } catch { continue; } const key = now.same + JSON.stringify(now.n); if (g.s.over && !g.s.players[0].lost && g.s.players[1].lost || g.s.over?.winner === 0) { wins.push({ steps: [...at.path, step], text: g.s.log.at(-1)?.text || '' }); continue; } const jump = worth(gain0(at.states.at(-1), now)).filter(([k, v]) => v >= 15 && !k.startsWith('mana ') && !(k === 'spells cast')); if (jump.length && !act.includes('Start: ')) big.push({ steps: [...at.path, step], gain: Object.fromEntries(jump) });
        if (g.s.over || g.decision?.kind !== 'priority' || g.decision.player !== 0 || !/main/.test(g.s.step)) continue;
        let hit = false; for (let k = at.states.length - 1; k >= 0 && !hit; k--) { const strict = gain(at.states[k], now), d = strict || gain(at.states[k], now, true); if (d && (worth(d).length || bigger(d).length)) { const cycle = [...at.path.slice(k), step]; if (cycle.some(x => x.act.includes('Start: '))) continue; const snap = g.snapshot(); let ok = true; for (let t = 0; t < (!strict ? 9 : /discard/i.test(text) ? 8 : 2) && ok; t++) { const a = look(g); for (const x of cycle) { try { if (!doIt(g, x.act, x.plan, { names, wants, text, said: [], partner: true })) ok = false; } catch { ok = false; } if (!ok) break; } ok &&= !!gain(a, look(g), !strict); } if (ok) { loops.push({ before: at.path.slice(0, k), steps: cycle, gain: d }); hit = true; } else back(snap); } }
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
const words = d => (worth(d).length ? worth(d) : bigger(d)).map(([k, v]) => k.startsWith('mana ') ? `{${k.slice(5)}} ×${v}` : `${v} ${k}`).join(', ');
export const tellLoop = l => l.self ? `goes on by itself once ${l.steps.map(s => /Start: (.+?)(?::|$)/.exec(s.act)?.[1] || say(s.act)).join(', then ')}; each round: ${words(l.gain)}` : `${l.before.length ? `first ${l.before.map(told).filter(Boolean).join(', ') || 'start it'}; then ` : ''}${l.steps.map(told).join(', ')}, over and over; each round: ${words(l.gain)}`;

/** What was found with one group, in plain words: wins first, then loops, then big turns. */
export const tellAll = r => [...r.wins.slice(0, 1).map(w => `WIN   ${w.steps.map(told).filter(Boolean).join(', ')}: ${w.text}`), ...r.loops.slice(0, 2).map(l => `LOOP  ${tellLoop(l)}`), ...(r.wins.length || r.loops.length ? [] : r.big.slice(0, 1).map(b => `BIG   ${b.steps.map(told).filter(Boolean).join(', ')}: ${words(b.gain)}`))];

const dull = c => /Land/.test(c.f[0].t) && makeDefs(c)[0].abilities.every(a => a.unknown === undefined && a.kind !== 'activated' && a.kind !== 'triggered' || a.mana || a.isMana || /^\{T\}: Add [^.]*\.?$/.test(a.text || ''));
/** The cards of a deck that can do something: no lands that only make mana, everything once. */
export function deckCards(what) {
  const d = DECKS[what], text = d ? `${d.commander ? '1 ' + d.commander + '\n' : ''}${d.list}` : readFileSync(what, 'utf8'), r = readDeck(text), out = new Map(), lost = [];
  for (const n of new Set([...r.commanders, ...r.main])) try { const c = card(n); if (!dull(c)) out.set(c.f[0].n, c); } catch { lost.push(n); }
  return { cards: [...out.values()], lost };
}
/** What a loop is about, without the names: used to see whether a smaller group does the same. */
const does = r => [...r.wins.map(() => 'win'), ...r.loops.map(l => Object.keys(l.gain || {}).filter(k => !/^(tokens|untapped)/.test(k)).sort().join())];
/** One part of the work: every group with number k modulo n. A find only counts when no smaller group does it as well. */
function part(cards, groups, k, n, opts) {
  const found = [], links = new Set(), runs = [];
  groups.forEach((g, i) => {
    if (i % n !== k) return; const c = g.map(x => cards[x]); let r; try { r = explore(c, opts); } catch (e) { found.push({ g, trouble: e.message }); return; } runs.push(r.runs);
    for (const [l] of r.links) if (!/Start:|Bystander|\|(?:Blank|Forest)/.test(l)) links.add(l);
    if (!r.loops.length && !r.wins.length && (g.length > 1 || !r.big.length)) return;
    if (g.length > 1) { const mine = new Set(does(r)); for (const x of c) { const less = explore(c.filter(y => y !== x), opts); for (const d of does(less)) mine.delete(d); } if (!mine.size) return; }
    found.push({ g, tell: tellAll(r), does: does(r) });
  });
  return { found, links: [...links], runs: runs.reduce((a, b) => a + b, 0) };
}
/** Something you can do again and again: an ability to activate that isn't only mana, or a card that comes back by itself. */
const active = c => makeDefs(c).some(d => d.abilities.some(a => a.kind === 'activated' && !a.loyalty && (!a.mana || !a.cost?.tap)) || /from your graveyard/i.test(d.text || ''));
const NAMESORT = (a, b) => a < b ? -1 : 1;
async function deck(what, { file, most = 160, three = 300, parts = 3 }) {
  const { fork } = await import('node:child_process'), { cards, lost } = deckCards(what), t0 = Date.now(), names = cards.map(c => c.f[0].n), hand = cards.filter(unread).map(c => c.f[0].n), act = cards.map(active), key = g => [...g].sort((a, b) => a - b).join();
  const run = (groups, opts) => Promise.all([...Array(parts)].map((_, k) => new Promise((ok, no) => { const p = fork(process.argv[1], ['--worker']); p.on('message', m => { ok(m); p.kill(); }); p.on('exit', c => c && no(new Error('a part stopped'))); p.send({ names, groups, k, n: parts, opts }); }))).then(r => ({ found: r.flatMap(x => x.found), links: [...new Set(r.flatMap(x => x.links))], runs: r.reduce((n, x) => n + x.runs, 0) }));
  const one = await run(names.map((_, i) => [i]), { depth: 2, most: 60 }), pairs = []; for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) pairs.push([i, j]);
  // a quick look at every pair: does one set off the other, and does it already go on by itself?
  const two = await run(pairs, { depth: 2, most: 20, enough: true }), links = new Map(), edges = new Set();
  for (const l of [...one.links, ...two.links]) {
    const [x, why] = l.split('|'), y = names.filter(n => why.includes(n)).sort((a, b) => b.length - a.length)[0]; if (!names.includes(x) || y === x || !why || why === 'undefined' || !y && / (?:Token|card) /i.test(why)) continue;
    const how = (y ? why.replace(y, '') : why).replace(/\d+/g, 'N').trim(), m = links.get(x) || new Map(); links.set(x, m); if (!m.has(how)) m.set(how, new Set()); if (y) { m.get(how).add(y); edges.add(key([names.indexOf(x), names.indexOf(y)])); }
  }
  // a long look where they touch and something can be done again and again; also two such cards together
  const has = new Set([...one.found, ...two.found].filter(f => f.does?.length).map(f => key(f.g))), alone = i => has.has('' + i), long = pairs.filter(g => !has.has(key(g)) && !g.some(alone) && (g.every(i => act[i]) || g.some(i => act[i]) && edges.has(key(g)))), deep = await run(long, { depth: 3, most, enough: true }), all = [one, two, deep]; for (const f of deep.found) if (f.does?.length) has.add(key(f.g));
  // three cards: one that acts, and two that it touches
  let l3 = []; { const near = new Map(); for (const e of edges) { const [a, b] = e.split(',').map(Number); for (const [x, y] of [[a, b], [b, a]]) near.set(x, (near.get(x) || new Set()).add(y)); } const seen = new Set(); for (const [m, s] of near) { const l = [...s]; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const g = [m, l[i], l[j]]; if (g.some(x => act[x]) && !g.some(alone) && !g.some((x, i) => g.some((y, j) => i < j && has.has(key([x, y]))))) seen.add(key(g)); } } l3 = [...seen].map(x => x.split(',').map(Number)); }
  const score = g => g.filter(i => act[i]).length * 2 + g.filter((x, i) => edges.has(key([x, g[(i + 1) % 3]]))).length, tried3 = l3.map(g => [score(g) + (g[0] * 7 + g[1] * 13 + g[2] * 29) % 10 / 10, g]).sort((a, b) => b[0] - a[0]).slice(0, three).map(x => x[1]); if (tried3.length) all.push(await run(tried3, { depth: 3, most: 60, enough: true }));
  // what turns a loop into a win: the same loop with one more card that it sets off
  const loops = all.flatMap(r => r.found).filter(f => f.does?.length && !f.does.includes('win')), more = loops.filter(f => f.g.length < 3).slice(0, 12).flatMap(f => names.map((_, i) => i).filter(i => !f.g.includes(i) && f.g.some(x => edges.has(key([x, i])))).map(i => [...f.g, i])), pay = more.length ? await run(more.slice(0, 200), { depth: 3, most, enough: true }) : { found: [] };
  const hurts = f => f.does?.some(d => /win|for them|milled|poison/.test(d)), combos = all.flatMap(r => r.found).filter(f => f.tell).map(f => ({ cards: f.g.map(i => names[i]), tell: f.tell, wins: hurts(f) || undefined, winsWith: hurts(f) ? undefined : pay.found.filter(p => hurts(p) && f.g.every((x, i) => p.g[i] === x)).map(p => names[p.g.at(-1)]) }));
  const out = { deck: what, cards: names.length, byHand: hand, lost, combos, trouble: all.flatMap(r => r.found).filter(f => f.trouble).map(f => ({ cards: f.g.map(i => names[i]), what: f.trouble })), engines: [...links].map(([x, m]) => ({ card: x, by: [...m].map(([how, s]) => ({ how, cards: [...s].sort(NAMESORT) })) })).sort((a, b) => new Set(b.by.flatMap(x => x.cards)).size - new Set(a.by.flatMap(x => x.cards)).size), seconds: Math.round((Date.now() - t0) / 1000), tried: { pairs: pairs.length, long: long.length, three: tried3.length, of: l3.length } };
  if (file) writeFileSync(file, JSON.stringify(out, null, 1)); return out;
}
if (process.argv[1]?.endsWith('combos.mjs')) {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; }, has = n => process.argv.includes('--' + n), t0 = Date.now();
  if (has("worker")) process.on('message', m => process.send(part(m.names.map(card), m.groups, m.k, m.n, m.opts)));
  else if (arg('cards')) { const r = explore(arg('cards').split('|').map(n => card(n.trim())), { depth: 4, most: 1500, show: has('show') }); for (const l of tellAll(r)) console.log(l); if (!tellAll(r).length) console.log('nothing special'); for (const [k] of r.links) if (!/Bystander|Start:/.test(k)) console.log('  ' + k.replace('|', ' <- ')); console.log(r.runs, 'tries', Date.now() - t0, 'ms'); }
  else {
    const r = await deck(process.argv[2], { file: arg('out'), ...(arg('most') && { most: +arg('most') }), ...(arg('three') && { three: +arg('three') }) });
    console.log(`${r.deck}: ${r.cards} different cards, ${r.cards - r.byHand.length} understood. ${r.tried.pairs} pairs (${r.tried.long} of them at length) and ${r.tried.three} of ${r.tried.of} groups of three tried in ${r.seconds} s.`); if (r.byHand.length) console.log(`Still by hand: ${r.byHand.join('; ')}`); if (r.lost.length) console.log(`Not found: ${r.lost.join('; ')}`);
    console.log(`\nCOMBOS (${r.combos.length})`); for (const c of r.combos) console.log(`- ${c.cards.join(' + ')}\n    ${c.tell.join('\n    ')}${c.winsWith?.length ? `\n    wins the game with: ${c.winsWith.join('; ')}` : ''}`);
    console.log('\nWHAT SETS OFF WHAT'); for (const e of r.engines.slice(0, 25)) console.log(`- ${e.card}: ${e.by.map(b => b.cards.length ? `${b.how} (${b.cards.slice(0, 4).join('; ')}${b.cards.length > 4 ? ` and ${b.cards.length - 4} more` : ''})` : b.how).join(', ')}`);
    if (r.trouble.length) console.log(`\nTROUBLE (${r.trouble.length}): ${r.trouble.slice(0, 5).map(x => x.cards.join(' + ') + ': ' + x.what).join('; ')}`);
  }
}
