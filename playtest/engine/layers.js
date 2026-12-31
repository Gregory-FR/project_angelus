// What every permanent looks like right now, worked out from the printed card through the layers (613).
import { matches } from './filter.js';
import { NOTHING, downDef } from './down.js';
import { manaValue, BASIC_MANA, keyword, fullKeyword, offDef, roomDef } from './oracle.js';

const LAYERS = [1, 2, 4, 5, 6, '7a', '7b', '7c', '7d'];
const CREATURE_ONLY = ch => ch.types.includes('creature') || ch.subtypes.includes('Vehicle') || ch.subtypes.includes('Spacecraft');
const basicMana = sub => ({ kind: 'activated', mana: true, intrinsic: sub, cost: { tap: true }, text: `{T}: Add {${BASIC_MANA[sub]}}.`, effect: { targets: [], steps: [{ do: 'mana', mana: [[BASIC_MANA[sub]]] }] } });
const BASICS = Object.fromEntries(Object.keys(BASIC_MANA).map(s => [s, basicMana(s)]));
const LAND_SUBS = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Gate', 'Desert', 'Cave', 'Locus', 'Lair', 'Mine', 'Power-Plant', 'Tower', "Urza's", 'Sphere', 'Town', 'Planet']);

/** The starting point: printed (or copied) values, before any effect. */
export function baseOf(o) {
  const d = o.faceDown ? o.zone === 'exile' ? NOTHING : downDef(o.down) : o.doors ? roomDef(o.roomDefs || o.defs, o.doors) : offDef(o); // face down in exile: no characteristics at all (406.3a)
  const extra = o.extraSubs || o.suspendHaste;
  const ch = { name: d.name, cost: d.cost, colors: d.colors, supertypes: d.supertypes, types: d.types, subtypes: d.subtypes, power: d.power, toughness: d.toughness, abilities: d.abilities };
  if (extra) { if (o.extraSubs) ch.subtypes = [...new Set([...ch.subtypes, ...o.extraSubs])]; if (o.suspendHaste) ch.abilities = [...ch.abilities, keyword('haste')]; }
  ch.allTypes = isChangeling(ch.abilities);
  const front = !o.faceDown && d.face && o.defs?.[d.face] === d && /transform|meld/.test(d.layout || '') ? o.defs[0].cost : ch.cost; // 202.3b: the back counts as the front
  return Object.assign(ch, { id: o.id, card: o.cardId, names: d.names, mv: manaValue(front) + (o.zone === 'stack' && o.x && /X/.test(ch.cost) ? o.x * (ch.cost.match(/\{X\}/g) || []).length : 0), owner: o.owner, controller: o.controller, ringBearer: o.ringBearer, token: !!o.token, commander: !!o.commander, tapped: o.tapped, faceDown: !!o.faceDown, counters: o.counters, attacking: o.attacking != null, blocking: !!o.blocking?.length, zone: o.zone, loyalty: o.counters?.loyalty, paid: o.paid });
}
const isChangeling = l => l.some(a => a.kind === 'keyword' && a.k === 'changeling'); // it defines the creature types, so it works in layer 4 (702.73a, 613.3)
function finish(ch) {
  ch.keywords = new Set();
  ch.rules = [];
  for (const a of ch.abilities) {
    if (a.kind === 'keyword') ch.keywords.add(a.k);
    if (a.kind === 'rule') ch.rules.push(a);
  }
  return ch;
}
/** Characteristics away from the battlefield: printed values and defining abilities only. */
export function offField(game, o) {
  const ch = baseOf(o);
  if (o.zone !== 'stack' && o.defs?.[0].layout === 'split' && !o.faceDown) { const [a, b] = o.defs; ch.cost = a.cost + b.cost; ch.mv = manaValue(a.cost) + manaValue(b.cost); ch.colors = [...new Set([...a.colors, ...b.colors])]; ch.types = [...new Set([...a.types, ...b.types])]; } // 709.4b
  const work = game.s.fx.filter(f => f.ids.includes(o.id)).flatMap(f => f.mods.filter(m => m.add).map(m => [f.ts, () => { ch.abilities = [...ch.abilities, { ...m.add, granted: true }]; }])); // "gains flashback until end of turn"
  if (game._cache) for (const v of game._cache.values()) for (const a of v.abilities) if (a.kind === 'static' && a.zones && (a.zones === 'all' || a.zones === o.zone)) for (const m of a.mods) {
    const chosen = game.obj(v.id)?.chosen;
    work.push([game.obj(v.id)?.ts ?? 0, () => { if (m.loseAll) ch.abilities = []; if (m.colors) ch.colors = m.colors; if (m.addChosenColor && chosen?.color) ch.colors = [...new Set([...ch.colors, chosen.color])]; }]);
  }
  if (work.length) work.sort((a, b) => a[0] - b[0]).forEach(w => w[1]()); // oldest first (613.7)
  finish(ch);
  for (const a of ch.abilities) if (a.kind === 'static' && a.cda && !a.unknown) for (const m of a.mods) {
    const ctx = { you: o.controller ?? o.owner, self: o.id };
    if (m.p !== undefined) ch.power = game.num(m.p, ctx); if (m.t !== undefined) ch.toughness = game.num(m.t, ctx);
  }
  return ch;
}

