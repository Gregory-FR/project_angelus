// Looks at two pictures of a table, before and after, and works out which abilities triggered in between.
// It looks for the shortest story ("Ben casts Blood Artist", "Ana's Solemn dies") that turns the first picture into the
// second when the rules engine plays it out. The triggers are the ones that went off in that story.
//
// A picture ("frame"): { cards: [{name, who, tapped?, token?, pt?, types?, colors?, counters?, attacking?}], life: [..],
//   on?: which card in the list it's attached to, grave?: [[names]], hand?: [n], step?, active? }     Everything with a ? may be missing: a camera doesn't always see it.
import { Game } from '../engine/game.js';
import { autoAnswer } from '../engine/auto.js';
import { tokenDef, makeDefs } from '../engine/oracle.js';
const STEPS = ['untap', 'upkeep', 'draw', 'main1', 'beginCombat', 'attackers', 'blockers', 'damage', 'endCombat', 'main2', 'end', 'cleanup'];
const key = c => `${c.name}|${c.who}`, count = l => { const m = new Map(); for (const k of l) m.set(k, (m.get(k) || 0) + 1); return m; };
/** What the second bag has more of than the first. */
const more = (a, b) => { const x = count(a), out = []; for (const [k, n] of count(b)) for (let i = x.get(k) || 0; i < n; i++) out.push(k); return out; };
const seed = n => () => (n = (n * 1103515245 + 12345) % 2147483648) / 2147483648;

