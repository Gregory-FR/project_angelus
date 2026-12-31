// Playing lands, casting spells and activating abilities, step by step as in 601.2, with full rollback (734).
import { protoDef, cleaveDef } from './deep.js';
import { matches, parseFilter } from './filter.js';
import { symbols, manaValue, fuseDef, shift } from './oracle.js';
import { downDef } from './down.js';
import { readCost, payFrom, plan, showCost } from './mana.js';
const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), num = k => +k.slice(1), pk = i => 'p' + i;
const LAND = parseFilter('land');
const COLORS = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colourless' };
const ANY_TARGET = parseFilter('creature, planeswalker, or battle') || { alts: ['creature', 'planeswalker', 'battle'].map(t => ({ types: [t], subs: [] })) };

export const castMethods = {
  // ---------- what may this player do now ----------
  sorceryTime(p) { const s = this.s; return s.active === p && (s.step === 'main1' || s.step === 'main2') && !s.zones.stack.length && s.searching == null; },
  /** The faces of a card that can be cast or played from where it is. */
  facesOf(o) {
    const d = o.defs || [o.def], l = o.def.layout;
    if (o.onAdventure) return [0];
    if (['split', 'modal_dfc', 'adventure'].includes(l) && o.zone !== 'stack') return d.map((_, i) => i);
    return [0];
  },
  /** Every way this side may be cast: from where, and for which cost (118.9: only one alternative cost). `alt` names it in the action's key. */
  ways(p, o, def) {
    const out = [], first = this.permission(p, o, def), abilities = o.zone === 'battlefield' ? def.abilities : this.offAbilities(o, def); if (first) out.push({ way: first });
    if (def.abilities.some(a => a.kind === 'aftermath') && o.zone !== 'graveyard') return []; // 702.127a
    const down = first && first !== 'flashback' && !def.face && def.abilities.find(a => a.kind === 'morph'); if (down) out.push({ way: first, alt: 'facedown', cost: { mana: '{3}' }, label: 'face down as a 2/2', down: down.how }); // 702.37c, 702.168a
    if (o.zone === 'hand' && first && def.layout === 'split' && !def.face && o.defs.some(d => d.abilities.some(a => a.kind === 'fuse'))) out.push({ way: first, alt: 'fuse', cost: { mana: o.defs.map(d => d.cost).join('') }, label: `fused with ${o.defs[1].name}` });
    for (const a of abilities) if (a.kind === 'altcost' && a.cost && !a.unknown && (a.wide ? first && first !== 'flashback' : (a.from || 'hand') === o.zone && o.owner === p) && (!a.cond || this.cond(a.cond, { you: p, self: o.id })) && (!a.needs || o[a.needs] && o.asideTurn < this.s.turn) && !(a.flag === 'overloaded' && !this.overloaded(def.abilities.find(x => x.kind === 'spell')?.effect))) out.push({ way: a.wide ? first : a.from || 'hand', alt: a.name, cost: a.cost, label: a.label, flag: a.flag, back: a.back, sorcery: a.sorcery, flash: a.flash, proto: a.proto, cleave: a.cleave });
    if (o.zone === 'graveyard' && o.owner === p) for (const [, r] of this.ruleAbilities('escape')) if (!def.types.includes('land') && def.cost && !out.some(w => w.alt === 'escape')) { out.push({ way: 'graveyard', alt: 'escape', flag: 'escaped', cost: { mana: def.cost, exileGrave: { n: r.exile } }, label: 'escape' }); break; }
    if (first || o.zone === 'hand') for (const [c, r] of this.ruleAbilities('free')) {
      const v = { ...this.offChar(o, def, p) }; if (r.who === 'you' && c.controller !== p || !matches({ ...r.filter, spell: undefined }, v, { you: p, self: null })) continue;
      if (r.lands && v.mv > this.permanents(LAND, {}).filter(x => x.controller === p).length) continue;
      out.push({ way: first || 'hand', alt: 'free', cost: {}, label: `without paying its mana cost (${c.name})`, flash: r.flash }); break;
    }
    return out;
  },
  offAbilities(o, def) { const c = this.ch(o.id); return def === o.def && def.layout !== 'split' && !o.faceDown && c ? c.abilities : def.abilities; },
  /** What the spell is when it's cast this way. */
  castDef(o, def, how) { return how?.alt === 'bestow' ? this.bestowDef(def) : how?.alt === 'facedown' ? downDef(how.down) : how?.alt === 'fuse' ? fuseDef(o.defs) : how?.back ? o.defs[1] : how?.proto ? protoDef(def, how.proto) : how?.cleave ? cleaveDef(def) : def; },
  /** May this card be cast from its zone at all? Returns the way, or null. */
  permission(p, o, def = o.def) {
    if (def.abilities.some(a => a.kind === 'aftermath')) return o.zone === 'graveyard' && o.owner === p ? 'aftermath' : null;
    if (o.zone === 'hand') return o.owner === p ? 'hand' : null;
    if (o.zone === 'command') return o.commander && o.owner === p ? 'command' : null;
    if (o.zone === 'graveyard' && o.owner === p) { const l = this.ch(o.id).abilities; return l.some(a => a.kind === 'flashback' && !a.unknown) ? 'flashback' : l.some(a => a.q === 'castFromGrave' && (!a.cond || this.cond(a.cond, { you: p, self: o.id }))) || this.playerRule('playFromGrave', p) ? 'graveyard' : null; }
    if (o.zone === 'exile' && (o.onAdventure && o.owner === p || this.playable(o, p) || o.preparedBy != null && this.ch(o.preparedBy)?.controller === p || o.owner === p && o.preparedBy == null && !o.faceDown && o.def.abilities.some(a => a.q === 'castFromExile'))) return 'exile';
    if (this.fromTop(p, o, o.def)) return 'library';
    if (o.zone === 'library' && this.s.searching === p && o.owner === p && o.def.abilities.some(a => a.q === 'castWhileSearching')) return 'searching';
    return null;
  },
  /** null when it may be cast, otherwise the reason why not. */
  whyNotCast(p, id, face = 0, { free, alt, now } = {}) {
    const o = this.obj(id); if (!o || !o.def) return 'That card isn\'t there any more.';
    const real = (o.defs || [o.def])[face]; if (!real) return 'That card has no such side.';
    const how = alt ? this.ways(p, o, real).find(w => w.alt === alt) : null, way = alt ? how?.way : this.permission(p, o, real), def = this.castDef(o, real, how), name = def.name || 'A face-down card';
    if (alt && !how) return `${real.name} can't be cast that way now.`;
    if (def.types.includes('land')) return 'Lands are played, not cast (305.1).';
    if (!way && !free) return `${def.name} can't be cast from the ${o.zone === 'command' ? 'command zone' : o.zone} (601.3).`;
    const instant = def.types.includes('instant') || def.abilities.some(a => a.kind === 'keyword' && a.k === 'flash') || this.flashFor(p, def) || how?.flash;
    const inResolution = way === 'searching' || free || now;
    if (!def.cost && !free && !alt && (way !== 'flashback' || this.ch(id).abilities.find(a => a.kind === 'flashback')?.none)) return `${def.name} has no mana cost, so it can't be cast for it (118.6).`;
    if (!free && this.splitSecond()) return this.splitSecond();
    if (how?.sorcery && !this.sorceryTime(p)) return `${name} can only be cast in your main phase, with an empty stack (702.170d).`;
    if (!inResolution && !instant && !this.sorceryTime(p)) return this.s.active !== p ? `${def.name} can only be cast on your own turn (307.1).` : !['main1', 'main2'].includes(this.s.step) ? `${def.name} can only be cast in a main phase (307.1).` : `${def.name} needs an empty stack (307.1).`;
    if (this.playerRule('sorcerySpeed', p) && (inResolution || !this.sorceryTime(p))) return 'Something on the battlefield only lets you cast spells when you could cast a sorcery.';
    for (const [c, r] of this.ruleAbilities('spellLimit')) if (c.controller === p) { if (r.yours && this.s.active !== p) return `${c.name}: you can cast spells only during your turn.`; if (r.most && this.didThis(p, 'cast') >= r.most) return `${c.name}: no more than ${r.most} spells each turn.`; }
    if (this.playerRule('oneSpell', p) && this.didThis(p, 'cast') >= 1) return 'You can\'t cast more than one spell this turn.';
    const ban = this.castBan(p, def, o, o.zone); if (ban) return ban;
    const eff = alt === 'overload' ? null : this.castEffect(def); if (eff && !this.targetsExist(p, eff, { ...o, source: id, def, zone: 'stack' })) return `${def.name} has no legal target (601.2c).`;
    if (['graveyard', 'library'].includes(o.zone) && this.playerRule('noCastBack', p)) return `Something stops spells from being cast from the ${o.zone}.`;
    if (free) return null;
    const cost = this.totalCost(p, o, def, way, { least: true, how });
    if (cost.impossible) return cost.impossible;
    if (cost.life && this.player(p).life < cost.life) return 'Not enough life.';
    const base = readCost(cost.mana, 0), need = this.costFor(o.mayPlay?.any && way === 'exile' ? this.anyMana(base) : base, { spell: this.offChar(o, def, p) });
    if (!this.affordableWith(p, need, this.helpKinds(def))) return `Not enough mana for ${def.name}: it costs ${cost.mana || '{0}'} (601.2h).`;
    return null;
  },
  anyMana(need) { return { ...need, loose: true, pips: need.pips.map(() => ['W', 'U', 'B', 'R', 'G', 'C']) }; },
  splitSecond() { const k = this.s.zones.stack.find(i => this.obj(i).kind === 'card' && this.ch(i).keywords.has('split second')); return k != null ? `${this.name(k)} has split second: only mana abilities until it's gone (702.61).` : null; },
  costFor(need, use) { need.use = use; return need; },
  whyNotSuspend(p, id) {
    const o = this.obj(id), a = o?.def?.abilities.find(a => a.kind === 'suspend'); if (!a || o.zone !== 'hand' || o.owner !== p) return 'It can\'t be suspended.';
    const def = o.def, instant = def.types.includes('instant') || def.abilities.some(x => x.k === 'flash') || this.flashFor(p, def); if (!instant && !this.sorceryTime(p)) return 'Suspend it when you could begin to cast it (702.62a).';
    if (this.splitSecond()) return this.splitSecond(); return this.affordable(p, readCost(a.cost, 0)) ? null : `Not enough mana: ${a.cost}.`;
  },
  *suspend(p, id) { // a special action (116.2f)
    const why = this.whyNotSuspend(p, id); if (why) { this.error = why; return false; } const a = this.obj(id).def.abilities.find(a => a.kind === 'suspend'), name = this.name(id), undo = this.snapshot();
    if (!(yield* this.payMana(p, readCost(a.cost, 0), `Suspend ${name}`, { cancel: true }))) { this.restore(undo); return false; }
    const m = yield* this.moveAll([{ id, to: 'exile', silent: true }]), o = this.obj(m[id]); if (o) { o.suspended = true; o.counters.time = a.n; } this.dirty(); this.log(`${this.player(p).name} suspends ${name} with ${a.n} time counter${a.n > 1 ? 's' : ''}.`, { player: p }); return true;
  },
  canCast(p, id, face, o) { return !this.whyNotCast(p, id, face, o); },
  flashFor(p, def) { for (const [v, a] of this.ruleAbilities('flash')) if (v.controller === p && matches(a.filter, { ...def, id: null, faceDown: !!def.down, keywords: new Set(), mv: manaValue(def.cost), controller: p, owner: p, counters: {} }, { you: p })) return true; return false; },
  /** 702.103: cast for its bestow cost, it's an Aura and not a creature. */
  bestowDef(def) { return { ...def, types: def.types.filter(t => t !== 'creature'), subtypes: ['Aura'], abilities: [...def.abilities, { kind: 'enchant', filter: parseFilter('creature'), text: 'Enchant creature' }], bestowBase: def }; },
  castEffect(def) {
    if (def.subtypes.includes('Aura')) { const e = def.abilities.find(a => a.kind === 'enchant'); return e && !e.unknown ? { targets: [{ min: 1, max: 1, player: e.player, filter: e.filter, zone: e.grave ? 'graveyard' : 'battlefield', whose: 'any', text: e.text }], steps: [] } : { targets: [{ min: 1, max: 1, filter: { alts: [{ types: [], subs: [] }] }, zone: 'battlefield', text: 'Enchant' }], steps: [] }; }
    return def.abilities.find(a => a.kind === 'spell')?.effect || null;
  },
  whyNotLand(p, id, face = 0) {
    const o = this.obj(id), s = this.s, me = this.player(p), def = o && (o.defs || [o.def])[face]; if (!def) return 'That card isn\'t there any more.';
    if (!def.types.includes('land')) return `${def.name} isn't a land.`;
    const ok = o.zone === 'hand' && o.owner === p || o.zone === 'graveyard' && o.owner === p && this.playerRule('landsFromGrave', p) || o.zone === 'exile' && this.playable(o, p) && !o.mayPlay.cast || this.fromTop(p, o, def);
    if (!ok) return `You can't play a land from the ${o.zone}.`;
    if (s.active !== p) return 'You can\'t play a land on another player\'s turn (305.3).';
    if (!this.sorceryTime(p)) return !['main1', 'main2'].includes(s.step) ? 'Lands are played in a main phase (305.1).' : 'The stack must be empty to play a land (305.1).';
    if (me.landPlays >= 1 + me.extraLands + this.playerRule('extraLand', p)) return 'You have already played a land this turn (305.2).';
    return null;
  },
  whyNotActivate(p, id, i, { paying } = {}) {
    const odd = this.ch(id)?.abilities[i]; if (odd?.kind === 'activated' && !odd.cost) return `I don't know how to pay for this one: ${odd.text} Do it by hand.`;
    const o = this.obj(id), c = o && this.ch(id), a = c?.abilities[i]; if (!a || a.kind !== 'activated') return 'That ability isn\'t there.';
    const zone = a.zone || 'battlefield', s0 = this.s;
    if (o.zone !== zone) return `That ability works only from the ${zone}.`;
    if ((zone === 'battlefield' ? c.controller : o.owner) !== p) return 'Only its controller can use that ability (602.2).';
    if (!a.mana && this.splitSecond()) return this.splitSecond();
    for (const [k, r] of this.ruleAbilities('noActivate')) if (zone === 'battlefield' && k.controller !== p && (r.during !== 'yours' || s0.active === k.controller) && matches(r.filter, c, { you: k.controller, self: k.id })) return `${k.name}: you can't activate that now.`;
    if (paying && (!a.mana || a.instantOnly)) return 'Only mana abilities can be used while paying (605.3a).';
    if (zone === 'battlefield' && c.rules.some(r => r.rule === 'no abilities' || r.rule === 'no abilities but mana' && !a.mana)) return `Something stops ${c.name}'s abilities from being used.`;
    if (a.sorcery && !this.sorceryTime(p)) return 'That ability can only be used at sorcery speed (602.5d).';
    if (a.once && this.s.onceUsed[`${id}/${a.text}`]) return 'Already used this turn.';
    if (a.loyalty && o.loyaltyTurn === this.s.turn) return 'One loyalty ability a turn for each planeswalker (606.3).';
    if (a.cond && !this.cond(a.cond, { you: p, self: id })) return 'Its condition isn\'t met.';
    const why = a.cost && this.whyNotPayOther(p, id, a.cost); if (why) return why;
    if (a.effect && !a.mana && !this.targetsExist(p, a.effect, { id: null, source: id, ch: c, x: 99 })) return 'It has no legal target.';
    if (a.cost?.mana) { const need = this.costFor(readCost(this.cheaper(p, c, a), 0), { ability: c }); if (!this.affordable(p, need, a.cost.tap ? id : null)) return `Not enough mana: ${a.cost.mana}.`; }
    return null;
  },
  /** Every legal action, each with a key that stays the same as long as the object does. */
  actions(p) {
    const s = this.s, me = this.player(p), out = [];
    const top = me.library[0], cards = [...me.hand, ...me.graveyard, ...(top != null && this.facesOf(this.obj(top)).some(f => this.fromTop(p, this.obj(top), (this.obj(top).defs || [this.obj(top).def])[f])) ? [top] : []), ...s.zones.exile.filter(i => { const o = this.obj(i); return o.onAdventure || o.mayPlay || o.foretold || o.plotted || o.preparedBy != null || o.def?.abilities.some(a => a.q === 'castFromExile'); }), ...s.zones.command.filter(i => this.obj(i).commander && this.obj(i).owner === p)];
    for (const id of cards) {
      const o = this.obj(id);
      for (const f of this.facesOf(o)) {
        const def = (o.defs || [o.def])[f], tail = f ? ':' + f : '';
        if (def.types.includes('land')) { if (!this.whyNotLand(p, id, f)) out.push({ key: `play:${id}${tail}`, type: 'play', id, label: `Play ${def.name}` }); }
        for (const w of this.ways(p, o, def)) if ((!def.types.includes('land') || w.alt === 'facedown') && !this.whyNotCast(p, id, f, { alt: w.alt })) out.push({ key: `cast:${id}${w.alt ? `:${f}:${w.alt}` : tail}`, type: 'cast', id, alt: w.alt, label: `Cast ${def.name}${w.label ? ` (${w.label})` : ''}`, cost: this.totalCost(p, o, this.castDef(o, def, w), w.way, { least: true, how: w.alt ? w : null }).mana, manual: this.castDef(o, def, w).abilities.some(a => a.unknown) });
      }
      if (o.zone === 'hand' && o.def.abilities.some(a => a.kind === 'suspend') && !this.whyNotSuspend(p, id)) out.push({ key: `susp:${id}`, type: 'activate', id, label: `Suspend ${o.def.name}` });
      if (o.zone !== 'exile' && o.zone !== 'command') o.def.abilities.forEach((a, i) => { if (a.kind === 'activated' && a.zone === o.zone && !this.whyNotActivate(p, id, i)) out.push({ key: `act:${id}:${i}`, type: 'activate', id, label: `${o.def.name}: ${a.text.replaceAll('~', o.def.name)}`, manual: a.unknown }); });
    }
    for (const c of this.field().values()) if (c.controller === p) c.abilities.forEach((a, i) => { if (a.kind === 'activated' && !this.whyNotActivate(p, c.id, i)) out.push({ key: `act:${c.id}:${i}`, type: a.mana ? 'mana' : 'activate', id: c.id, label: `${c.name}: ${a.text.replaceAll('~', c.name)}`, manual: a.unknown }); });
    out.push(...this.specialActions(p), { key: 'pass', type: 'pass', label: 'Pass' }, { key: 'concede', type: 'concede', label: this.decider(p) === p ? 'Concede' : `Concede (only ${me.name} may decide this)` });
    return out;
  },
  whyNot(p, key) {
    const [k, id, x, alt] = String(key).split(':');
    if (k === 'susp') return this.whyNotSuspend(p, +id); if (k === 'up') return this.whyNotUp(p, +id, +(x || 0)); if (k === 'door') return this.whyNotUnlock(p, +id, +x); if (k === 'foretell' || k === 'plot') return this.whyNotAside(p, +id, k);
    if (k === 'play') return this.whyNotLand(p, +id, +(x || 0)); if (k === 'cast') return this.whyNotCast(p, +id, +(x || 0), { alt }); if (k === 'act') return this.whyNotActivate(p, +id, +x);
    return null;
  },
  *perform(p, key, a) {
    const [k, id, x, alt] = key.split(':');
    if (k === 'susp') return yield* this.suspend(p, +id); if (k === 'up') return yield* this.turnUpFor(p, +id, +(x || 0)); if (k === 'door') return yield* this.unlock(p, +id, +x); if (k === 'foretell' || k === 'plot') return yield* this.aside(p, +id, k);
    if (k === 'play') return yield* this.playLand(p, +id, +(x || 0));
    if (k === 'cast') return yield* this.cast(p, +id, { face: +(x || 0), byHand: a.byHand, alt });
    if (k === 'act') return yield* this.activate(p, +id, +x, { byHand: a.byHand, option: a.option });
    return false;
  },
  *playLand(p, id, face) { // a special action: no stack, nobody can respond (116.2a)
    const o = this.obj(id), def = (o.defs || [o.def])[face]; this.player(p).landPlays++;
    this.log(`${this.player(p).name} plays ${def.name}.`, { player: p });
    const m = yield* this.moveAll([{ id, to: 'battlefield', controller: p, def: face ? def : undefined, silent: true }]);
    if (m[id]) this.fire([{ type: 'playLand', player: p, id: m[id], ch: this.ch(m[id]) }]);
    return true;
  },

  // ---------- casting ----------
  *cast(p, id, { face = 0, free = false, byHand = false, alt, now } = {}) {
    const s = this.s, why = this.whyNotCast(p, id, face, { free, alt, now }); if (why) { if (free) this.log(`${this.name(id)} can't be cast: ${why}`); else this.error = why; return false; } // during a resolution it's just not possible; that's no wrong answer
    const undo = this.snapshot(), o0 = this.obj(id), from = o0.zone, def0 = (o0.defs || [o0.def])[face], how = alt ? this.ways(p, o0, def0).find(w => w.alt === alt) : null, way = how?.way || this.permission(p, o0, def0), def = this.castDef(o0, def0, how), down = alt === 'facedown', name = down ? 'a face-down creature' : def.name;
    const flashCost = way === 'flashback' ? this.ch(id).abilities.find(a => a.kind === 'flashback') : null, willExile = way === 'graveyard' && !how && this.playerRule('playFromGrave', p);
    const back = why => { this.restore(undo); if (why) this.log(`${name} isn't cast after all: ${why}. Everything goes back to how it was.`, { rule: '734.1' }); return false; };
    // a) onto the stack
    const adventure = def.layout === 'adventure' && face === 1;
    const nid = this.relocate(id, 'stack', { controller: p }), o = this.obj(nid);
    Object.assign(o, { def: down ? def0 : def, faceDown: down, down: down ? how.down : null, castFrom: from, flashback: way === 'flashback' || way === 'aftermath', flashCost, exileInstead: !!willExile, adventure, castAs: alt, ...(o0.isCopy ? { isCopy: true, prepareSpell: o0.preparedBy ?? null } : {}), ...(how?.flag ? { [how.flag]: true } : {}) }); this.dirty();
    // b) modes, X, kicker
    let effect = this.castEffect(def);
    const use = { spell: this.offChar(o, def, p) }; if (effect?.modes) { effect = yield* this.pickModes(p, { text: def.text }, effect, nid, true); if (!effect) return back(); }
    if (alt === 'overload') effect = this.overloaded(effect); o.effect = effect;
    const either = def.abilities.find(a => a.kind === 'addcost' && a.any);
    if (either) { const l = either.any.map((c, i) => i).filter(i => !this.whyNotPayOther(p, nid, either.any[i])); if (!l.length) return back('the additional cost can\'t be paid'); const r = yield* this.choose(p, 'addcost', `${name}: which additional cost do you pay?`, l.map(i => ({ key: 'c' + i, label: either.say[i] })), { cancel: true }); if (!r) return back(); o.addPick = +r[0].slice(1); }
    const kick = def.abilities.find(a => a.kind === 'kicker'); o.kicked = 0;
    if (kick && !free) {
      const can = n => !(kick.other && this.whyNotPayOther(p, nid, kick.other)) && this.affordable(p, this.costFor(readCost(this.totalCost(p, o, def, way, { kicked: n, how }).mana, 0), use));
      if (kick.multi) { let max = 0; while (max < 20 && can(max + 1)) max++; if (max) { const a = yield* this.ask({ kind: 'number', player: p, title: `${name}: how many times do you pay the ${kick.name || 'multikicker'} ${kick.cost}?`, min: 0, max, cancel: true }); if (a.cancel) return back(); o.kicked = a.n; } }
      else if (can(1)) { const r = yield* this.choose(p, 'may', `Pay the ${kick.name || 'kicker'} ${kick.cost || kick.text.replace(/^[^—]*—/, '')} for ${name}?`, [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }], { always: true, cancel: true }); if (!r) return back(); o.kicked = r[0] === 'yes' ? 1 : 0; }
    }
    const lifeX = def.abilities.some(a => a.kind === 'addcost' && a.cost?.life === 'x');
    if (/\{X\}/.test(def.cost) || lifeX) {
      if (!lifeX && (free || how && !/X/.test(how.cost.mana || ''))) o.x = 0;
      else { const max = lifeX ? Math.max(0, Math.min(this.player(p).life, /X/.test(def.cost) && !free ? this.biggestX(p, o, def, way, how) : Infinity)) : this.biggestX(p, o, def, way, how); const a = yield* this.ask({ kind: 'number', player: p, what: 'x', title: `${name}: choose X`, min: 0, max, cancel: true }); if (a.cancel) return back(); o.x = a.n; }
      this.dirty();
    }
    // c, d) targets and division
    if (effect?.targets.length) { const t = yield* this.pickTargets(p, effect, o, { cancel: true }); if (!t) return back(t === null ? 'no legal targets' : null); o.targets = t.targets; o.division = t.division; }
    if (how?.cost.emerge) { const r = yield* this.choose(p, 'sacrifice', `${name}: sacrifice which one (emerge)?`, this.emergeFood(p, how.cost.emerge).map(c => this.opt(c.id)), { cancel: true }); if (!r) return back(); o.emergeId = r[0]; }
    // f) the total cost is fixed now
    const cost = this.totalCost(p, o, def, way, { kicked: o.kicked, free, how }), need0 = this.costFor(readCost(cost.mana, o.x || 0), use); let need = o0.mayPlay?.any && way === 'exile' ? this.anyMana(need0) : need0;
    if (cost.impossible) return back(cost.impossible);
    if (cost.life && this.player(p).life < cost.life) return back('not enough life');
    need.life = 0; if (!(yield* this.choosePhyrexian(p, need, name))) return back();
    // g, h) mana abilities, then pay
    const { life } = need; need = yield* this.payHelp(p, need, def, name); if (!need) return back(); need.life = life;
    if (!(yield* this.payMana(p, need, `Pay for ${name}`, { byHand, cancel: true }))) return back();
    for (const c of cost.other) if (!(yield* this.payOther(p, nid, c, o))) return back('a cost can\'t be paid');
    if (need.life) yield* this.loseLife([{ player: p, n: need.life }]);
    // i) now it is cast
    if (this.obj(nid)?.zone !== 'stack') return back('it left the stack');
    if (from === 'command') { const c = this.player(p).cmdCasts; c[o.cardId] = (c[o.cardId] || 0) + 1; }
    if (o.prepareSpell != null && this.obj(o.prepareSpell)) this.obj(o.prepareSpell).prepared = null; o.paidMana = use.paid || [];
    o.wasCast = true; if (use.spent?.some(m => m.only?.noCounter && this.mayUse(m, { spell: this.ch(nid) }, true))) o.noCounter = true; this.dirty();
    const ch = this.ch(nid), before = this.didThis('all', 'spells'); this.count('all', 'spells'); const nth = this.count(p, 'cast'); s.did[p].castList = [...(s.did[p].castList || []), ch];
    this.log(`${this.player(p).name} casts ${name}${o.x !== undefined ? ` with X = ${o.x}` : ''}${o.kicked ? ', kicked' : ''}${this.targetText(o)}.`, { player: p, id: nid, ...(down ? { secret: p, secretText: `${this.player(p).name} casts ${def0.name} face down.` } : {}) });
    this.targetedEvents(o);
    this.fire([{ type: 'cast', id: nid, player: p, ch, nth, before, from, prepared: o.prepareSpell != null, targets: (o.targets || []).flat() }]);
    return true;
  },
  targetText(o) { const t = (o.targets || []).flat(); return t.length ? `, targeting ${t.map(k => this.name(k)).join(', ')}` : ''; },
  /** Mana cost or alternative cost + increases - reductions (601.2f). */
  totalCost(p, o, def, way, { kicked = 0, free = false, least = false, how = null } = {}) {
    const flash = way === 'flashback' ? o.flashCost || this.ch(o.id).abilities.find(a => a.kind === 'flashback') : null;
    let base = free ? '' : how ? how.cost.mana || '' : flash ? flash.cost : def.cost || '', life = 0;
    const kick = kicked ? def.abilities.find(a => a.kind === 'kicker') : null; if (kick) base += kick.cost.repeat(kicked);
    let more = 0, less = 0; const other = [], c = { ...this.offChar(o, def, p) };
    const extra = how ? { ...how.cost, mana: undefined } : flash?.other; if (extra && Object.values(extra).some(v => v !== undefined)) { const why = least ? this.whyNotPayOther(p, o.id, extra) : null; if (why) return { mana: base, other, impossible: why }; other.push(extra); }
    if (kick?.other) other.push(kick.other); if (how?.cost.emerge) less += o.emergeId != null ? this.ch(o.emergeId)?.mv || 0 : Math.max(0, ...this.emergeFood(p, how.cost.emerge).map(v => v.mv)); // 702.119a
    if (way === 'library' && !how) { const l = [...this.ruleAbilities('fromTop')].filter(([v]) => v.controller === p); if (l.length && l.every(([, r]) => r.forLife)) { base = ''; const n = c.mv; if (n) { if (this.player(p).life < n) return { mana: base, other, impossible: 'Not enough life.' }; other.push({ life: n }); } } }
    if (way === 'command') more += 2 * (this.player(p).cmdCasts[o.cardId] || 0);
    for (const a of def.abilities) {
      if (a.kind === 'addcost' && a.any) { const l = a.any.filter(c => !this.whyNotPayOther(p, o.id, c)).sort((x, y) => !!x.mana - !!y.mana), k = o.addPick != null ? a.any[o.addPick] : l[0]; if (!k) return { mana: base, other, impossible: 'The additional cost can\'t be paid.' }; if (k.mana) base += k.mana; other.push(k); }
      if (a.kind === 'addcost' && a.cost) { const why = least ? this.whyNotPayOther(p, o.id, a.cost) : null; if (why) return { mana: base, other, impossible: why }; if (a.cost.mana) base += a.cost.mana; other.push(a.cost); }
      if (a.kind === 'spell' && a.effect?.costs) base += least || !o.effect?.picked ? [...a.effect.costs].sort((x, y) => manaValue(x) - manaValue(y))[0] : o.effect.picked.map(i => a.effect.costs[i]).join('');
      if (a.kind === 'escalate') { const n = (o.effect?.picked?.length || 1) - 1; base += a.cost.repeat(n); if (a.other) for (let k = 0; k < n; k++) other.push(a.other); }
      if (a.kind === 'strive') base += a.cost.repeat(Math.max(0, (o.targets || []).flat().length - 1));
      if (a.kind === 'selfCost' && (!a.cond || this.cond(a.cond, { you: p, self: o.id }))) less += a.times * this.num(a.amount, { you: p, self: o.id });
    }
    for (const [v, a] of this.ruleAbilities('cost')) if ((a.who === 'any' || (a.who === 'you') === (v.controller === p)) && matches(a.filter, c, { you: v.controller, self: v.id, chosenType: this.obj(v.id)?.chosen?.type })) a.n > 0 ? more += a.n : less -= a.n;
    let generic = more, rest = ''; for (const y of symbols(base)) /^\d+$/.test(y) ? generic += +y : rest += `{${y}}`;
    // X is generic too, so reductions can eat into it
    const xs = (rest.match(/\{X\}/g) || []).length * (o.x || 0); if (xs && o.zone === 'stack') { generic += xs; rest = rest.replace(/\{X\}/g, ''); }
    generic = Math.max(0, generic - less);
    const size = generic + symbols(rest).reduce((n, y) => n + (/^2\//.test(y) ? 2 : /^[XYZ]$/.test(y) ? 0 : 1), 0); if (size < 3 && this.playerRule('atLeast3', p)) generic += 3 - size; // worked out last (601.2f)
    return { life, mana: (generic || !rest ? `{${generic}}` : '') + rest, other };
  },
  offChar(o, def, p) { return { id: o.id, name: def.name, types: def.types, subtypes: def.subtypes, supertypes: def.supertypes, colors: def.colors, keywords: new Set(def.abilities.filter(a => a.kind === 'keyword').map(a => a.k)), mv: o.zone === 'stack' ? this.ch(o.id)?.mv ?? 0 : manaValue(def.cost), faceDown: !!def.down, power: def.power, toughness: def.toughness, controller: p, owner: o.owner, counters: {} }; },
  biggestX(p, o, def, way, how) { let x = 0; while (x < 200) { o.x = x + 1; const c = this.totalCost(p, o, def, way, { kicked: o.kicked, how }); if (!this.affordable(p, this.costFor(readCost(c.mana, x + 1), { spell: this.offChar(o, def, p) }), null, true)) break; x++; } if (x === 0 || this.oddSources(p).length) x = Math.max(x, this.oddSources(p).length ? 99 : 0); delete o.x; return x; },
  *choosePhyrexian(p, need, name) {
    for (const cs of need.phyrexian) {
      const mana = { ...need, pips: [...need.pips, cs], phyrexian: [] }, canMana = this.affordable(p, mana), canLife = this.player(p).life >= need.life + 2;
      let life = !canMana; if (canMana && canLife) { const r = yield* this.choose(p, 'phyrexian', `${name}: pay {${cs.join('/')}/P} with`, [{ key: 'mana', label: `One ${cs.map(c => COLORS[c]).join(' or ')} mana` }, { key: 'life', label: '2 life' }], { cancel: true }); if (!r) return false; life = r[0] === 'life'; }
      if (life) { if (!canLife) return false; need.life += 2; } else need.pips = mana.pips;
    }
    need.phyrexian = []; return true;
  },

  // ---------- activating ----------
  *activate(p, id, i, { byHand, option, paying } = {}) {
    const why = this.whyNotActivate(p, id, i, { paying }); if (why) { this.error = why; return false; }
    const s = this.s, undo = this.snapshot(), c = this.ch(id), a = c.abilities[i], name = this.name(id);
    const back = why => { this.restore(undo); if (why) this.log(`${name}'s ability isn't used after all: ${why}.`, { rule: '734.1' }); return false; };
    if (a.mana) {
      this.dirty(); const before = this.obj(id);
      let need = a.cost.mana ? this.costFor(readCost(this.cheaper(p, c, a), 0), { ability: c }) : null;
      const st = a.effect.steps.find(x => x.do === 'mana'), ctx = { you: p, self: id, src: c, it: [], map: {}, option };
      if (need && !(yield* this.payMana(p, need, `Pay for ${name}'s ability`, { without: a.cost.tap ? id : null, cancel: true, depth: (this.payDepth || 0) + 1 }))) return back();
      // the amount is worked out on resolution, but a colour has to be chosen now or then: ask before paying so it can be cancelled
      if (!(yield* this.payOther(p, id, a.cost, before))) return back('a cost can\'t be paid');
      if (a.once) s.onceUsed[`${id}/${a.text}`] = true;
      const pend = s.pend; s.pend = [];
      ctx.produced = 0; yield* this.steps(a.effect.steps, ctx);
      if (a.cost.tap && ctx.produced > 0) this.fire([{ type: 'tappedForMana', id, player: p, ch: c, amount: ctx.produced, kinds: ctx.made && [...new Set(ctx.made)], made: ctx.made }]); // zero mana is no mana (106.12a)
      const mine = s.pend; s.pend = pend;
      for (const t of mine) { // triggered mana abilities resolve at once (605.4a)
        const e = t.ability.effect; if (e && !e.targets?.length && t.ability.trig?.on?.includes('tappedForMana') && e.steps?.some(x => x.do === 'mana')) yield* this.steps(e.steps, { ...t.ctx, map: {} }); else s.pend.push(t);
      }
      void st; return true;
    }
    const nid = s.nextId++;
    const o = s.objs[nid] = { id: nid, kind: 'ability', zone: 'stack', srcDef: this.obj(id).faceDown ? downDef(this.obj(id).down) : this.obj(id).def, ability: a, name, controller: p, owner: p, source: id, ctx: { you: p, self: id, src: c, it: [], map: {} }, counters: {}, ts: s.ts++, ch: { ...c, id: nid, abilities: [], keywords: new Set(), controller: p } };
    s.zones.stack.push(nid); this.dirty();
    let effect = a.effect; if (effect?.modes) { effect = yield* this.pickModes(p, a, effect, nid, true); if (!effect) return back(); } o.effect = effect;
    const cost = a.cost || {}, manaCost = this.cheaper(p, c, a);
    if (/\{X\}/.test(cost.mana || '') || cost.loyaltyX || cost.life === 'x' || cost.removeCounters?.n === 'x') {
      let max = 0; if (cost.loyaltyX) max = this.obj(id).counters.loyalty || 0; else if (cost.removeCounters) max = this.obj(id).counters[cost.removeCounters.kind] || 0; else if (cost.life === 'x') max = this.player(p).life; else { while (max < 200 && this.affordable(p, this.costFor(readCost(manaCost, max + 1), { ability: c }), cost.tap ? id : null, true)) max++; if (this.oddSources(p).length) max = Math.max(max, 99); }
      const r = yield* this.ask({ kind: 'number', player: p, what: 'x', title: `${name}: choose X`, min: 0, max, cancel: true }); if (r.cancel) return back(); o.x = r.n;
    }
    if (effect?.targets.length) { const t = yield* this.pickTargets(p, effect, o, { cancel: true }); if (!t) return back(); o.targets = t.targets; o.division = t.division; }
    if (cost.mana && !(yield* this.payMana(p, this.costFor(readCost(manaCost, o.x || 0), { ability: c }), `Pay for ${name}'s ability`, { byHand, without: cost.tap ? id : null, cancel: true }))) return back();
    if (!a.cost) { const r = yield* this.ask({ kind: 'byHand', player: p, title: `Pay this cost by hand: ${name}`, text: a.text.split(':')[0], source: id, cancel: true }); if (r.cancel) return back(); }
    if (!(yield* this.payOther(p, id, cost, o))) return back('a cost can\'t be paid');
    if (a.once) s.onceUsed[`${id}/${a.text}`] = true;
    this.log(`${this.player(p).name} uses ${name}: ${a.text.replaceAll('~', name)}${this.targetText(o)}`, { player: p, id: nid });
    this.targetedEvents(o); this.fire([{ type: 'activate', player: p, source: id, id: nid, loyalty: a.loyalty }]);
    if (a.cycling) this.fire([{ type: 'cycle', player: p, id, newId: s.moved[id], ch: c }]);
    return true;
  },

  // ---------- costs that aren't mana ----------
  costChoices(p, id, f, opt = {}) { return this.permanents(f, { you: p, self: id }).filter(c => c.controller === p && (!opt.untapped || !c.tapped)); },
  whyNotPayOther(p, id, c) {
    const o = this.obj(id), v = this.ch(id), me = this.player(p), enough = (list, n, w) => list.length < n ? w : null;
    if (!o) return ['tap', 'untap', 'loyalty', 'loyaltyX', 'removeCounters', 'putCounters', 'discardSelf', 'sacSelf', 'exileSelf', 'exileSelfGrave', 'returnSelf'].some(k => c[k] !== undefined) ? 'It isn\'t there any more.' : null; // it was used up while paying
    const sick = v.sick && !this.playerRule('abilityHaste', p); if (c.tap && (o.tapped || sick)) return o.tapped ? 'It\'s already tapped.' : 'It has summoning sickness (302.6).';
    if (c.untap && (!o.tapped || sick)) return o.tapped ? 'It has summoning sickness (302.6).' : 'It isn\'t tapped.';
    if (typeof c.life === 'number' && me.life < c.life || c.lifeNum && me.life < this.num(c.lifeNum, { you: p, self: id })) return 'Not enough life.';
    if (c.energy > me.energy) return 'Not enough energy.';
    if (c.loyalty < 0 && (o.counters.loyalty || 0) < -c.loyalty) return 'Not enough loyalty.';
    if (c.removeCounters && c.removeCounters.n !== 'x' && (o.counters[c.removeCounters.kind] || 0) < c.removeCounters.n) return `Not enough ${c.removeCounters.kind} counters.`;
    const odd = this.deepWhyNotPay(p, id, c); if (odd) return odd; const hand = me.hand.filter(i => i !== id);
    if (c.discard) { const e = enough(hand.filter(i => !c.discard.filter || matches({ ...c.discard.filter, card: undefined }, this.ch(i), { you: p })), c.discard.n, 'Not enough cards to discard.'); if (e) return e; }
    if (c.exileHand) { const e = enough(hand.filter(i => !c.exileHand.filter || matches({ ...c.exileHand.filter, card: undefined }, this.ch(i), { you: p })), c.exileHand.n, 'Not enough such cards in your hand.'); if (e) return e; }
    if (c.returnOther) { const e = enough(this.costChoices(p, id, c.returnOther.filter), c.returnOther.n, 'Nothing to return.'); if (e) return e; }
    for (const x of c.sac || []) { const e = enough(this.costChoices(p, id, x.filter).filter(k => !k.rules.some(r => r.rule === "can't be sacrificed")), x.n, `Nothing to pay "${x.text}".`); if (e) return e; }
    if (c.tapOther) { const e = enough(this.costChoices(p, id, c.tapOther.filter), c.tapOther.n, 'Not enough untapped permanents.'); if (e) return e; }
    if (c.exileGrave) { const e = enough(me.graveyard.filter(i => i !== id && (!c.exileGrave.filter || matches({ ...c.exileGrave.filter, card: undefined }, this.ch(i), { you: p }))), c.exileGrave.n, 'Not enough cards in your graveyard.'); if (e) return e; }
    if (c.mill > me.library.length) return 'Not enough cards in your library.';
    if (c.crew) { const t = this.crewers(p, id).reduce((n, k) => n + Math.max(0, k.power), 0); if (t < c.crew) return `Not enough power to crew ${c.crew}.`; }
    return null;
  },
  crewers(p, id) { return [...this.field().values()].filter(k => k.controller === p && k.id !== id && !k.tapped && k.types.includes('creature')); },
  *payOther(p, id, c, stackObj) {
    if (this.whyNotPayOther(p, id, c)) return false;
    const me = this.player(p), o = this.obj(id), pick = (what, title, list, n, more) => this.choose(p, what, title, list.map(i => this.opt(i)), { min: n, max: n, cancel: true, ...more });
    if (!(yield* this.deepPay(p, id, c, stackObj))) return false;
    if (c.tap) this.tapAll([id]); if (c.untap) this.untapAll([id]);
    if (c.loyalty !== undefined || c.loyaltyX) { o.loyaltyTurn = this.s.turn; const n = c.loyaltyX ? c.loyaltyX * (stackObj.x || 0) : c.loyalty; if (n > 0) yield* this.addCounters([{ to: id, kind: 'loyalty', n }], { by: p, cost: true }); else if (n < 0) { o.counters.loyalty += n; this.dirty(); } }
    if (c.removeCounters) { o.counters[c.removeCounters.kind] -= c.removeCounters.n === 'x' ? stackObj.x || 0 : c.removeCounters.n; this.dirty(); }
    if (c.putCounters) yield* this.addCounters([{ to: id, kind: c.putCounters.kind, n: c.putCounters.n }], { by: p, cost: true });
    if (c.energy) me.energy -= c.energy;
    if (c.crew) { const l = this.crewers(p, id), r = yield* this.choose(p, 'crew', `Crew ${c.crew}: tap creatures with total power ${c.crew} or more`, l.map(k => this.opt(k.id)), { min: 1, max: l.length, always: true, cancel: true, check: ks => ks.reduce((n, k) => n + Math.max(0, this.ch(+k).power), 0) >= c.crew ? null : 'Not enough power.' }); if (!r) return false; this.tapAll(r); }
    if (c.tapOther) { const r = yield* pick('tapCost', 'Tap to pay the cost', this.costChoices(p, id, c.tapOther.filter).map(k => k.id), c.tapOther.n); if (!r) return false; this.tapAll(r); if (stackObj?.ctx) stackObj.ctx.tappedFor = r; }
    if (c.discard) { const r = yield* pick('discard', `Discard ${c.discard.n} to pay the cost`, me.hand.filter(i => i !== id && (!c.discard.filter || matches({ ...c.discard.filter, card: undefined }, this.ch(i), { you: p }))), c.discard.n); if (!r) return false; yield* this.discard(p, r); }
    if (c.exileHand) { const r = yield* pick('exile', 'Exile from your hand to pay the cost', me.hand.filter(i => i !== id && (!c.exileHand.filter || matches({ ...c.exileHand.filter, card: undefined }, this.ch(i), { you: p }))), c.exileHand.n); if (!r) return false; yield* this.moveAll(r.map(i => ({ id: i, to: 'exile' }))); }
    if (c.returnOther) { const r = yield* pick('return', 'Return to its owner\'s hand', this.costChoices(p, id, c.returnOther.filter).map(k => k.id), c.returnOther.n); if (!r) return false; yield* this.moveAll(r.map(i => ({ id: i, to: 'hand' }))); }
    if (c.discardHand) yield* this.discard(p, [...me.hand]);
    for (const x of c.sac || []) { const r = yield* pick('sacrifice', x.text, this.costChoices(p, id, x.filter).map(k => k.id), x.n); if (!r) return false; if (stackObj) { const v = this.ch(r[0]); if (stackObj.ctx) stackObj.ctx = { ...stackObj.ctx, sacrificed: v }; else stackObj.ctx = { sacrificed: v }; } if (Object.keys(yield* this.sacrificeThese(p, r)).length < x.n) return false; }
    if (c.exileGrave) { const r = yield* pick('exile', `Exile ${c.exileGrave.n} from your graveyard`, me.graveyard.filter(i => i !== id && (!c.exileGrave.filter || matches({ ...c.exileGrave.filter, card: undefined }, this.ch(i), { you: p }))), c.exileGrave.n); if (!r) return false; yield* this.moveAll(r.map(i => ({ id: i, to: 'exile' }))); }
    if (c.lifeNum) yield* this.loseLife([{ player: p, n: this.num(c.lifeNum, { you: p, self: id }) }]);
    if (c.life) { const n = c.life === 'half' ? Math.ceil(me.life / 2) : c.life === 'x' ? stackObj.x || 0 : c.life; if (me.life < n) return false; yield* this.loseLife([{ player: p, n }]); }
    if (c.discardSelf) { this.log(`${me.name} discards ${this.name(id)}.`); yield* this.moveAll([{ id, to: 'graveyard', cause: 'discard', silent: true }]); }
    if (c.sacSelf) { if (!Object.keys(yield* this.sacrificeThese(p, [id])).length) return false; }
    if (c.exileSelf || c.exileSelfGrave || c.exileSelfHand) yield* this.moveAll([{ id, to: 'exile' }]);
    if (c.returnSelf) yield* this.moveAll([{ id, to: 'hand' }]);
    if (c.mill) yield* this.mill(p, c.mill);
    return true;
  },

  // ---------- mana ----------
  /** What could be tapped by itself to pay: permanents whose mana ability costs only {T} (and perhaps sacrificing itself). */
  /** May this tied-down mana pay for that? m: {only, type: what the source chose} */
  mayUse(m, use, bonus) {
    const o = m.only; if (!o) return true; const fits = (f, c) => !!c && matches(f, c, { you: c.controller, self: null, chosenType: m.type }); if (o.bonus) return !bonus || fits(o.bonus, use?.spell); if (o.cant) return !fits(o.cant, use?.spell);
    return !!(o.spell && fits(o.spell, use?.spell) || o.ability && use?.ability && (o.ability === 'any' || fits(o.ability, use.ability)));
  },
  /** What this player could spend on this: mana with strings attached first. */
  usable(p, need) { const me = this.player(p); return [...me.tied.filter(m => this.mayUse(m, need.use)), ...me.mana.map(c => ({ c }))]; },
  manaSources(p, without, use) {
    const out = [], want = {}; // colours that cards still in hand ask for are kept for later when there's a choice
    for (const i of this.player(p).hand) for (const y of symbols(this.obj(i).def.cost)) for (const k of y.split('/')) want[k] = (want[k] || 0) + 1;
    for (const c of this.field().values()) {
      if (c.controller !== p || c.id === without || this._busy?.has(c.id)) continue;
      const options = [], refs = []; let last = 0;
      c.abilities.forEach((a, i) => {
        if (!a.mana || a.instantOnly || !a.cost || Object.keys(a.cost).some(k => k !== 'tap' && k !== 'sacSelf') || a.effect.steps.length !== 1 || a.effect.steps[0].only && !this.mayUse({ only: a.effect.steps[0].only, type: this.obj(c.id).chosen?.type }, use) || this.whyNotActivate(p, c.id, i, { paying: true })) return;
        this.manaOptions(p, a.effect.steps[0], { you: p, self: c.id }).forEach((m, k) => { if (m.length) { options.push(m); refs.push([i, k]); } });
        if (a.cost.sacSelf) last = Math.max(last, 2);
      });
      if (options.length) out.push({ key: c.id, options, refs, last: (last || (c.types.includes('creature') ? 1 : 0)) + Math.min(0.9, options.flat().reduce((n, k) => Math.max(n, want[k] || 0), 0) / 100) });
    }
    return out;
  },
  /** Mana abilities with other costs; they can be used by hand while paying. */
  oddSources(p, without, use) { const out = []; for (const c of this.field().values()) if (c.controller === p && c.id !== without) c.abilities.forEach((a, i) => { if (a.mana && !a.instantOnly && a.cost && (Object.keys(a.cost).some(k => k !== 'tap' && k !== 'sacSelf') || a.effect.steps.length !== 1) && !this._odd && !a.effect.steps.some(x => x.only && !this.mayUse({ only: x.only, type: this.obj(c.id).chosen?.type }, use))) { this._odd = true; try { if (!this.whyNotActivate(p, c.id, i, { paying: true })) out.push([c.id, i]); } finally { this._odd = false; } } }); return out; },
  manaOptions(p, st, ctx) {
    const s = this.s; let m = st.mana;
    if (st.each === '*' && st.amount.devotion === 'each') return ['W', 'U', 'B', 'R', 'G'].map(c => Array(this.num({ devotion: c }, ctx)).fill(c));
    if (st.each) { const n = Math.max(0, this.num(st.amount, ctx)); return (st.each === '*' ? ['W', 'U', 'B', 'R', 'G'] : [st.each]).map(c => Array(n).fill(c)); }
    if (m === 'identity') { const id = new Set(Object.values(s.objs).filter(o => o.commander && o.owner === p).flatMap(o => [...(o.def.identity || '')])); m = [...id].filter(c => 'WUBRG'.includes(c)).map(c => [c]); }
    if (m === 'produced') m = [...new Set(ctx.made || [])].map(c => [c]);
    if (m === 'could') { // 106.7: what those lands' abilities would make now
      if (this._could) return []; this._could = true; const set = new Set();
      try { for (const c of this.field().values()) if (c.types.includes('land') && (c.controller === p) === (st.could === 'you')) for (const a of c.abilities) if (a.mana && a.effect) for (const x of a.effect.steps) if (x.do === 'mana') this.manaOptions(c.controller, x, { you: c.controller, self: c.id }).flat().forEach(k => (st.type || k !== 'C') && set.add(k)); } finally { this._could = false; }
      m = [...set].map(c => [c]);
    }
    if (m === 'chosen') { const c = this.obj(ctx.self)?.chosen?.color; m = c ? [[c]] : []; if (st.or) m = [...st.or, ...m.filter(x => !st.or.some(y => String(x) === String(y)))]; }
    if (st.combo) { const n = Math.min(30, Math.max(0, this.num(st.amount, ctx))), go = (cs, k) => !k ? [[]] : cs.flatMap((c, i) => go(cs.slice(i), k - 1).map(r => [c, ...r])); return n > 6 && st.combo.length > 2 ? st.combo.map(c => Array(n).fill(c)) : go(st.combo, n); }
    if (m === 'eachAmong') { const l = ['W', 'U', 'B', 'R', 'G'].filter(c => this.permanents(st.filter, ctx).some(v => v.colors.includes(c))); return l.length ? [l] : []; }
    if (m === 'could') m = this.couldMake(p, st.whose, st.colors);
    if (m === 'among') m = ['W', 'U', 'B', 'R', 'G'].filter(c => this.permanents(st.filter, ctx).some(v => v.colors.includes(c))).map(c => [c]);
    if (m === 'produced') m = (ctx.kinds || []).map(c => [c]);
    return m || [];
  },
  *addMana(p, st, ctx) {
    const o = this.manaOptions(p, st, ctx); if (!o.length) return; let k = 0;
    if (o.length > 1) { if (ctx.option !== undefined && o[ctx.option]) k = ctx.option; else { const r = yield* this.choose(p, 'mana', 'Add which mana?', o.map((m, i) => ({ key: 'm' + i, label: m.map(c => `{${c}}`).join(''), mana: m }))); k = +r[0].slice(1); } }
    if (st.only || st.keep) this.player(p).tied.push(...o[k].map(c => ({ c, only: st.only, keep: st.keep, type: this.obj(ctx.self)?.chosen?.type ?? this.obj(this.s.moved[ctx.self])?.chosen?.type }))); else this.player(p).mana.push(...o[k]); if (ctx.produced !== undefined) ctx.produced += o[k].length, (ctx.made ||= []).push(...o[k]); this.dirty();
    if (o[k].length) this.log(`${this.player(p).name} adds ${o[k].map(c => `{${c}}`).join('')}${ctx.src ? ` from ${ctx.src.name}` : ''}.`, { mana: true });
  },
  /** "As though it were mana of any color" (609.4b): a coloured symbol takes anything, a colourless one doesn't change. */
  loosen(p, need) { return need.loose || !this.playerRule('anyColor', p) ? need : { ...need, loose: true, pips: need.pips.map(s => s.some(c => 'WUBRG'.includes(c)) ? ['W', 'U', 'B', 'R', 'G', 'C'] : s) }; },
  affordable(p, need, without, strict) {
    need = this.loosen(p, need);
    const life = this.player(p).life, n = { pips: need.pips, generic: need.generic };
    const ok = plan(this.usable(p, need).map(m => m.c), n, this.manaSources(p, without, need.use)) || (!strict && !this._odd && this.oddSources(p, without, need.use).length > 0);
    return !!ok && (need.phyrexian.length * 2 <= life || true);
  },
  canPay(p, need) { return this.affordable(p, need); },
  spend(p, idx, need) { const me = this.player(p), all = this.usable(p, need), gone = idx.map(i => all[i]), tied = gone.filter(m => m.only || m.keep); if (need.use) { (need.use.spent ||= []).push(...tied); (need.use.paid ||= []).push(...gone.map(m => m.c)); } me.tied = me.tied.filter(m => !tied.includes(m)); me.mana = all.filter((m, i) => !m.only && !m.keep && !idx.includes(i)).map(m => m.c); this.dirty(); },
  /** Mana abilities first, then the payment. False when the player gives up. */
  *payMana(p, need, title, { byHand, without, cancel } = {}) {
    need = this.loosen(p, need);
    for (let guard = 0; guard < 300; guard++) {
      const me = this.player(p), hand = byHand || me.payByHand, pool = this.usable(p, need).map(m => m.c), first = me.tied.length ? pool.length - me.mana.length : 0, ready = payFrom(pool, need, first), way = plan(pool, need, this.manaSources(p, without, need.use));
      if (!hand && ready) { this.spend(p, ready, need); return true; }
      if (!hand && way) { yield* this.runPlan(p, way, without, need.use); continue; }
      const acts = [];
      for (const c of this.field().values()) if (c.controller === p && c.id !== without) c.abilities.forEach((a, i) => { if (a.kind === 'activated' && a.mana && !this.whyNotActivate(p, c.id, i, { paying: true })) { const o = this.manaOptions(p, a.effect.steps.find(x => x.do === 'mana'), { you: p, self: c.id }); acts.push({ key: `act:${c.id}:${i}`, type: 'mana', id: c.id, label: `${c.name}: ${a.text}`, options: o.length > 1 ? o : undefined }); } });
      if (ready) acts.push({ key: 'pay', type: 'pay', label: `Pay ${showCost(need)}` });
      if (!acts.length) return false;
      const a = yield* this.ask({ kind: 'pay', player: p, title, cost: showCost(need), pool, actions: acts, auto: !!way, cancel });
      if (a.cancel) return false;
      if (a.auto) { if (way) yield* this.runPlan(p, way, without, need.use); const r = payFrom(this.usable(p, need).map(m => m.c), need); if (r) { this.spend(p, r, need); return true; } continue; }
      if (a.do === 'pay') { this.spend(p, payFrom(pool, need, first), need); return true; }
      const [, id, i] = a.do.split(':'); yield* this.activate(p, +id, +i, { paying: true, option: a.option });
    }
    return false;
  },
  *runPlan(p, way, without, use) { const src = this.manaSources(p, without, use); for (const w of way) { const s = src.find(x => x.key === w.key), [i, k] = s.refs[w.option]; yield* this.activate(p, w.key, i, { paying: true, option: k }); } },

  // ---------- modes and targets ----------
  *pickModes(p, a, effect, id, cancel) {
    const o = this.obj(id); let ok = effect.modes.map((m, i) => i).filter(i => this.targetsExist(p, effect.modes[i], o));
    const key = `${o.source}/${a.text}`; if (effect.fresh) ok = ok.filter(i => !(effect.fresh === 'turn' ? this.s.onceUsed[`${key}/${i}`] : this.obj(o.source)?.modesUsed?.includes(`${a.text}/${i}`)));
    const [lo, hi] = effect.moreIf && this.cond(effect.moreIf, { you: p, self: id }) ? effect.more : effect.choose; if (ok.length < lo) return null;
    const r = yield* this.choose(p, 'modes', lo === hi ? `Choose ${lo === 1 ? 'one' : lo}` : `Choose ${lo} to ${Math.min(hi, effect.modes.length)}`, ok.map(i => ({ key: 'm' + i, label: effect.texts[i] })), { min: lo, max: hi, cancel });
    if (!r) return null;
    if (effect.fresh) for (const k of r) { if (effect.fresh === 'turn') this.s.onceUsed[`${key}/${k.slice(1)}`] = true; else { const s = this.obj(o.source); if (s) s.modesUsed = [...(s.modesUsed || []), `${a.text}/${k.slice(1)}`]; } }
    const out = { targets: [], steps: [], modeText: [], picked: r.map(k => +k.slice(1)).sort((x, y) => x - y) };
    for (const i of r.map(k => +k.slice(1)).sort((x, y) => x - y)) { out.steps.push(...shift(effect.modes[i].steps, out.targets.length)); out.targets.push(...effect.modes[i].targets); out.modeText.push(effect.texts[i]); }
    return out;
  },
  candidates(p, t, o) {
    const src = o.kind === 'ability' || !o.def ? o.ch || this.ch(o.source) : this.ch(o.id) || o.ch, self = o.kind === 'ability' ? o.source : o.id ?? o.source, out = [], x = o.x ?? o.ctx?.x ?? 0;
    const ctx = { you: p, self, that: o.ctx?.that, defending: o.ctx?.defending, itSubtypes: null, x };
    if (t.any || t.player) for (const i of this.order()) if (t.any || t.player === 'any' || i !== p) if (this.canTarget(pk(i), p, src)) out.push(pk(i));
    const f = t.any ? ANY_TARGET : t.filter;
    if (t.ability) for (const i of this.s.zones.stack) if (this.obj(i).kind === 'ability' && (!t.kinds || (t.kinds === 'triggered') === !!this.obj(i).trigger) && (!t.mine || this.obj(i).controller === p) && i !== o.id && (!o.ability || i !== o.id)) out.push(i);
    const lone = i => !t.single || (this.obj(i).targets || []).flat().length === 1; if (t.single) for (let k = out.length; k--;) if (!lone(out[k])) out.splice(k, 1);
    if (!f) return t.single ? out.filter(i => this.obj(i)?.targets?.flat().length === 1) : out;
    const fc = this.fctx(ctx), zone = t.zone || 'battlefield';
    if (zone === 'both') { for (const c of this.field().values()) if (matches(f, c, fc) && this.canTarget(c.id, p, src)) out.push(c.id); for (const i of this.s.zones.stack) if (this.obj(i).kind === 'card' && i !== o.id) out.push(i); }
    else if (zone === 'battlefield') { for (const c of this.field().values()) if (!(t.other && c.id === self) && matches(f, c, fc) && this.canTarget(c.id, p, src)) out.push(c.id); }
    else if (zone === 'graveyard') { for (const pl of this.s.players) if (t.whose === 'any' || (t.whose === 'you') === (pl.i === p)) for (const i of pl.graveyard) if (!(f.other && i === this.s.moved[self]) && matches({ ...f, card: undefined, ctrl: undefined }, this.ch(i), { ...fc }) && (!t.lesser || this.ch(i).mv < (this.s.lki[o.ctx?.it?.[0]]?.mv ?? 0))) out.push(i); }
    else if (zone === 'stack') for (const i of this.s.zones.stack) if (this.obj(i).kind === 'card' && i !== o.id && lone(i) && matches(f, this.ch(i), fc)) out.push(i);
    return t.single ? out.filter(i => this.obj(i)?.targets?.flat().length === 1) : out;
  },
  targetsExist(p, effect, o) {
    if (effect.modes) return effect.modes.filter(m => this.targetsExist(p, m, o)).length >= effect.choose[0];
    const used = [];
    return effect.targets.every((t, i) => { const c = this.candidates(p, t, o).filter(k => !(i && t.filter?.other && used.length === 1 && used[0] === k)); const min = t.min === 'x' ? 0 : t.min === 'each' ? 1 : t.min; if (min === 1 && c.length === 1) used.push(c[0]); return c.length >= min; });
  },
  *pickTargets(p, effect, o, { must, cancel } = {}) {
    const targets = []; let division = null;
    for (let i = 0; i < effect.targets.length; i++) {
      const t = effect.targets[i], x = o.x ?? o.ctx?.x ?? 0; let min = t.min === 'x' ? x : t.min, max = t.max === 'x' ? x : t.max, check;
      let c = this.candidates(p, t, o); if (i && (t.filter?.other || t.other)) c = c.filter(k => !targets.flat().includes(k));
      if (t.apart) { const all = this.byOwner(c); if (min === 'each') min = Math.max(1, all.size); max = Math.min(max, all.size); check = ks => { const n = this.byOwner(ks.map(k => isPlayer(k) ? k : +k)); return [...n.values()].some(l => l.length > 1) ? 'Each of them belongs to a different player.' : null; }; }
      if (c.length < min) return null;
      if (!c.length || !max) { targets.push([]); continue; }
      const r = yield* this.choose(p, 'target', `${o.name || o.def?.name || this.name(o.id)}: choose ${t.text}`, c.map(k => this.opt(k)), { min, max: Math.min(max, t.divide ? (typeof t.divide === 'number' ? t.divide : x) : max), cancel, always: !must && cancel, source: o.id, effect, sofar: [...targets], check, apart: t.apart });
      if (!r) return false;
      targets.push(r);
      if (t.divide) {
        const total = typeof t.divide === 'number' ? t.divide : x; division = {};
        if (r.length === 1) division[r[0]] = total; else if (!r.length) division = {};
        else { const a = yield* this.ask({ kind: 'split', what: 'divide', player: p, title: `Divide ${total}`, total, options: r.map(k => this.opt(k)), cancel, check: v => r.every(k => v[k] >= 1) ? null : 'Each target needs at least 1 (601.2d).' }); if (a.cancel) return false; division = a.split; }
      }
    }
    return { targets, division };
  },
  stillLegal(o, effect, ctx) {
    return o.targets.map((ks, i) => { const t = effect?.targets[i]; if (!t) return ks; const c = this.candidates(o.controller, t, o); return ks.filter(k => c.includes(k) && (!isPlayer(k) || !this.player(num(k)).lost)); });
  },
};
