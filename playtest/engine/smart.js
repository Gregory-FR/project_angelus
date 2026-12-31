// Plays like a sensible beginner: lands, curve, attacks that pay off, blocks that make sense, removal on the best target.
// It answers whatever the game asks right now. All judging is in think.js. It never looks at hidden cards of anybody, its own library included.
import { Mind, isPlayer, num, sum, permanent, hurt } from './think.js';
import { symbols, manaValue } from './oracle.js';
const notes = new WeakMap(); // what was already tried this turn, so that nothing free goes on forever
const noted = g => { let n = notes.get(g); if (!n || n.turn !== g.s.turn) notes.set(g, n = { turn: g.s.turn, step: null, tried: new Map(), here: new Map(), total: 0 }); if (n.step !== g.s.step) { n.step = g.s.step; n.here = new Map(); } return n; };
const TEAM = ['main1', 'main2'];

export function smartAnswer(g) {
  const q = g.decision; if (!q) return null; const m = new Mind(g, q.player), f = ANSWER[q.kind]; return f ? f(g, q, m) : null;
}
const ANSWER = {
  priority: play,
  pay: (g, q) => q.auto ? { auto: true } : q.actions.some(x => x.key === 'pay') ? { do: 'pay' } : q.cancel ? { cancel: true } : { do: q.actions[0].key },
  number: (g, q, m) => q.what === 'join' ? { n: g.s.active === q.player ? Math.max(0, q.max - 1) : 0 } : ({ n: q.what === 'x' ? Math.max(q.min, Math.min(q.max, q.max >= 99 ? g.manaSources(q.player).length : q.max)) : q.max }),
  name: (g, q) => { const mine = new Set(Object.values(g.s.objs).filter(o => o.owner === q.player).map(o => o.def?.name)); return { name: q.suggest.find(n => !mine.has(n)) || q.suggest[0] || 'Island' }; },
  byHand: () => ({ done: true }),
  split: (g, q, m) => {
    if (q.what === 'combatDamage') { const s = splitCombat(g, q, m); return { split: s && !g.checkAnswer(q, { split: s }) ? s : q.suggest }; }
    const s = m.divide(q.options.map(o => o.key), q.total); return { split: s };
  },
  attack: (g, q, m) => {
    const must = q.attackers.filter(o => o.must).map(o => o.id), r = m.planAttack({ attackers: q.attackers.map(o => o.id), defenders: q.defenders.map(o => o.key), must, only: Object.fromEntries(q.attackers.filter(o => o.mustAt || o.only).map(o => [o.id, o.mustAt ? [o.mustAt].flat() : o.only])) }); let a = r.attacks;
    if (g.checkAttack(q, a)) { const one = Object.entries(a).map(([k, v]) => ({ [k]: v })).filter(x => !g.checkAttack(q, x)).sort((x, y) => (g.ch(+Object.keys(y)[0]).power || 0) - (g.ch(+Object.keys(x)[0]).power || 0)); a = !g.checkAttack(q, {}) && !one.length ? {} : one[0] || a; }
    return { attacks: a };
  },
  block: (g, q, m) => {
    const att = q.attackers.map(o => ({ ...m.fighter(g.ch(o.id)), at: g.obj(o.id).attacking })), blk = q.blockers.map(o => m.fighter(g.ch(o.id))); let r = m.chooseBlocks(att, blk, g.player(q.player).life, q.player); const bl = {}; for (const [b, a] of r.blocks) bl[b] = [a];
    for (const o of q.attackers) if (g.ch(o.id).rules.some(x => x.rule === 'must be blocked if able') && !Object.values(bl).flat().includes(o.id)) { const f = q.blockers.filter(b => b.can.includes(o.id)).sort((x, y) => (bl[x.id] ? 1 : 0) - (bl[y.id] ? 1 : 0) || m.worth(g.ch(x.id)) - m.worth(g.ch(y.id)))[0]; if (f) bl[f.id] = [o.id]; }
    return { blocks: g.checkBlock(q, bl) ? {} : bl };
  },
  choose,
};