/** What a table looks like now, as a frame. see: which of the optional things are visible. */
export function look(g, see = { grave: true, hand: true, step: true, counters: true, pt: true }) {
  const s = g.s, row = [...g.field().values()], f = { cards: row.map(c => { const o = g.obj(c.id), t = !!c.token; return { name: c.name, who: c.controller, tapped: !!o.tapped, token: t, on: o.attachedTo != null ? (typeof o.attachedTo === 'string' ? o.attachedTo : row.findIndex(x => x.id === o.attachedTo)) : null, attacking: o.attacking != null ? (typeof o.attacking === 'string' ? +o.attacking.slice(1) : g.ch(o.attacking)?.controller) : null, ...(t ? { types: c.types, subtypes: c.subtypes, colors: c.colors, pt: [c.printedPower ?? o.def.power, o.def.toughness], text: o.def.text } : {}), ...(see.counters ? { counters: Object.fromEntries(Object.entries(o.counters).filter(x => x[1])) } : {}) }; }), life: s.players.map(p => p.life) };
  if (see.grave) f.grave = s.players.map(p => p.graveyard.map(i => g.obj(i).def.name)); if (see.hand) f.hand = s.players.map(p => p.hand.length); if (see.step) { f.step = s.step; f.active = s.active; } return f;
}
function build(f, find) {
  const n = f.life.length, blank = { n: 'Wastes', t: 'Basic Land', o: '', i: '' }; let filler; try { filler = find('Wastes'); } catch { filler = blank; }
  return new Game({
    players: f.life.map((life, i) => ({ name: 'P' + i, deck: [], life })), seed: 1, first: f.active ?? 0, mulligans: false, shuffle: false, startStep: 'main1',
    setup(g) {
      for (let i = 0; i < n; i++) { for (let k = 0; k < 15; k++) g.newCard(filler, i, 'library'); for (let k = 0; k < Math.max(3, f.hand?.[i] ?? 3); k++) g.newCard(filler, i, 'hand'); for (const c of f.grave?.[i] || []) { const d = find(c); if (d) g.newCard(d, i, 'graveyard'); } }
      const ids = [], young = new Set(f.young); for (const c of f.cards) { // young: here since its player's last upkeep, for Echo
        const d = c.token ? null : find(c.name), id = g.newCard(d || filler, c.who, 'battlefield'), o = g.obj(id); ids.push(id); o.since = -2; if (!young.delete(`${c.name}|${c.who}`)) (o.marks ||= {}).echo = true; o.tapped = !!c.tapped; if (c.attacking != null) o.attacking = 'p' + c.attacking;
        if (!d) { o.def = tokenDef({ name: c.name, types: c.types || ['creature'], subtypes: c.subtypes || [], colors: c.colors, power: c.pt?.[0] ?? 1, toughness: c.pt?.[1] ?? 1, text: c.text }); o.defs = [o.def]; o.token = !!c.token; }
        o.counters = { ...(o.def.loyalty ? { loyalty: o.def.loyalty } : {}), ...(c.counters || {}) };
      }
      f.cards.forEach((c, i) => { if (c.on != null && c.on !== -1) g.obj(ids[i]).attachedTo = typeof c.on === 'string' ? c.on : ids[c.on] ?? null; });
    },
  });
}
/** Plays the story from the first picture. Returns the game, its triggers and what the table looks like then. */
function play(f, story, find, want) {
  const g = build(f, find), rnd = seed(7), start = g.s.log.length; let n = 0;
  const gone = more(want.cards.map(key), f.cards.map(key)).map(k => k.split('|')), aimed = f.life.map(() => 0), still = i => g.player(i).life - want.life[i] - aimed[i]; // how much life each player still has to lose
  const drain = () => {
    while (g.decision && !g.s.over && n++ < 300 && (g.s.zones.stack.length || g.decision.kind !== 'priority')) {
      const q = g.decision; let a = null;
      if (q.kind === 'priority') a = { do: 'pass' };
      else if (q.kind === 'attack') a = { attacks: {} }; else if (q.kind === 'block') a = { blocks: {} };
      else if (q.kind === 'choose' && q.what === 'may') a = { pick: [q.options[0].key] };
      else if (q.kind === 'choose' && ['target', 'sacrifice'].includes(q.what)) { const fit = q.options.filter(o => o.player !== undefined ? still(o.player) > 0 : gone.some(([m, w]) => m === g.name(o.id) && (g.obj(o.id)?.zone !== 'battlefield' || +w === g.ch(o.id).controller))); fit.sort((a, b) => a.player !== undefined && b.player !== undefined ? still(b.player) - still(a.player) : 0); const l = [...fit, ...q.options.filter(o => !fit.includes(o))].slice(0, Math.max(q.min, Math.min(q.max, fit.length || (q.min ? 0 : 0)))); if (q.what === 'target') for (const o of l) if (o.player !== undefined) aimed[o.player]++; a = { pick: l.map(o => o.key) }; }
      try { g.answer(a || autoAnswer(g, rnd)); } catch { try { g.answer(autoAnswer(g, rnd)); } catch { return; } }
    }
  };
  const run = (fn, answered) => { if (g.s.over || !g.decision) return; try { g.answer({ manual: { op: 'run', run: fn } }); } catch (e) { if (globalThis.process?.env.SPOTBUG) console.error(e.stack.split('\n').slice(0, 3).join(' ')); return; } if (answered) { let k = 0; while (g.decision && k++ < 60 && g.decision.kind !== 'priority') { try { g.answer(autoAnswer(g, rnd)); } catch { break; } } const left = [...g.s.zones.stack]; if (left.length) try { g.answer({ manual: { op: 'run', run: function* () { for (const i of left) g.offStack(i); } } }); } catch { /* it resolves after all */ } } drain(); };
  const on = (name, who, zone = 'battlefield') => zone === 'battlefield' ? [...g.field().values()].filter(c => c.name === name && c.controller === who).map(c => c.id) : g.player(who)[zone].filter(i => g.obj(i).def.name === name);
  for (const x of f.owed || []) { const src = find(x.name), st = src && makeDefs(src)[0].abilities.find(a => a.kind === 'spell')?.effect?.steps?.find(st => st.do === 'delay' && st.at === 'upkeep' && st.your); if (st) g.s.delayed.push({ at: 'upkeep', your: true, made: null, controller: x.who, source: null, name: x.name, ability: { text: `At the beginning of your next upkeep, ${st.text}`, effect: { targets: [], steps: st.steps } }, targets: [], vars: {} }); }
  for (const p of f.attacked || []) { (g.s.did[p] ||= {}).attacked = 1; (g.s.did[p]).cast = 1; }
  drain();
  for (const t of story) {
    if (t.do === 'step') run(function* () { g.s.active = t.active; g.s.step = t.step; g.stepTriggers(t.step); });
    if (t.do === 'cast') run(function* () { const id = g.newCard(find(t.name), t.who, 'hand'); g.dirty(); if (!(yield* g.cast(t.who, id, { free: true }))) yield* g.moveAll([{ id, to: 'battlefield', controller: t.who }]); });
    if (t.do === 'arrive') run(function* () { const ids = []; for (let k = 0; k < t.n; k++) ids.push(t.from === 'graveyard' && on(t.name, t.who, 'graveyard')[k] || g.newCard(find(t.name), t.who, t.from || 'hand')); g.dirty(); yield* g.moveAll(ids.map(id => ({ id, to: 'battlefield', controller: t.who }))); });
    if (t.do === 'back') run(function* () { for (let k = 0; k < t.n; k++) { const d = t.card ? null : find(t.name); if (d) { const id = g.newCard(d, t.who, 'battlefield'), o = g.obj(id); o.since = -2; if (o.def.loyalty) o.counters = { loyalty: o.def.loyalty }; } else { const was = g.s.pend.length; yield* g.makeTokens(t.who, tokenDef({ name: t.card.name, types: t.card.types || ['creature'], subtypes: t.card.subtypes || [], colors: t.card.colors, power: t.card.pt?.[0] ?? 1, toughness: t.card.pt?.[1] ?? 1, text: t.card.text }), 1, {}); g.s.pend.length = was; } } g.dirty(); }); // it was there all along, the camera just missed it
    if (t.do === 'token') run(function* () { const c = t.card; yield* g.makeTokens(t.who, tokenDef({ name: c.name, types: c.types || ['creature'], subtypes: c.subtypes || [], colors: c.colors, power: c.pt?.[0] ?? 1, toughness: c.pt?.[1] ?? 1, text: c.text }), t.n, {}); });
    if (t.do === 'leave') run(function* () { const m = []; for (const x of t.list) { const free = on(x.name, x.who).filter(i => !m.some(y => y.id === i)); if (free.length) m.push({ id: free[0], to: x.to, ...(t.sac ? { cause: 'sacrifice', silent: true } : {}) }); } if (m.length) { if (t.sac) for (const w of new Set(t.list.map(x => x.who))) yield* g.sacrificeThese(w, m.filter(y => g.ch(y.id)?.controller === w).map(y => y.id)); else yield* g.moveAll(m); } });
    if (t.do === 'attack') run(function* () { const at = []; for (const x of t.list) { const id = on(x.name, x.who).find(i => !at.some(y => y[0] === i)); if (id != null) at.push([id, 'p' + x.at]); } if (!at.length) return; g.s.active = t.who; (g.s.combat ||= { blocked: {} }).declared = true; g.s.combat.gone ||= {}; for (const [id, d] of at) { g.obj(id).attacking = d; } g.tapAll(at.map(x => x[0])); g.dirty(); const all = at.map(x => x[0]); g.fire([{ type: 'youAttack', player: t.who, ids: all, defending: +at[0][1].slice(1) }, ...at.map(([id, d]) => ({ type: 'attacks', id, ch: g.ch(id), defending: +d.slice(1), to: d, total: all.length, all }))]); }, t.answered);
    if (t.do === 'hit') run(function* () { const hits = []; for (const x of t.list) { const c = [...g.field().values()].find(c => c.name === x.name && c.controller === x.who && g.obj(c.id).attacking === 'p' + t.to && !hits.some(h => h.source.id === c.id)); if (c) hits.push({ source: c, to: 'p' + t.to, n: Math.max(0, c.power), combat: true }); } if (hits.length) yield* g.damage(hits); });
    if (t.do === 'mana') run(function* () { const ev = []; for (const x of t.list) { const c = [...g.field().values()].find(c => c.name === x.name && c.controller === x.who && !g.obj(c.id).tapped); if (c) { g.obj(c.id).tapped = true; g.dirty(); ev.push({ type: 'tapped', id: c.id }, { type: 'tappedForMana', id: c.id, player: x.who, ch: c, amount: 1 }); } } if (ev.length) g.fire(ev); yield* []; });
    if (t.do === 'out') run(function* () { yield* []; if (!g.player(t.who).lost) g.lose(t.who, 'every card is gone'); });
    if (t.do === 'life') run(function* () { if (t.n > 0) yield* g.gainLife(t.who, t.n); else yield* g.loseLife([{ player: t.who, n: -t.n }]); });
    if (t.do === 'counters') run(function* () { const id = on(t.name, t.who)[0]; if (id != null) yield* g.addCounters([{ to: id, kind: t.kind, n: t.n }], { by: t.who }); });
  }
  const seen = look(g), log = g.s.log.slice(start).filter(l => l.trigger);
  // "target card in a graveyard" when the camera can't see the graveyard: it did trigger, and probably had a target
  if (!f.grave) for (const l of g.s.log.slice(start)) { const m = l.rule === '603.3d' && l.text.match(/^(.+)'s ability has no legal target/), c = m && find(m[1]), a = c && makeDefs(c)[0].abilities.find(a => a.kind === 'triggered' && /graveyard/.test(a.text) && a.effect?.targets.length), who = m && [...g.field().values()].find(x => x.name === m[1])?.controller; if (a) log.push({ player: who ?? null, text: `${m[1]} triggers: ${a.text.replaceAll('~', m[1])}`, cause: 'it seems' }); }
  return { g, seen, triggers: log.map(l => ({ who: l.player, name: l.text.slice(0, l.text.indexOf(' triggers: ')), text: l.text.slice(l.text.indexOf(' triggers: ') + 11), cause: l.cause })) };
}
/** What each trigger did in all, read from the game's log: life for every player, tokens made, counters put on what, cards drawn. */
function effects(g, list, P) {
  let now = null, turn = 0; for (const t of list) t.did = { life: Array(P).fill(0), tokens: {}, counters: {}, draws: Array(P).fill(0) };
  for (const l of g.s.log) {
    let m; if ((m = l.text.match(/^(.+)'s ability resolves\.$/))) { now = list.find(t => t.name === m[1]) || null; if (now) now.did.order ??= turn++; continue; } if (/ resolves\.$| casts |^Turn /.test(l.text)) { now = null; continue; } if (!now) continue;
    if ((m = l.text.match(/^P(\d+) (loses|gains) (\d+) life/))) now.did.life[+m[1]] += (m[2] === 'gains' ? 1 : -1) * +m[3];
    else if ((m = l.text.match(/ deals (\d+) (?:combat )?damage to P(\d+)\b/))) now.did.life[+m[2]] -= +m[1];
    else if ((m = l.text.match(/^P\d+ makes (?:an? |(\d+) )(.+?)s?(?: \(.*)?\.$/))) now.did.tokens[m[2]] = (now.did.tokens[m[2]] || 0) + +(m[1] || 1);
    else if ((m = l.text.match(/^(.+) gets (\d+) (\S+) counters?\.$/))) (now.did.counters[m[3]] ||= {})[m[1]] = (now.did.counters[m[3]][m[1]] || 0) + +m[2];
    else if ((m = l.text.match(/^P(\d+) draws (?:a card|(\d+))/))) now.did.draws[+m[1]] += +(m[2] || 1);
  }
  list.sort((a, b) => (a.did.order ?? 99) - (b.did.order ?? 99)); // the first to resolve comes first
}
/** How far apart two pictures are. */
function apart(a, b, blurry) {
  let d = 0, x = a.cards.map(key), y = b.cards.map(key);
  if (blurry) { // a heap of tokens can't be counted from above: more or fewer of the same kind says little
    const m = count(x.filter(k => / Token\||^(Treasure|Clue|Food|Blood|Map)\|/.test(k))), n = count(y); for (const [k, i] of m) { const j = n.get(k) || 0; if (j && i !== j) { d += Math.min(0.6, Math.abs(i - j) * 0.08); x = x.filter(q => q !== k); y = y.filter(q => q !== k); } }
  } d += more(x, y).length + more(y, x).length + more(x, y).filter(k => !/ Token\|/.test(k)).length * 0.6; // a card that's plainly there needs a reason
  a.life.forEach((l, i) => { const k = Math.abs(l - b.life[i]); d += k ? 0.5 + Math.min(1.5, k * 0.25) : 0; });
  if (a.cards[0]?.counters && b.cards[0]?.counters) { const c = f => f.cards.flatMap(c => Object.entries(c.counters || {}).flatMap(([k, n]) => Array(Math.min(20, Math.max(0, n))).fill(`${key(c)}|${k}`))); d += (more(c(a), c(b)).length + more(c(b), c(a)).length) * 0.2; }
  if (a.grave && b.grave) { const c = f => f.grave.flatMap((l, i) => l.map(n => n + '|' + i)); d += (more(c(a), c(b)).length + more(c(b), c(a)).length) * 0.2; }
  return d;
}
/** Who cast something: the player with the most lands newly tapped. */
function paid(a, b, P) { const n = f => Array.from({ length: P }, (_, i) => f.cards.filter(c => c.who === i && c.tapped && !c.token).length), x = n(a), y = n(b), d = y.map((v, i) => v - x[i]), m = Math.max(...d); return m > 0 ? d.indexOf(m) : 0; }
const COST = 0.35, RANK = ['back', 'step', 'mana', 'cast', 'arrive', 'token', 'attack', 'hit', 'leave', 'counters', 'life', 'out'];
const order = s => [...s].sort((a, b) => RANK.indexOf(a.do) - RANK.indexOf(b.do) || (a.i ?? 0) - (b.i ?? 0));

/** before, after: frames. find: name -> card, or null. Returns { story, triggers: [{name, who, text, times}], left: how much stays unexplained }. */
export function spot(before, after, find, { most = 90, said = [] } = {}) {
  const parts = [], firm = [], P = after.life.length, byKey = l => { const m = new Map(); for (const c of l) m.set(key(c), c); return m; }, A = byKey(after.cards), is = (n, t) => { const c = find(n); return !!c && new RegExp(t, 'i').test(c.f[0].t); };
  if (after.step && before.step && (after.step !== before.step || after.active !== before.active)) { let i = STEPS.indexOf(before.step), a = before.active; for (let k = 0; k < 40 && !(STEPS[i] === after.step && a === after.active); k++) { i++; if (i >= STEPS.length) { i = 0; a = (a + 1) % P; } firm.push({ do: 'step', step: STEPS[i], active: a, i: k }); } }
  const lostGrave = before.grave && after.grave ? before.grave.map((l, i) => count(more(after.grave[i], l))) : null, newGrave = lostGrave ? before.grave.map((l, i) => count(more(l, after.grave[i]))) : null;
  for (const [k, n] of count(more(before.cards.map(key), after.cards.map(key)))) {
    const c = A.get(k); if (c.token || !find(c.name)) { parts.push({ do: 'token', who: c.who, card: c, n }); for (let j = 1; j < Math.min(n, 4); j++) parts.push({ do: 'token', who: c.who, card: c, n: j, alt: k }); if (before.known?.get(k) >= n) { const t = parts.find(p => p.do === 'token' && p.card === c && p.n === n), u = { do: 'back', name: c.name, who: c.who, n, card: c, swap: t }; firm.push(u); } continue; }
    const from = lostGrave?.[c.who].get(c.name) ? 'graveyard' : 'hand'; if (from === 'graveyard' || is(c.name, 'land') || n > 1) firm.push({ do: 'arrive', name: c.name, who: c.who, n, from }); else { const t = { do: 'cast', name: c.name, who: c.who }, u = { do: 'arrive', name: c.name, who: c.who, n, from }; t.swap = u; u.swap = t; const faint = before.blurry && (after.cards.find(x => key(x) === k)?.sure ?? 99) < 25 && !(after.played || []).some(x => x.name === c.name), lands = before.cards.filter(c => c.who === t.who && is(c.name, 'land|artifact')).length, dear = [...(makeDefs(find(c.name))[0].cost || '').matchAll(/\{([^}]+)\}/g)].reduce((a, m) => a + (+m[1] || (/^[0XYZ]$/.test(m[1]) ? 0 : 1)), 0) > lands * 2 + 1; if (dear) delete u.swap; firm.push(dear ? u : faint || before.known?.get(k) >= n ? { do: 'back', name: c.name, who: c.who, n, swap: u } : t); }
  }
  newGrave?.forEach((m, who) => { for (const [name, n] of m) if (is(name, 'instant|sorcery')) for (let k = 0; k < n; k++) firm.push({ do: 'cast', name, who, i: -1 }); });
  for (const x of after.played || []) if (is(x.name, 'instant|sorcery') && !firm.some(t => t.name === x.name)) firm.push({ do: 'cast', name: x.name, who: x.who ?? paid(before, after, P), i: -1 }); // seen in somebody's hand, or fresh on a pile
  for (const x of after.glimpsed || []) if (find(x.name) && !is(x.name, 'land') && ![...before.cards, ...after.cards].some(c => c.name === x.name && c.who === x.who)) { const t = { do: 'cast', name: x.name, who: x.who }, u = { do: 'arrive', name: x.name, who: x.who, n: 1, from: 'exile' }; t.swap = u; u.swap = t; firm.push(t); } // on the table only in between
  for (const name of said) if (is(name, 'instant|sorcery') && !firm.some(t => t.name === name)) for (let who = 0; who < P; who++) parts.push({ do: 'cast', name, who, i: -1 });
  const gone = more(after.cards.map(key), before.cards.map(key)).map(k => { const [name, w] = k.split('|'), who = +w; const up = newGrave ? newGrave.some(m => m.get(name)) : true; return { name, who, to: up || !find(name) ? 'graveyard' : 'exile' }; });
  if (gone.length && gone.length < 4) parts.push({ do: 'leave', list: gone, sac: true, alt: 'sac' });
  if (gone.length) { parts.push({ do: 'leave', list: gone }); if (gone.length > 1) { for (const w of new Set(gone.map(x => x.who))) parts.push({ do: 'leave', list: gone.filter(x => x.who === w) }); const seen = new Set(); for (const x of gone) if (!seen.has(key(x)) && seen.size < 6) { seen.add(key(x)); parts.push({ do: 'leave', list: [x] }); } } }
  for (let i = 0; i < P; i++) if (before.cards.some(c => c.who === i && is(c.name, 'land')) && !after.cards.some(c => c.who === i) && after.life[i] > 0) firm.push({ do: 'out', who: i });
  // lands that got tapped, as far as anything on the table cares
  { const w = count(after.cards.filter(c => c.tapped).map(key)), l = []; for (const c of before.cards.filter(c => c.tapped)) if (w.get(key(c))) w.set(key(c), w.get(key(c)) - 1); for (const [k, n] of w) { const [name, who] = k.split('|'); if (n > 0 && is(name, 'land')) for (let i = 0; i < n; i++) l.push({ name, who: +who }); } if (l.length && [...before.cards, ...after.cards].some(c => /\btap(ped|s)?\b[^.]*for mana/i.test(JSON.stringify(find(c.name) || '')))) firm.push({ do: 'mana', list: l }); }
  // without a turn marker: a row that untaps means that player's turn began; other steps are guesses that have to earn their place
  if (!after.step) for (let i = 0; i < P; i++) {
    const t = f => f.cards.filter(c => c.who === i && c.tapped).length, woke = t(before) > (before.blurry ? 0 : 1) && !t(after); if (woke) for (const [k, st] of ['upkeep', 'draw', 'main1'].entries()) firm.push({ do: 'step', step: st, active: i, i: k });
    for (const [k, st] of ['upkeep', 'draw', 'beginCombat', 'end'].entries()) if (!woke || k > 1) parts.push({ do: 'step', step: st, active: i, i: k + 5, guess: true });
  }
  const at = [...after.cards.filter(c => c.attacking != null), ...(after.swung || [])], was = count(before.cards.filter(c => c.attacking != null).map(key)); const now = at.filter(c => { const n = was.get(key(c)) || 0; if (n) was.set(key(c), n - 1); return !n; }); if (now.length) for (const who of new Set(now.map(c => c.who))) { const list = now.filter(c => c.who === who).map(c => ({ name: c.name, who, at: c.attacking })); firm.push({ do: 'attack', who, list }); parts.push({ do: 'attack', who, list, answered: true, alt: 'attack' }); }
  else if (after.turned?.length) { const who = after.turned[0].who, foes = [...Array(P).keys()].filter(i => i !== who && before.life[i] > 0).sort((a, b) => (after.life[a] - before.life[a]) - (after.life[b] - before.life[b])); foes.forEach((at, i) => { const list = after.turned.map(c => ({ name: c.name, who, at })); if (!i) firm.push({ do: 'attack', who, list }); else parts.push({ do: 'attack', who, list, alt: 'attack' }); parts.push({ do: 'attack', who, list, answered: true, alt: 'attack' }); }); }
  for (let i = 0; i < P; i++) if (after.life[i] < before.life[i]) { let l = before.cards.filter(c => c.attacking === i); if (!l.length) { const t = [...(after.swung || []).filter(c => c.attacking === i), ...(after.turned || []).filter(c => c.who !== i)]; l = t.map(c => ({ name: c.name, who: c.who })); } if (l.length) { if (l.length < 6) for (let b = 1; b < 1 << l.length; b++) parts.push({ do: 'hit', to: i, list: l.filter((_, k) => b >> k & 1), alt: 'hit' + i }); else parts.push({ do: 'hit', to: i, list: l }); } }
  let tries = 0; const memo = new Map(), look1 = s => { const o = order(s), k = JSON.stringify(o.map(({ swap, ...t }) => t)); if (memo.has(k)) return memo.get(k); tries++; const r = play(before, o, find, after), v = { story: o, r, cost: apart(r.seen, after, before.blurry) + COST * o.filter(t => !['step', 'attack', 'mana'].includes(t.do)).length + o.filter(t => t.guess).length * 0.4 + o.filter(t => t.answered).length * 0.5 + (after.turned?.length && !o.some(t => t.do === 'attack') ? 0.8 : 0) + o.filter(t => t.do === 'life' && t.n > 0 && after.life[t.who] <= before.life[t.who]).length * 0.5 - o.filter(t => t.do === 'back').length * 0.15 + Math.min(1.2, (after.glimpsed || []).filter(x => find(x.name) && !is(x.name, 'land') && !o.some(t => t.name === x.name || t.list?.some(y => y.name === x.name)) && !before.cards.some(c => c.name === x.name)).length * 0.7) + (firm.some(t => t.do === 'out') && !r.g.s.players.some(p => p.lost) ? 0.5 : 0) - Math.min(3, new Set(r.triggers.map(t => t.name)).size) * 0.03 }; memo.set(k, v); return v; };
  let best = look1(firm);
  for (let going = true; going && tries < most;) {
    going = false; const s = best.story, next = [];
    for (const t of s) if (!['attack', 'mana'].includes(t.do) && (t.do !== 'step' || t.guess)) { next.push(s.filter(x => x !== t)); if (t.swap) next.push([...s.filter(x => x !== t), t.swap]); }
    for (const t of s) if (t.do === 'cast' && t.i === -1) next.push(s.map(x => x === t ? { ...t, i: 1 } : x)); // something else came in answer to it, and was there first
    const useful = parts.filter(t => !s.includes(t)); for (const t of useful) next.push([...s.filter(x => !(t.alt && (x.alt === t.alt && t.alt !== 'attack' || t.alt === 'attack' && x.do === 'attack' && x.who === t.who))), t]);
    best.r.seen.life.forEach((l, i) => { const d = after.life[i] - l; if (d) { const old = s.find(x => x.do === 'life' && x.who === i); next.push([...s.filter(x => x !== old), { do: 'life', who: i, n: (old?.n || 0) + d }]); } });
    let win = null; for (const c of next) { if (tries >= most) break; const v = look1(c); if (v.cost < (win || best).cost - 1e-9) win = v; } if (win) { best = win; going = true; }
  }
  const m = new Map(); for (const t of best.r.triggers) { const k = `${t.name}|${t.who}|${t.text}`; m.has(k) ? m.get(k).times++ : m.set(k, { ...t, times: 1, ...(/, [^.]*\badds? (?:\{|an additional|one mana|\w+ mana|that much)/i.test(t.text) && { mana: true }) }); }
  const list = [...m.values()]; effects(best.r.g, list, P);
  return { story: best.story.map(({ swap, ...t }) => t), triggers: list, left: apart(best.r.seen, after, before.blurry), cost: best.cost, tries, seen: best.r.seen };
}

/** Goes through a film picture by picture and remembers who attacked this turn. next(frame) -> what spot() says, or null for the first. */
export class Spotter {
  constructor(find, options) { this.find = find; this.options = options; this.last = null; this.attacked = new Set(); this.young = []; }
  next(frame, extra) {
    const before = this.last; this.last = frame; if (!before) return null;
    if (before.active !== undefined && before.active !== frame.active) this.attacked.clear();
    for (const c of before.cards) if (c.attacking != null) this.attacked.add(c.who);
    const r = spot({ ...before, attacked: [...this.attacked], young: this.young }, frame, this.find, { ...this.options, ...extra });
    if (before.active === undefined) { const w = r.story.find(t => t.do === 'step' && t.step === 'upkeep'); if (w) this.attacked.clear(); }
    for (const t of r.story) if (t.do === 'step' && t.step === 'upkeep') this.young = this.young.filter(k => +k.split('|')[1] !== t.active);
    if (before.active !== undefined && before.active !== frame.active) this.young = this.young.filter(k => +k.split('|')[1] !== frame.active);
    const who = c => `${c.name}|${c.who}`; this.young.push(...more(before.cards.map(who), frame.cards.map(who))); return r;
  }
}

/**
 * A whole row of pictures at once. Life totals are often changed a while after the cards, so a few pictures may belong to one story:
 * it tries joining up to `join` pictures and keeps the way of cutting the row that explains the most for the least.
 * A picture can also say what's fresh: [{ name, who }], cards that just landed on a pile.
 * Returns [{ from, to, triggers, story, left }], where from and to are places in the row.
 */
export function row(frames, find, { join = 4, each = .5, ...options } = {}) {
  const n = frames.length, best = [{ cost: 0, back: null }], attacked = i => { const s = new Set(); for (let k = Math.max(0, i - 2); k <= i; k++) for (const c of frames[k].cards) if (c.attacking != null) s.add(c.who); return [...s]; };
  // a Pact cast earlier still wants its money, until its player's lands have untapped
  const debt = x => /at the beginning of your next upkeep/i.test(find(x.name)?.f?.[0]?.x || ''), woke = (k, w) => k > 0 && frames[k - 1].cards.filter(c => c.who === w && c.tapped).length > 0 && !frames[k].cards.some(c => c.who === w && c.tapped);
  const owed = i => { const l = []; for (let k = 1; k <= i; k++) { for (let q = l.length; q--;) if (woke(k, l[q].who)) l.splice(q, 1); for (const x of frames[k].fresh || []) if (debt(x)) l.push({ name: x.name, who: x.who ?? 0 }); } return l; };
  const split = (i, j) => { for (let k = i + 1; k < j; k++) for (const x of frames[k].fresh || []) if (debt(x)) for (let m = k + 1; m <= j; m++) if (woke(m, x.who ?? 0)) return true; return false; }; // casting it and paying for it are two stories
  // cards that came in since their player's last upkeep, for Echo
  const young = i => { let l = []; for (let k = 1; k <= i; k++) { l = l.filter(x => !woke(k, +x.split('|')[1])); if (!frames[k].blurry || !known(k - 1).size) l.push(...more(frames[k - 1].cards.map(key), frames[k].cards.map(key))); } return l; };
  // what was only there in between: attackers that are gone again, and cards that came and went
  const between = (i, j) => { const ends = new Set([...frames[i].cards, ...frames[j].cards].filter(c => c.attacking != null).map(key)), swung = new Map(), glimpsed = new Map(); for (let k = i + 1; k <= j; k++) { const all = k < j ? frames[k].cards.filter(c => c.attacking != null && !ends.has(key(c))) : []; for (const who of new Set(all.map(c => c.who))) { const l = all.filter(c => c.who === who); if (l.length > (swung.get(who)?.length || 0)) swung.set(who, l); } for (const x of frames[k].glimpsed || []) glimpsed.set(key(x), x); }
    const had = new Set([...frames[i].cards, ...frames[j].cards].map(key)), often = new Map(); for (let k = i + 1; k < j; k++) for (const x of new Map(frames[k].cards.filter(c => !c.token).map(c => [key(c), c])).values()) if (!had.has(key(x))) { often.set(key(x), (often.get(key(x)) || 0) + 1); if (often.get(key(x)) > (frames[k].blurry ? 1 : 0)) glimpsed.set(key(x), { name: x.name, who: x.who }); }
    let turned = []; for (let k = i + 1; k <= j; k++) if ((frames[k].turned?.length || 0) > turned.length) turned = frames[k].turned; return { swung: [...swung.values()].flat(), glimpsed: [...glimpsed.values()], turned }; };
  // cards that were there a little while ago and aren't in this picture: the camera may just have missed them
  const known = i => { const m = new Map(), now = count(frames[i].cards.map(key)); if (!frames[i].blurry) return m; for (let k = Math.max(0, i - 10); k < i; k++) for (const [x, n] of count(frames[k].cards.map(key))) if (n > (now.get(x) || 0)) m.set(x, Math.max(m.get(x) || 0, n - (now.get(x) || 0))); return m; };
  // pictures where only life totals changed, or a beaten player's cards went, don't count towards the number that may be joined
  const same = k => { const a = frames[k - 1], b = frames[k], c = f => f.cards.filter(c => b.life[c.who] > 0).map(key); return !more(c(a), c(b)).length && !more(c(b), c(a)).length && !b.fresh?.length && !b.turned?.length; }, still = frames.map((_, k) => k > 0 && same(k));
  for (let j = 1; j < n; j++) { let win = null; for (let i = j - 1, busy = 0; i >= Math.max(0, j - join * 2); i--) { busy += still[i + 1] ? 0 : 1; if (busy > join && i < j - join) break; if (i < j - 1 && split(i, j)) break; const seen = new Map(); for (let k = i + 1; k <= j; k++) for (const x of frames[k].fresh || []) seen.set(x.name, x); const r = spot({ ...frames[i], attacked: attacked(i), owed: owed(i), known: known(i), young: young(i) }, { ...frames[j], played: [...seen.values()], ...between(i, j) }, find, options), cost = best[i].cost + each + r.cost; if (!win || cost < win.cost - 1e-9) win = { cost, back: i, r }; } best[j] = win; }
  const out = []; for (let j = n - 1; j > 0; j = best[j].back) out.unshift({ from: best[j].back, to: j, ...best[j].r }); return out;
}