export function computeField(game, again = 0) {
  let turned = false; // did anything change hands?
  const s = game.s, all = new Map();
  for (const id of s.zones.battlefield) { const o = s.objs[id]; if (!o.phased) all.set(id, finish(baseOf(o))); }
  for (const [id, ch] of all) { // attachments
    for (const [aid] of all) if (s.objs[aid].attachedTo === id) { if (s.objs[aid].def.subtypes.includes('Aura')) ch.enchanted = true; if (s.objs[aid].def.subtypes.includes('Equipment')) ch.equipped = true; }
  }
  game._field = all; // amounts asked for while computing see the work so far
  const started = new Map(); // effect key -> fixed set of affected objects (613.6)
  const applied = new Set();

  const graves = s.players.flatMap(p => p.graveyard).flatMap(id => s.objs[id].def.abilities.filter(a => a.fromGrave).map(a => [id, a])); // the ones that work from a graveyard
  const ctxOf = e => ({ you: e.you, self: e.source, chosenType: s.objs[e.source]?.chosen?.type, chosenColor: s.objs[e.source]?.chosen?.color });
  const collect = view => {
    const list = [];
    for (const f of s.fx) if (f.until !== 'source' || s.objs[f.source]?.zone === 'battlefield' && !s.objs[f.source].phased && (!f.held || s.objs[f.source].controller0 === f.you)) list.push({ key: 'fx' + f.id, ts: f.ts, mods: f.mods, ids: f.ids, you: f.you, source: f.source, fixed: true });
    for (const id of s.zones.command) { const o = s.objs[id]; if (o.emblem) for (const a of o.def.abilities) if (a.kind === 'static' && !a.unknown) list.push({ key: `${id}/${a.text}/${a.mods.map(m => m.layer).join()}`, ts: o.ts, mods: a.mods, affects: a.affects, cond: a.cond, you: o.controller, source: id }); }
    for (const [id, a] of graves) list.push({ key: `${id}/${a.text}/${a.mods.map(m => m.layer).join()}`, ts: s.objs[id].ts, mods: a.mods, affects: a.affects, cond: a.cond, you: s.objs[id].owner, source: id });
    for (const [id, ch] of view) for (let i = 0; i < ch.abilities.length; i++) {
      const a = ch.abilities[i];
      if (a.kind !== 'static' || a.unknown || a.zones && !a.affects || a.fromGrave) continue;
      list.push({ key: `${id}/${a.text}/${a.mods.map(m => m.layer).join()}/${i > 90 ? i : ''}`, ts: s.objs[id].ts, mods: a.mods, affects: a.affects, cond: a.cond, cda: a.cda, you: ch.controller, source: id });
    }
    for (const id of view.keys()) { const o = s.objs[id]; for (const k in o.counters) if (o.counters[k] > 0 && KEYWORD_COUNTERS.has(k)) list.push({ key: `${id}/counter/${k}`, ts: o.counterTs?.[k] ?? o.ts, mods: [{ layer: 6, add: keyword(k) }], ids: [id], fixed: true }); } // 122.1b
    return list;
  };
  const affectedBy = (e, view) => {
    if (started.has(e.key)) return started.get(e.key);
    if (e.fixed) return e.ids.filter(i => view.has(i));
    if (e.cond && !game.cond(e.cond, { you: e.you, self: e.source, field: view })) return [];
    if (e.affects === 'self') return [e.source];
    if (e.affects === 'attached') { const t = s.objs[e.source]?.attachedTo; return view.has(t) ? [t] : []; }
    const ctx = ctxOf(e); return [...view.values()].filter(c => matches(e.affects, c, ctx)).map(c => c.id);
  };
  const run = (e, layer, view, ids) => {
    const ctx = { ...ctxOf(e), field: view, src: view.get(e.source) };
    for (const m of e.mods) if (at(m, layer)) for (const id of ids) {
      const ch = view.get(id); if (ch) view.set(id, change(game, ch, m, ctx, s.objs[id]));
    }
  };
  const at = (m, layer) => m.rule ? layer === 'rules' : String(m.layer) === String(layer); // "can't attack" and the like aren't abilities: they come after the layers (613.11)
  let memory = new Map(); // effects that began applying keep going even if their ability is lost
  for (const layer of LAYERS) {
    const done = new Set();
    for (let guard = 0; guard < 500; guard++) {
      const now = collect(all), keys = new Set(now.map(e => e.key));
      const pending = [...now, ...[...memory.values()].filter(e => !keys.has(e.key))]
        .filter(e => !done.has(e.key) && e.mods.some(m => at(m, layer)));
      if (!pending.length) break;
      pending.sort((a, b) => (b.cda ? 1 : 0) - (a.cda ? 1 : 0) || a.ts - b.ts);
      let pick = pending[0];
      if (pending.length > 1 && [2, 4, 5, 6].includes(layer)) pick = firstIndependent(pending, layer) || pending[0];
      const ids = affectedBy(pick, all);
      if (!started.has(pick.key) && (ids.length || pick.fixed)) { started.set(pick.key, ids); memory.set(pick.key, pick); }
      run(pick, layer, all, ids);
      done.add(pick.key);
    }
    if (layer === 2) for (const [id, ch] of all) if (ch.controller !== s.objs[id].controller0) { game.noteControl(id, ch.controller); turned = true; }
    if (layer === 4) for (const [id, ch] of all) if (ch.types.includes('land')) { const add = ch.subtypes.filter(x => BASICS[x] && !ch.abilities.includes(BASICS[x])).map(x => BASICS[x]); if (add.length) all.set(id, { ...ch, abilities: [...ch.abilities, ...add] }); }
    if (layer === 4 || layer === 6) for (const ch of all.values()) finish(ch);
    if (layer === '7c') for (const [id, ch] of all) { const c = ch.counters, n = (c['+1/+1'] || 0) - (c['-1/-1'] || 0), q = (c['+1/+0'] || 0), z = (c['+0/+1'] || 0); if (n || q || z) all.set(id, { ...ch, power: (ch.power ?? 0) + n + q, toughness: (ch.toughness ?? 0) + n + z }); }
  }
  if (turned && again < 5) return computeField(game, again + 1); // "for as long as you control" may have ended with it
  for (const e of collect(all).filter(e => e.mods.some(m => m.rule)).sort((a, b) => a.ts - b.ts)) { started.delete(e.key); run(e, 'rules', all, affectedBy(e, all)); }
  for (const [id, ch] of all) {
    finish(ch);
    if ((ch.attacking || ch.blocking) && !ch.types.includes('creature')) { ch.attacking = ch.blocking = false; s.objs[id].attacking = s.objs[id].blocking = null; } // 506.4
    if (!CREATURE_ONLY(ch)) { ch.printedPower = ch.power; ch.power = undefined; ch.toughness = undefined; }
    ch.enchanted ||= false; const o = s.objs[id];
    ch.sick = ch.types.includes('creature') && !ch.keywords.has('haste') && (o.since > s.players[ch.controller].turnStart);
  }
  return all;

  // 613.8: A waits for B if applying B now would change whether A exists, what it applies to, or what it does.
  function firstIndependent(pending, layer) {
    const depends = (a, b) => {
      if (a.key === b.key || !!a.cda !== !!b.cda) return false;
      const trial = new Map(all); run(b, layer, trial, affectedBy(b, trial));
      for (const id of trial.keys()) if (trial.get(id) !== all.get(id)) finish(trial.set(id, { ...trial.get(id) }).get(id));
      if (!a.fixed && !started.has(a.key) && !collect(trial).some(e => e.key === a.key)) return true;
      const x = affectedBy(a, all), y = affectedBy(a, trial);
      return x.length !== y.length || x.some((v, i) => v !== y[i]);
    };
    const free = pending.filter(a => !pending.some(b => depends(a, b)));
    return free[0];
  }
}
const NONCREATURE_SUBS = new Set(['Aura', 'Equipment', 'Vehicle', 'Food', 'Treasure', 'Clue', 'Saga', 'Shrine', 'Curse', 'Room', 'Class', 'Case', 'Role', 'Background']);
const KEYWORD_COUNTERS = new Set(['flying', 'first strike', 'double strike', 'deathtouch', 'haste', 'hexproof', 'indestructible', 'lifelink', 'menace', 'reach', 'trample', 'vigilance', 'shadow', 'decayed']);