/** The dearest creatures that this damage can kill, then the rest to the player or the first blocker. */
function splitCombat(g, q, m) {
  const src = g.ch(q.source), dt = src.keywords.has('deathtouch'), foe = q.options.filter(o => !isPlayer(o.key) && (g.ch(o.key).types.includes('creature'))), rest = q.options.find(o => !foe.includes(o)), d = Object.fromEntries(q.options.map(o => [o.key, 0])); let left = q.total;
  const need = o => o.lethal ?? (dt ? 1 : Math.max(0, g.ch(o.key).toughness - g.obj(o.key).damage)); for (const o of foe.sort((a, b) => m.worth(g.ch(b.key)) / Math.max(1, need(b)) - m.worth(g.ch(a.key)) / Math.max(1, need(a)))) { const n = need(o); if (n <= left && !g.ch(o.key).keywords.has('indestructible')) { d[o.key] = n; left -= n; } }
  if (rest) for (const o of foe) { const n = Math.min(left, need(o) - d[o.key]); if (n > 0) { d[o.key] += n; left -= n; } } if (left) d[rest && foe.every(o => d[o.key] >= need(o)) ? rest.key : (foe.find(o => !d[o.key]) || foe[0] || rest).key] += left; return d;
}

// ---------- what to do with priority ----------
function play(g, q, m) {
  const s = g.s, me = q.player, n = noted(g), pass = { do: 'pass' }, top = s.zones.stack.length ? g.obj(s.zones.stack.at(-1)) : null, mine = s.active === me;
  if (top?.controller === me) return pass; // let it happen
  const acts = q.actions.filter(a => ['play', 'cast', 'activate'].includes(a.type) && (n.tried.get(a.key) || 0) < (a.type === 'activate' && a.cost !== '' ? 6 : 2)); if (!acts.length) return pass;
  if (n.total > 150) return pass; const doIt = a => { n.total++; n.tried.set(a.key, (n.tried.get(a.key) || 0) + 1); return { do: a.key }; };
  if (top) { const r = rated(g, m, acts.filter(a => a.type !== 'play'), { answer: true }).filter(x => x.net > 0).sort((a, b) => b.net - a.net)[0]; return r ? doIt(r.a) : pass; }
  const main = mine && TEAM.includes(s.step), fight = s.step === 'blockers', before = !mine && s.step === 'attackers', late = !mine && s.step === 'end' && g.next(s.active) === me;
  if (!main && !fight && !before && !late && !(mine && s.step === 'beginCombat')) return pass;
  if (main) { const l = acts.filter(a => a.type === 'play'); if (l.length) { const k = bestLand(g, m, me, l); if (k) return doIt(k); } }
  const list = rated(g, m, acts.filter(a => a.type !== 'play'), { main, fight, before, late, first: mine && s.step === 'main1' }).filter(x => x.net > 0); if (!list.length) return pass;
  if (!main) { const r = list.filter(x => x.now).sort((a, b) => b.net - a.net)[0]; return r ? doIt(r.a) : pass; }
  const r = budget(g, m, me, list); return r ? doIt(r.a) : pass;
}
/** Which of these together make the best use of the mana? Then the one to start with. */
function budget(g, m, me, list) {
  const have = g.player(me).mana.length + g.manaSources(me).reduce((n, s) => n + Math.max(...s.options.map(o => o.length)), 0), hand = g.player(me).hand; let l = list.sort((a, b) => b.net - a.net).slice(0, 10);
  // mana kept for answers in another player's turn is worth something too
  const keep = hand.map(i => g.obj(i).def).filter(d => d.types.includes('instant') && d.abilities.some(a => a.kind === 'spell' && a.effect?.steps?.some(st => st.do === 'counter'))); if (keep.length) l = [...l, { hold: true, mana: Math.min(...keep.map(d => manaValue(d.cost))), net: 2.6, now: true }];
  let best = null; for (let k = 1; k < 1 << l.length; k++) { let c = 0, v = 0, ids = new Set(), ok = true; for (let i = 0; i < l.length; i++) if (k >> i & 1) { const x = l[i]; if (x.hold && c + x.mana > have) { ok = false; break; } if (ids.has(x.a?.id)) ok = false; if (x.a) ids.add(x.a.id); c += x.mana; v += x.net; } if (ok && c <= have && (!best || v > best.v + 1e-9)) best = { k, v }; }
  if (!best) return null; const go = l.filter((x, i) => best.k >> i & 1 && !x.hold && x.now); return go.sort((a, b) => (b.early || 0) - (a.early || 0) || b.mana - a.mana || b.net - a.net)[0] || null;
}

/** Every possible action with what it brings after its costs: {a, net, mana, now (is this the right moment?), early}. */
function rated(g, m, acts, when) {
  const out = []; for (const a of acts) { let r = null; try { r = a.key.startsWith('act:') ? rateAbility(g, m, a, when) : a.key.startsWith('susp:') ? when.main ? { net: .8, mana: 1, now: true } : null : rateSpell(g, m, a, when); } catch { /* can't judge it: leave it */ } if (r) out.push({ a, ...r }); } return out;
}
const size = cost => sum(symbols(cost).map(y => /^\d+$/.test(y) ? +y : /^[XYZ]$/.test(y) ? 0 : 1));
function moment(steps) { // may this effect wait for a better moment?
  steps = steps.flatMap(st => st.fn === 'either' ? [...st.yes, ...st.no] : ['eachOther', 'oneByOne'].includes(st.fn) ? st.steps : [st]);
  const has = (...k) => steps.some(st => k.includes(st.do) || st.steps?.some(x => k.includes(x.do))); return { boost: has('pump', 'fog', 'regenerate', 'removeFromCombat'), counter: has('counter') || steps.some(st => ['drain', 'fork'].includes(st.fn)), slow: has('draw', 'scry', 'surveil', 'search', 'token', 'gainLife', 'mill', 'untap', 'loseLife', 'discard', 'toHand'), kill: has('damage', 'damageDivided', 'destroy', 'exile', 'fight', 'exileUntil', 'toLibrary', 'control', 'tap', 'toHand', 'sacrifice') };
}
/** Only good in the middle of a fight. */
const waits = e => { const k = moment(e.modes ? e.modes.flatMap(x => x.steps) : e.steps); return k.boost && !k.kill && !k.slow; };
function rateSpell(g, m, a, when) {
  const me = m.me, [, id, face, alt] = a.key.split(':'), o = g.obj(+id), def = (o.defs || [o.def])[+(face || 0)], mana = size(a.cost), src = g.ch(o.id), instant = def.types.includes('instant') || def.abilities.some(x => x.k === 'flash') || !!g.flashFor(me, def), spell = def.abilities.find(x => x.kind === 'spell');
  const have = g.player(me).mana.length + g.manaSources(me).length, xs = symbols(a.cost).filter(y => y === 'X').length, x = xs ? Math.floor((have - mana) / xs) : 0, full = g.player(me).hand.length >= 7; let extra = 0;
  for (const c of def.abilities.filter(c => c.kind === 'addcost')) extra += otherCost(g, m, +id, c.cost); if (alt) { const w = g.ways(me, o, def).find(w => w.alt === alt); if (w) extra += otherCost(g, m, +id, w.cost); }
  if (alt === 'facedown') return when.main ? { net: 1.4, mana, now: when.first } : null; // a plain 2/2
  if (alt === 'bestow') { const v = attachBest(g, m, { ...g.bestowDef(def), id: +id }, me); return v ? { net: v - extra + 1, mana, now: when.first } : null; }
  if (permanent(def)) {
    if (when.answer || when.fight || when.before) return instant && when.answer ? null : null; if (xs && !x) return null;
    const c = m.asIf(def, me, x); let v, haste = c.keywords.has('haste') || alt === 'dash', aura = def.subtypes.includes('Aura');
    if (aura) { if (def.abilities.some(b => b.unknown) && !def.abilities.some(b => b.kind === 'static' && b.affects === 'attached')) return null; v = attachBest(g, m, { ...def, id: +id }, me); if (!v || v < .6) return null; }
    else { const kick = def.abilities.find(b => b.kind === 'kicker'), k = kick && have >= mana + size(kick.cost) ? 1 : 0, gain = m.arrival(def, +id, me, c, me, k); v = (alt === 'evoke' ? 0 : m.worth(c)) + gain; if (def.supertypes.includes('Legendary') && g.permanents().some(y => y.controller === me && y.name === def.name)) return null; if (def.subtypes.includes('Equipment')) v = m.creatures(me).length ? v + 1 : v * .6; if (alt === 'evoke' && v < 2) return null; var early = gain > 1.5 || def.abilities.some(b => b.kind === 'static' && typeof b.affects === 'object'); }
    if (def.abilities.some(b => b.mana) && m.lands(me) < 6) { v += 1; early = true; }
    if (when.late) return instant ? { net: v - extra, mana, now: true } : null; if (!when.main) return null;
    const flashy = instant && !early && def.types.includes('creature') && !aura; if (flashy) return { net: (v - extra) * .9, mana, now: !g.opponents(me).length };
    // after combat, unless it helps right now: that way the others know less
    return { net: v - extra, mana, now: !when.first || haste || early || aura || !attacking(g, m), early: early ? 1 : 0 };
  }
  if (!spell?.effect || spell.unknown) return null; // it would have to be done by hand
  if (def.abilities.some(b => b.unknown)) extra += 1; if (xs && !x) return null;
  if (instant && !when.fight && !when.answer && waits(spell.effect)) return when.main ? { net: .8, mana, now: false } : null; // a boost is best after blocks
  const b = best(g, m, spell.effect, { you: me, self: +id, src, x }, { source: +id, id: +id, def, zone: 'stack', x }); if (!b) return null; const k = moment(b.steps), price = k.boost ? 1.1 : k.counter ? 3 + (g.manaSources(me).length > 6 ? -.5 : 0) + .15 * mana : k.kill ? 1.1 + .42 * mana : .5 + .2 * mana, net = b.score - extra - (full ? price * .4 : price) - (o.zone === 'hand' ? 0 : -1);
  if (when.answer) return instant && (k.counter || k.boost) ? { net, mana, now: true } : null; if (k.counter) return null;
  if (instant) { const combat = when.fight || when.before; if (k.boost && !k.kill) return combat && when.fight || b.score > 90 ? { net, mana, now: true } : when.main ? { net: .8, mana, now: false } : null; if (combat) return k.kill || k.boost ? { net, mana, now: true } : null; if (when.late) return { net: net + .3, mana, now: true }; return when.main ? { net, mana, now: k.kill && !k.slow || k.kill && when.first || b.score > 90 || full || g.s.turn < 0 || k.slow && !when.first && !g.opponents(me).length } : null; }
  return when.main ? { net, mana, now: true, early: k.kill || k.boost ? 2 : 1 } : null;
}
/** Best way to use an effect, its modes included. */
function best(g, m, effect, ctx, o) {
  if (effect.modes) { const l = effect.modes.map(e => g.targetsExist(ctx.you, e, o) ? best(g, m, e, ctx, o) : null).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, effect.choose[1]), n = l.filter((x, i) => i < effect.choose[0] || x.score > 0); return n.length < effect.choose[0] ? null : { score: sum(n.map(x => x.score)), steps: n.flatMap(x => x.steps) }; }
  const b = m.best(effect, ctx, o); return b && { ...b, steps: effect.steps };
}
function attachBest(g, m, card, me) { const en = card.abilities.find(a => a.kind === 'enchant'), e = g.castEffect(card); if (!en || !e) return null; const c = g.candidates(me, e.targets[0], { source: card.id, id: card.id, def: card, zone: 'stack' }); return c.length ? Math.max(...c.map(k => isPlayer(k) || g.obj(k).zone === 'battlefield' ? m.attached(card, k, { you: me, self: card.id, eye: me }) : m.worth(g.ch(k)) * .9)) : null; }
/** Is there an attack to make first? */
function attacking(g, m) { m.calm ||= m.planAttack({ budget: 4000 }); return Object.keys(m.calm.attacks).length > 0; }
/** What the parts of a cost that aren't mana are worth. */
function otherCost(g, m, id, c, tapFree) {
  if (!c) return 0; const me = m.me, p = g.player(me), o = g.obj(id), v = g.ch(id); let n = 0; const cheap = (l, k) => sum(l.sort((a, b) => a - b).slice(0, k));
  if (c.tap && !tapFree && v?.types.includes('creature') && !v.keywords.has('defender')) n += Math.max(.1, .5 * v.power); if (c.life) n += c.life === 'half' ? hurt(p.life, Math.ceil(p.life / 2)) : typeof c.life === 'number' ? hurt(p.life, c.life) * (p.life - c.life < 4 ? 20 : 1) : 2;
  if (c.loyalty) n += c.loyalty > 0 ? -.6 * c.loyalty : -c.loyalty >= (o.counters.loyalty || 0) ? 4 : -.75 * c.loyalty; for (const x of c.sac || []) { const l = g.costChoices(me, id, x.filter).map(k => m.doomed(k.id) ? 0 : m.worth(k)); n += cheap(l, x.n); }
  if (c.sacSelf) n += v.types.includes('land') ? 1 : m.doomed(id) ? 0 : m.worth(v); if (c.exileSelf || c.returnSelf) n += c.returnSelf ? 1 : m.worth(v); if (c.discard) n += 1.6 * c.discard.n; if (c.discardHand) n += 1.6 * p.hand.length; if (c.discardSelf) n += 1.3 + .1 * m.cardWorth(o.def);
  if (c.tapOther) n += .4 * c.tapOther.n; if (c.crew) n += .75 * c.crew; if (c.energy) n += .25 * c.energy; if (c.removeCounters) n += (c.removeCounters.kind === '-1/-1' ? -1 : 1.4) * (c.removeCounters.n === 'x' ? 1 : c.removeCounters.n); if (c.putCounters?.kind === '-1/-1') n += 1.6 * c.putCounters.n; if (c.exileGrave) n += .1 * c.exileGrave.n; if (c.mill) n += .1; return n;
}
function rateAbility(g, m, a, when) {
  const [, id, i] = a.key.split(':'), me = m.me, o = g.obj(+id), c = g.ch(+id), ab = (o.zone === 'battlefield' ? c : o.def).abilities[+i]; if (!ab?.effect || ab.unknown || !ab.cost) return null;
  const mana = size(ab.cost.mana), have = g.player(me).mana.length + g.manaSources(me, ab.cost.tap ? +id : null).length, xs = symbols(ab.cost.mana).filter(y => y === 'X').length, x = xs ? Math.floor((have - mana) / xs) : ab.cost.loyaltyX ? o.counters.loyalty - 1 : undefined; if (xs && !x) return null;
  const free = when.late || when.main && !when.first || when.fight && !m.now()?.some(f => f.a.id === +id || f.bs.some(b => b.id === +id));
  if (!ab.sorcery && !when.fight && !when.answer && waits(ab.effect)) return null; const b = best(g, m, ab.effect, { you: me, self: +id, src: c, x }, { kind: 'ability', source: +id, ch: c, x, ctx: {} }); if (!b) return null;
  const k = moment(b.steps), again = noted(g).tried.get(a.key) || 0, net = b.score - otherCost(g, m, +id, ab.cost, free) - .08 * mana - .1 - again * .1; if (net <= (mana || ab.cost.tap || ab.loyalty || ab.cost.sacSelf ? 0 : .25)) return null;
  if (when.answer) return k.counter || k.boost ? { net, mana, now: true } : null; if (k.counter) return null; if (k.boost && !ab.sorcery) return when.fight || b.score > 90 ? { net, mana, now: true } : null;
  if (ab.sorcery || ab.equip || ab.crew || b.steps.some(st => st.do === 'become')) return when.main && (when.first || !ab.equip && !ab.crew) ? { net: net * (ab.loyalty ? 3 : 1), mana, now: true, early: ab.equip ? 0 : 1 } : null;
  if (o.zone === 'battlefield' && c.types.includes('land') && ab.cost.sacSelf) return when.main ? { net: net + 1, mana, now: true, early: 3 } : null;
  if (k.kill) return { net, mana, now: when.main || when.before || when.late || when.fight }; return when.late || when.main && ab.cost.tap ? { net, mana, now: !!when.late || !when.first } : when.main ? { net, mana, now: !when.first } : null;
}