function change(game, ch, m, ctx, o) {
  const r = { ...ch };
  if (m.copy && !o?.faceDown) { const d = m.copy; Object.assign(r, { name: d.name, cost: d.cost, colors: d.colors, supertypes: d.supertypes, types: d.types, subtypes: d.subtypes, power: d.power, toughness: d.toughness, abilities: d.abilities, mv: manaValue(d.cost), allTypes: isChangeling(d.abilities) }); }
  if (m.control !== undefined) r.controller = m.control === 'you' ? ctx.you : m.control;
  if (m.types) { r.types = [...m.types, ...ch.types.filter(t => m.keepLand && t === 'land')]; r.subtypes = [...(m.subs || [])]; r.allTypes = false; }
  if (m.addTypes) r.types = [...new Set([...r.types, ...m.addTypes])];
  if (m.notCreature) { r.types = r.types.filter(t => t !== 'creature'); r.subtypes = r.subtypes.filter(x => LAND_SUBS.has(x) || NONCREATURE_SUBS.has(x)); }
  if (m.addChosenSub && ctx.chosenType) r.subtypes = [...new Set([...r.subtypes, ctx.chosenType])];
  if (m.addSubs) r.subtypes = [...new Set([...r.subtypes, ...m.addSubs])];
  if (m.creatureSubs) r.subtypes = [...r.subtypes.filter(x => LAND_SUBS.has(x) || ['Aura', 'Equipment', 'Vehicle', 'Food', 'Treasure', 'Clue'].includes(x)), ...m.creatureSubs], r.allTypes = false;
  if (m.addSupers) r.supertypes = [...new Set([...r.supertypes, ...m.addSupers])];
  if (m.landType) { // 305.7: loses its old land types and the abilities from its text
    r.subtypes = [...ch.subtypes.filter(x => !LAND_SUBS.has(x)), m.landType];
    r.abilities = ch.abilities.filter(a => a.granted);
  }
  if (m.colors) r.colors = m.colors;
  if (m.addChosenColor && ctx.chosenColor) r.colors = [...new Set([...r.colors, ctx.chosenColor])];
  if (m.addColors) r.colors = [...new Set([...r.colors, ...m.addColors])];
  if (m.loseAll) { r.abilities = []; }
  if (m.lose) r.abilities = r.abilities.filter(a => !(a.kind === 'keyword' && a.k === m.lose || a.from === m.lose));
  if (m.add) { r.abilities = [...r.abilities, ...fullKeyword(m.add).map(a => ({ ...a, granted: true }))]; if (m.add.k === 'changeling') r.allTypes = true; }
  if (m.rule) r.abilities = [...r.abilities, { kind: 'rule', rule: m.rule, except: m.except, by: m.by, source: ctx.self, text: m.rule }];
  const n = v => game.num(v, { ...ctx });
  if (m.layer === '7a' || m.layer === '7b') { if (m.mvPT) { r.power = r.toughness = ch.mv; } else { if (m.p !== undefined) r.power = n(m.p); if (m.t !== undefined) r.toughness = n(m.t); } }
  if (m.layer === '7c') { r.power = (ch.power ?? 0) + n(m.p ?? 0); r.toughness = (ch.toughness ?? 0) + n(m.t ?? 0); }
  if (m.switch) { r.power = ch.toughness; r.toughness = ch.power; }
  return finish(r);
}