// ---------- lands and cards in hand ----------
const colours = def => { const s = new Set(); for (const a of def.abilities) if (a.mana) for (const st of a.effect?.steps || []) { for (const o of st.mana === 'identity' ? [[...'WUBRG']] : Array.isArray(st.mana) ? st.mana : []) o.forEach(c => s.add(c)); if (st.each === '*') [...'WUBRG'].forEach(c => s.add(c)); else if (st.each) s.add(st.each); } else if (a.effect?.steps?.some(st => st.do === 'search' && st.filter?.alts?.some(x => x.types.includes('land') || x.subs.length))) [...'WUBRG'].forEach(c => s.add(c)); for (const [t, c] of Object.entries({ Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' })) if (def.subtypes.includes(t)) s.add(c); return s; };
/** How much each colour is still missing for the cards in hand. */
function wants(g, me, skip) {
  const need = {}, have = {}; for (const c of g.permanents()) if (c.controller === me && c.types.includes('land')) for (const k of colours(c)) have[k] = (have[k] || 0) + 1;
  for (const i of [...g.player(me).hand, ...g.s.zones.command.filter(i => g.obj(i).commander && g.obj(i).owner === me)]) { const d = g.obj(i).def; if (i === skip || d.types.includes('land')) continue; const n = {}; for (const y of symbols(d.cost)) for (const k of y.split('/')) if ('WUBRG'.includes(k)) n[k] = (n[k] || 0) + 1; for (const k in n) need[k] = (need[k] || 0) + (n[k] > (have[k] || 0) ? 3 : .3) / (1 + Math.max(0, manaValue(d.cost) - 3) * .4); }
  return k => (need[k] || 0) / (1 + .6 * (have[k] || 0));
}
function landValue(g, me, def, id) {
  const want = wants(g, me, id), next = m => g.player(me).hand.some(i => { const d = g.obj(i).def; return !d.types.includes('land') && manaValue(d.cost) === m; }), n = g.permanents().filter(c => c.controller === me && c.types.includes('land')).length + 1; let v = 1 + sum([...colours(def)].map(want)) + .1 * colours(def).size + (def.supertypes.includes('Basic') ? 0 : .15);
  const tapped = def.abilities.some(a => a.kind === 'replacement' && a.r === 'enters' && a.self && a.tapped && !a.unless) || !def.abilities.some(a => a.mana) && !def.supertypes.includes('Basic'); if (tapped) v += next(n) ? -1.5 : .4; return v;
}
function bestLand(g, m, me, l) {
  const of = a => { const [, id, f] = a.key.split(':'), o = g.obj(+id); return (o.defs || [o.def])[+(f || 0)]; }, pure = l.filter(a => g.obj(a.id).def.types.includes('land')), some = pure.length ? pure : g.permanents().filter(c => c.controller === me && c.types.includes('land')).length < 5 ? l : [];
  return some.map(a => [landValue(g, me, of(a), a.id), a]).sort((x, y) => y[0] - x[0])[0]?.[1];
}
/** How much this player wants to have a card in hand. */
function wanted(g, m, id, others = g.player(m.me).hand) {
  const o = g.obj(id), d = o.def || o, me = m.me, field = m.lands(me), inHand = others.filter(i => i !== id && g.obj(i)?.def.types.includes('land')).length, n = field + inHand;
  if (d.types.includes('land')) return n < 3 ? 9 - n : n < 5 ? 4.2 + .1 * landValue(g, me, d, id) : n < 7 ? 1.6 : .4;
  const mv = manaValue(d.cost), late = Math.max(0, mv - Math.max(field, 1) - 1 - inHand * .6); return 1.2 + .75 * m.cardWorth(d) + (d.abilities.some(a => a.kind === 'triggered' && a.trig?.on?.includes('enters') && a.trig.s?.self) ? 1 : 0) - late * .9 - (d.abilities.some(a => a.unknown && a.kind === 'spell') ? 4 : 0);
}
function keepHand(g, q) {
  const h = q.cards.map(i => g.obj(i).def), taken = +(q.title.match(/taken: (\d+)/)?.[1] || 0), land = h.filter(d => d.types.includes('land')), rest = h.filter(d => !d.types.includes('land')), n = land.length + .5 * (h.filter(d => !d.types.includes('land') && d.abilities.some(a => a.mana) && manaValue(d.cost) < 3).length); if (taken >= 3) return true;
  const can = new Set(land.flatMap(d => [...colours(d)])), early = rest.filter(d => manaValue(d.cost) <= 3 && symbols(d.cost).every(y => /^\d|X/.test(y) || y.split('/').some(k => can.has(k)))).length; if (taken >= 2) return land.length >= 1 && land.length <= 6;
  return land.length >= 2 && land.length <= 5 && (n >= 3 || early >= 2) && (early >= 1 || n >= 4 && land.length < 5);
}

// ---------- everything else that is asked ----------
function choose(g, q, m) {
  const me = q.player, keys = q.options.map(o => o.key), yes = b => ({ pick: [keys[b ? 0 : 1]] }), life = g.player(me).life, ch = o => o.id != null ? g.ch(o.id) : null, own = o => { const c = ch(o); return o.player !== undefined ? o.player === me : (c?.controller ?? c?.owner) === me; };
  const order = f => q.options.map(o => [f(o), o]).sort((a, b) => b[0] - a[0]), first = (l, n) => l.slice(0, n).map(x => x[1].key), most = l => fits(g, q, l), rank = f => ({ pick: most(order(f)) });
  const lose = o => -m.worth(ch(o)) + (m.doomed(o.id) ? 20 : 0), like = o => { const x = g.obj(o.id); return x?.zone === 'battlefield' ? m.worth(ch(o)) : x?.def ? m.cardWorth(x.def) : 0; };
  switch (q.what) {
    case 'mulligan': return { pick: [keepHand(g, q) ? 'keep' : 'mulligan'] };
    case 'opening': case 'orderTriggers': return { pick: keys.slice(0, q.max) };
    case 'bottom': case 'discard': { const left = [...g.player(me).hand], out = []; while (out.length < q.min) { const k = left.filter(i => keys.includes(i)).sort((a, b) => wanted(g, m, a, left) - wanted(g, m, b, left))[0]; if (k === undefined) break; out.push(k); left.splice(left.indexOf(k), 1); } return { pick: out }; }
    case 'scry': case 'surveil': return { pick: q.options.filter(o => wanted(g, m, o.id) < 2.6).map(o => o.key) };
    case 'orderTop': return { pick: order(o => wanted(g, m, o.id)).map(x => x[1].key) };
    case 'search': { const cast = q.options.find(o => o.cast); if (cast && !(noted(g).here.get(cast.key) > 1)) { noted(g).here.set(cast.key, (noted(g).here.get(cast.key) || 0) + 1); return { pick: [cast.key] }; } const l = q.options.filter(o => !o.cast), v = o => { const d = g.obj(o.id).def; return d.types.includes('land') ? landValue(g, me, d, o.id) + (m.lands(me) < 4 ? 4 : 0) : wanted(g, m, o.id); }; const k = l.map(o => [v(o), o.key]).sort((a, b) => b[0] - a[0]).map(x => x[1]), n = Math.min(l.length, q.max); for (let i = n; i >= q.min; i--) if (!q.check?.(k.slice(0, i))) return { pick: k.slice(0, i) }; return null; }
    case 'target': return target(g, q, m);
    case 'modes': { const o = g.obj(g.s.zones.stack.at(-1)), e = o?.kind === 'ability' ? o.ability.effect : o && g.castEffect(o.def); if (!e?.modes) return { pick: keys.slice(0, q.min) }; const ctx = { ...(o.ctx || {}), you: me, self: o.kind === 'ability' ? o.source : o.id, src: o.kind === 'ability' ? o.ctx?.src || o.ch : g.ch(o.id), x: o.x ?? 0 }, l = q.options.map(p => [best(g, m, e.modes[+p.key.slice(1)], ctx, o)?.score ?? -99, p.key]).sort((a, b) => b[0] - a[0]); return { pick: l.filter((x, i) => i < q.min || i < q.max && x[0] > .3).map(x => x[1]) }; }
    case 'sacrifice': { if (q.min === 0) { const l = order(lose); for (let i = 1; i <= l.length; i++) if (!q.check?.(first(l, i))) return { pick: sum(l.slice(0, i).map(x => m.worth(ch(x[1])))) < 8 ? first(l, i) : [] }; return { pick: [] }; } return rank(lose); }
    case 'legend': return rank(o => sum(Object.values(g.obj(o.id).counters)) + (g.obj(o.id).tapped ? 0 : 1) + (ch(o).sick ? 0 : .5));
    case 'copy': case 'fromHand': return { pick: first(order(like), Math.max(1, q.min)) };
    case 'top': return { pick: first(order(o => wanted(g, m, o.id)), 1) };
    case 'proliferate': return { pick: q.options.filter(o => { if (o.player !== undefined) { const p = g.player(o.player); return p.poison ? o.player !== me : o.player === me; } const c = g.obj(o.id).counters, bad = (c['-1/-1'] || 0) + (c.stun || 0) > 0; return own(o) !== bad; }).map(o => o.key) };
    case 'enchant': { const id = +q.title && 0; void id; const name = q.title.split(':')[0], card = Object.values(g.s.objs).find(o => o.def?.name === name && o.zone !== 'battlefield'); return rank(o => card ? m.attached({ ...card.def, id: card.id }, o.key, { you: me, self: card.id, eye: me }) : own(o) ? 1 : 0); }
    case 'crew': case 'tapCost': { const l = order(o => -(ch(o).power || 0) - (ch(o).sick ? 0 : 1)); for (let i = Math.max(1, q.min); i <= q.max; i++) if (!q.check?.(first(l, i))) return { pick: first(l, i) }; return q.cancel ? { cancel: true } : null; }
    case 'opponent': return rank(o => sum(m.creatures(o.player).map(c => m.worth(c))) - g.player(o.player).life * .1);
    case 'color': case 'creatureType': { const n = {}; for (const o of Object.values(g.s.objs)) if (o.owner === me && o.def && o.zone !== 'library') for (const k of q.what === 'color' ? o.def.colors : o.def.types.includes('creature') ? o.def.subtypes : []) n[k] = (n[k] || 0) + 1; return rank(o => n[o.key] || 0); }
    case 'mana': { const w = wants(g, me); return rank(o => sum((o.mana || []).map(k => 1 + w(k)))); }
    case 'phyrexian': return { pick: [life > 14 ? 'life' : 'mana'].filter(k => keys.includes(k)) };
    case 'replacement': { const big = /counter/.test(q.title) ? !/-1\/-1|stun/.test(q.title) : /gain/.test(q.title); return rank(o => !o.a ? 0 : o.a.prevent ? 9 : (big ? 1 : -1) * ((o.a.plus || 0) - ((o.a.times || 1) - 1))); } // more: add first, then double; less: the other way round
    case 'draw': return { pick: [(q.options.find(o => o.key === 'draw') || q.options[0]).key] };
    case 'exile': return rank(o => -like(o));
    case 'may': return yes(mayYes(g, q, m, life));
    case 'vote': return rank(o => o.id != null ? own(o) ? -like(o) : like(o) : m.score(q.after, { ...q.ctx, eye: me, votes: { ...q.ctx.votes, [o.key]: (q.ctx.votes[o.key] || 0) + 1 } }));
  }
  return { pick: most(order(o => own(o) ? like(o) : -like(o)).slice()) };
}
/** The first few of a sorted list that together are allowed. */
function fits(g, q, l) { const k = l.map(x => x[1].key); for (let n = q.min; n <= q.max; n++) if (!q.check?.(k.slice(0, n))) return k.slice(0, n); return k.slice(0, q.min); }
function target(g, q, m) {
  const me = q.player, o = g.obj(q.source); if (!q.effect || !o) return null; const ab = o.kind === 'ability', ctx = { ...(o.ctx || {}), you: me, self: ab ? o.ctx?.self ?? o.source : o.id, src: ab ? g.obj(o.source)?.zone === 'battlefield' && g.ch(o.source) || o.ctx?.src || o.ch : g.ch(o.id), x: o.x ?? o.ctx?.x };
  if (!ab && o.def?.subtypes.includes('Aura')) { const card = { ...o.def, id: o.id }, l = q.options.map(p => [isPlayer(p.key) || g.obj(p.id)?.zone === 'battlefield' ? m.attached(card, p.key, { you: me, self: o.id, eye: me }) : m.worth(g.ch(p.id)), p.key]).sort((a, b) => b[0] - a[0]); return l[0][0] <= 0 && q.cancel ? { cancel: true } : { pick: [l[0][1]] }; }
  const r = m.best(q.effect, ctx, o, q.sofar), k = r?.targets[q.sofar.length]; if (!k || k.length < q.min) return null; if (q.cancel && r.score < -.5) return { cancel: true };
  // equally good choices: take the opponent who is ahead, or the bigger one
  return { pick: k.slice(0, q.max) };
}
function mayYes(g, q, m, life) {
  const t = q.title, me = q.player;
  if (q.options[0].key === 'tap') { const c = g.ch(g.permanents().find(c => t.startsWith(c.name))?.id); return c?.controller !== me; }
  if (/enters untapped/.test(t)) { const n = +(t.match(/pay (\d+) life/)?.[1] || 2), lands = m.lands(me) + 1; return life > n + 5 && g.s.active === me && g.player(me).hand.some(i => { const d = g.obj(i).def; return !d.types.includes('land') && manaValue(d.cost) === lands; }); }
  if (/^Untap /.test(t) || /command zone/.test(t) || /kicker/i.test(t) || /isn't countered/.test(t) || /without paying/.test(t) || /new targets/.test(t)) return true;
  if (/Pay 4 life to keep/.test(t)) return life > 12; if (/Reveal another card/.test(t)) return life > 12; if (/Draw two additional/.test(t)) return true;
  if (/into your graveyard/.test(t)) return wanted(g, m, q.cards?.[0]) < 2.6; if (/into your hand/.test(t)) return life > 6;
  if (q.step) { const st = q.step, x = { ...q.ctx, eye: me }; if (st.fn === 'unlessPay') return -m.score(st.steps, x) > otherCost(g, m, q.ctx.self, st.cost) + .1 * size(st.cost.mana); return m.may(st, x) > (st.do === 'mayPay' ? .1 : 0) || !st.steps?.length && !st.then?.length; }
  return true;
}
