// Carries out the instructions that more.js reads. Each step is a method with the name the reader gave it.
import { matches, parseFilter } from './filter.js';
import { keyword, tokenDef, cap, symbols } from './oracle.js';
import { readCost } from './mana.js';
const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), pk = i => 'p' + i;
const NAMES = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const COLORS = Object.entries(NAMES).map(([key, n]) => ({ key, label: cap(n) }));
const plain = f => ({ ...f, card: undefined, ctrl: undefined });

/** What a copy has different from the original (707.9). */
export function exceptDef(d, e) {
  if (!e) return d; const r = { ...d };
  if (e.notLegendary) r.supertypes = d.supertypes.filter(x => x !== 'Legendary');
  if (e.addTypes) r.types = [...new Set([...d.types, ...e.addTypes])]; if (e.addSubs) r.subtypes = [...new Set([...d.subtypes, ...e.addSubs])];
  if (e.creatureSubs) r.subtypes = e.creatureSubs; if (e.addColors) r.colors = [...new Set([...d.colors, ...e.addColors])];
  if (e.pt) [r.power, r.toughness] = e.pt; if (e.colors) r.colors = e.colors; if (e.noCost) r.cost = '';
  return r;
}

export const moreSteps = {
  *pick(st, ctx) { this.live(st.what, ctx); },
  *topOrBottom(st, ctx) { for (const id of this.objsOf(st.what, ctx)) { const [k] = yield* this.choose(this.ch(id).owner, 'place', `${this.name(id)}: top or bottom of your library?`, [{ key: 'top', label: 'Top' }, { key: 'bottom', label: 'Bottom' }]); yield* this.moveAll([{ id, to: 'library', where: k }], ctx); } },
  *nthFromTop(st, ctx) { for (const id of this.objsOf(st.what, ctx)) { const m = yield* this.moveAll([{ id, to: 'library', where: 'top' }], ctx), n = m[id]; if (this.obj(n)?.zone !== 'library') continue; const l = this.player(this.obj(n).owner).library; l.splice(l.indexOf(n), 1); l.splice(st.n - 1, 0, n); this.dirty(); } },
  /** New targets for something on the stack (115.7). Its controller stays the same; the new ones must be legal for it. */
  *retarget(st, ctx) {
    const o = this.obj(ctx.targets?.[st.i]?.[0]); if (o?.zone !== 'stack' || !o.targets?.flat().length) return; const eff = o.effect || o.ability?.effect || this.castEffect(o.def); if (!eff?.targets) return;
    for (const [i, now] of o.targets.entries()) for (const [k, was] of now.entries()) {
      const l = this.candidates(o.controller, eff.targets[i], o).filter(x => x === was || !now.includes(x)); if (!st.may && l.some(x => x !== was)) l.splice(0, l.length, ...l.filter(x => x !== was)); if (l.length < 2 && l[0] === was || !l.length) continue;
      const [n] = yield* this.choose(ctx.you, 'target', `${this.name(o.id)}: choose ${st.may ? 'a' : 'the'} new target${st.may ? `, or ${this.name(was)} again` : ''}`, l.map(x => this.opt(x)), { source: ctx.self }); if (n !== was) { if (o.division?.[was] !== undefined) { o.division = { ...o.division, [n]: o.division[was] }; delete o.division[was]; } now[k] = n; this.log(`${this.name(o.id)} now targets ${this.name(n)}.`); }
    } this.dirty(); this.targetedEvents(o);
  },
  *millHalf(st, ctx) { for (const p of this.playersOf(st.who, ctx)) { const n = this.player(p).library.length / 2; yield* this.mill(p, st.up ? Math.ceil(n) : Math.floor(n)); } },
  *giveAway(st, ctx) { if (this.obj(ctx.self)?.zone !== 'battlefield') return; const [k] = yield* this.choose(ctx.you, 'opponent', `Which opponent gains control of ${this.name(ctx.self)}?`, this.opponents(ctx.you).map(i => this.opt(pk(i)))); if (k) { this.addFx(ctx.you, ctx.self, [ctx.self], [{ layer: 2, control: +k.slice(1) }], null); this.field(); this.log(`${this.name(k)} gains control of ${this.name(ctx.self)}.`); } },
  *redraw(st, ctx) { const h = this.player(ctx.you).hand, r = h.length ? yield* this.choose(ctx.you, 'handToLibrary', 'Put any number of cards from your hand on the bottom of your library', h.map(i => this.opt(i)), { min: 0, max: h.length, ordered: true }) : []; for (const id of r) this.relocate(id, 'library'); this.dirty(); yield* this.draw(ctx.you, r.length + st.plus); },
  *copyEach(st, ctx) { const l = this.permanents(st.filter, ctx).map(c => this.copyDef(c.id)).filter(Boolean); ctx.it = []; for (const d of l) ctx.it.push(...(yield* this.makeTokens(ctx.you, d, 1))); },
  *becomeCopy(st, ctx) { const k = this.objsOf(st.of, ctx)[0]; if (this.obj(k)?.zone !== 'battlefield' || this.obj(ctx.self)?.zone !== 'battlefield') return; const d = this.copyDef(k), a = this.obj(ctx.stackId)?.ability; if (!d) return; this.addFx(ctx.you, ctx.self, [ctx.self], [{ layer: 1, copy: { ...d, abilities: [...d.abilities, ...(st.keepThis && a ? [a] : [])] } }], st.eot ? 'eot' : null); this.log(`${ctx.src?.name || 'It'} becomes a copy of ${d.name}.`); },
  *meOnto(st, ctx) { if (this.obj(ctx.self)?.zone === 'hand') yield* this.moveAll([{ id: ctx.self, to: 'battlefield', controller: ctx.you, tapped: st.tapped }], ctx); },
  *levelUp(st, ctx) { const o = this.obj(ctx.self); if (o?.zone !== 'battlefield' || (o.level || 1) !== st.n - 1) return; o.level = st.n; this.dirty(); this.log(`${this.name(o.id)} becomes level ${st.n}.`); this.fire([{ type: 'level', id: o.id, level: st.n, ch: this.ch(o.id) }]); },
  *fading(st, ctx) { const o = this.obj(ctx.self); if (o?.zone !== 'battlefield') return; if (o.counters.fade > 0) { o.counters.fade--; this.dirty(); } else yield* this.sacrificeThese(ctx.you, [ctx.self]); },
  *vanishing(st, ctx) { const o = this.obj(ctx.self); if (o?.zone !== 'battlefield' || !(o.counters.time > 0)) return; o.counters.time--; this.dirty(); if (!o.counters.time) this.s.pend.push({ controller: ctx.you, source: ctx.self, name: o.def.name, ch: this.ch(ctx.self), ability: { text: 'When the last time counter is removed, sacrifice it.', effect: { targets: [], steps: [{ do: 'sacrificeIt', what: { ref: 'self' } }] } }, ctx: { you: ctx.you, self: ctx.self, it: [], map: {} }, cause: 'its last time counter was removed' }); },
  /** 702.24: one more age counter, then the cost once for each of them, or it's sacrificed. */
  *cumulative(st, ctx) {
    const o = this.obj(ctx.self), you = ctx.you; if (o?.zone !== 'battlefield') return; yield* this.addCounters([{ to: ctx.self, kind: 'age', n: 1 }], { by: you }); const n = o.counters.age || 0;
    if (st.life) { if (this.player(you).life >= st.life * n && (yield* this.yes(you, `Pay ${st.life * n} life for the cumulative upkeep of ${this.name(ctx.self)}?`))) { yield* this.loseLife([{ player: you, n: st.life * n }]); return; } }
    else if (yield* this.mayPayMana(you, st.cost.repeat(n), `Pay ${st.cost.repeat(n)} for the cumulative upkeep of ${this.name(ctx.self)}?`)) return;
    yield* this.sacrificeThese(you, [ctx.self]);
  },
  /** 702.116: a copy for each other opponent, tapped and attacking them, exiled at end of combat. */
  *myriad(st, ctx) {
    const you = ctx.you, d = this.copyDef(ctx.self) || (ctx.src && null), made = []; if (!d) return;
    for (const p of this.opponents(you)) if (p !== ctx.defending && (yield* this.yes(you, `Myriad: a copy attacking ${this.player(p).name}?`))) { const l = yield* this.makeTokens(you, d, 1, { tapped: true, attacking: pk(p) }); made.push(...l); }
    if (made.length) this.s.delayed.push({ at: 'endCombat', made: null, controller: you, source: ctx.self, name: ctx.src?.name || 'Myriad', ch: ctx.src, ability: { text: 'At end of combat, exile those tokens.', effect: { targets: [], steps: [{ do: 'exile', what: { ref: 'it' } }] } }, ctx: { you, self: ctx.self, it: made, map: {} } });
  },
  // ---------- mana that may be spent on some things only ----------
  /** Mana this player can use for what is being paid now: the restricted kind first. */
  poolOf(p) { const me = this.player(p), sp = (me.special || []).filter(x => this.mayUse(x)); return { letters: [...sp.map(x => x.c), ...me.mana], sp, n: sp.length }; },
  mayUse(x) { const o = x.only, f = this._payFor; if (!o) return true; const t = (q, ch) => q === 'any' || matches({ ...q, spell: undefined }, ch, { you: x.you, self: null, chosenType: x.type }); if (o.not) return !f?.spell || !t(o.not, f.spell); return !!f && (f.spell ? !!o.cast && t(o.cast, f.spell) : !!o.act && !!f.ability && t(o.act, f.ability)); },
  spend(p, idx) { const me = this.player(p), { sp, n } = this.poolOf(p), gone = new Set(sp.filter((_, i) => idx.includes(i))); if (this._payFor?.id != null && [...gone].some(x => x.only?.un)) this.obj(this._payFor.id).noCounter = true; me.mana = me.mana.filter((_, i) => !idx.includes(i + n)); me.special = (me.special || []).filter(x => !gone.has(x)); this.dirty(); },
  *cast(p, id, opt) { const was = this._payFor; try { return yield* this.castIt(p, id, opt); } finally { this._payFor = was; } },
  *activate(p, id, i, opt) { const was = this._payFor; try { return yield* this.activateIt(p, id, i, opt); } finally { this._payFor = was; } },
  *setX(st, ctx) { ctx.x = Math.max(0, this.num(st.n, ctx)); },
  /** Look at (or reveal) the top cards, take some, put the rest somewhere. */
  *dig(st, ctx) {
    const you = ctx.you, me = this.player(you), top = me.library.slice(0, Math.max(0, this.num(st.look, ctx))); ctx.it = []; if (!top.length) return;
    const names = top.map(i => this.name(i)).join(', ');
    if (st.reveal) this.log(`${me.name} reveals ${names}.`); else this.log(`${me.name} looks at the top ${top.length === 1 ? 'card' : top.length + ' cards'} of their library.`, { secret: you, secretText: `${me.name} looks at ${names}.` });
    let took = [];
    if (!st.none) {
      const ok = top.filter(i => !st.filter || matches(plain(st.filter), this.ch(i), { you, self: ctx.self, x: ctx.x }));
      const max = Math.min(st.n, ok.length); took = yield* this.choose(you, 'dig', `Put ${st.n > 90 ? 'any number' : st.min ? st.n : `up to ${st.n}`} of these ${st.to === 'hand' ? 'into your hand' : 'onto the battlefield'}`, ok.map(i => this.opt(i)), { min: st.min, max, always: !st.min, cards: top });
    }
    let rest = top.filter(i => !took.includes(i));
    if (rest.length > 1 && st.rest === 'random') this.shuffleList(rest);
    if (rest.length > 1 && (st.rest === 'top' || st.rest === 'bottom')) rest = yield* this.choose(you, 'orderTop', `Choose the order. The first you pick is ${st.rest === 'top' ? 'on top' : 'highest'}.`, rest.map(i => this.opt(i)), { min: rest.length, max: rest.length, ordered: true });
    me.library = [...rest, ...took, ...me.library.filter(i => !top.includes(i))]; // out of the way first, so that everything that moves is still where it was
    if (st.rest === 'random' || st.rest === 'bottom') me.library = [...me.library.filter(i => !rest.includes(i)), ...rest];
    this.dirty();
    const moves = [...took.map(id => ({ id, to: st.to, controller: you, tapped: st.tapped })), ...(st.rest === 'graveyard' || st.rest === 'hand' ? rest.map(id => ({ id, to: st.rest })) : [])];
    if (took.length && st.filter && !st.reveal && st.to === 'hand') this.log(`${me.name} reveals ${took.map(i => this.name(i)).join(', ')}.`);
    const m = moves.length ? yield* this.moveAll(moves, ctx) : {}; ctx.it = took.map(i => m[i]).filter(i => i != null); ctx.did = took.length > 0;
    if (st.mayShuffle && (yield* this.yes(you, 'Shuffle your library?'))) this.shuffleLibrary(you);
  },
  /** Permission to play the cards just exiled, for this turn or until the end of your next one. */
  *mayPlay(st, ctx) { for (const id of ctx.it || []) { const o = this.obj(id); if (o?.zone === 'exile') o.mayPlay = { who: ctx.you, turn: this.s.turn, next: st.until === 'next' ? this.player(ctx.you).turnsTaken + 1 : null, cast: st.cast, any: st.any }; } this.dirty(); },
  playable(o, p) { const m = o.mayPlay; return !!m && m.who === p && (m.next != null ? this.player(p).turnsTaken < m.next || this.player(p).turnsTaken === m.next && this.s.active === p : m.turn === this.s.turn); },
  /** "... unless that player pays" and "that player may pay ...": the others decide, each for themselves. */
  *theyPay(st, ctx) {
    for (const p of this.playersOf(st.who, ctx)) {
      const c = st.cost, need = c.mana ? readCost(c.mana, st.x != null ? Math.max(0, this.num(st.x, ctx)) : ctx.x ?? 0) : null;
      const can = (!need || this.canPay(p, need)) && !this.whyNotPayOther(p, ctx.self, c) && (typeof c.life !== 'number' || this.player(p).life >= c.life);
      if (can && (yield* this.yes(p, `${st.text}? (${ctx.src?.name || this.name(ctx.self)})`, { source: ctx.self }))) { if ((!need || (yield* this.payMana(p, need, st.text))) && (yield* this.payOther(p, ctx.self, c, {}))) continue; }
      yield* this.steps(st.no, { ...ctx, that: p });
    }
  },
  *onlyType(st, ctx) { const ids = this.objsOf({ ref: 'it' }, ctx).filter(i => this.obj(i).zone === 'battlefield'); if (ids.length) this.addFx(ctx.you, ctx.self, ids, [{ layer: 4, types: st.types, subs: [] }], null); },
  *ifDid(st, ctx) { if (ctx.did) yield* this.steps(st.steps, ctx); },
  /** "When you do": a new triggered ability (603.12). */
  *ifGone(st, ctx) { const id = st.what.ref === 'self' ? ctx.self : ctx.it?.[0]; if (this.obj(id)?.zone === 'battlefield') return; this.s.pend.push({ controller: ctx.you, source: ctx.self, name: ctx.src?.name || 'It', ch: ctx.src, ability: { text: `When you do, ${st.text}`, effect: st.effect }, ctx: { ...ctx, targets: undefined }, cause: 'it was sacrificed' }); },
  *searchBy(st, ctx) { for (const p of this.playersOf(st.who, ctx)) { if (this.player(p).lost || st.may && !(yield* this.yes(p, `Search your library ${st.search.say}?`))) continue; yield* this.search(p, st.search, ctx); } },
  *doublePT(st, ctx) { for (const id of this.live(st.what, ctx)) { const c = this.ch(id); this.addFx(ctx.you, ctx.self, [id], [{ layer: '7c', p: c.power ?? 0, t: st.both ? c.toughness ?? 0 : 0 }], 'eot'); } },
  /** The permanents a reference means, now on the battlefield. */
  live(r, ctx) { const l = this.objsOf(r, ctx).filter(i => this.obj(i).zone === 'battlefield'); if (r.ref === 'target') ctx.it = [...(ctx.targets?.[r.i] || [])]; else if (r.ref === 'self') ctx.it = [ctx.self]; return l; },
  *goad(st, ctx) { const l = this.live(st.what, ctx).filter(i => this.ch(i).types.includes('creature')); if (!l.length) return; this.addFx(ctx.you, ctx.self, l, [{ layer: 6, rule: 'goaded', by: ctx.you }], 'yourTurn'); this.log(`${l.map(i => this.name(i)).join(', ')} ${l.length > 1 ? 'are' : 'is'} goaded.`, { rule: '701.15' }); },
  *populate(st, ctx) { const l = this.permanents(parseFilter('creature token you control'), ctx); ctx.it = []; if (!l.length) return; const [k] = yield* this.choose(ctx.you, 'copy', 'Populate: copy which creature token?', l.map(c => this.opt(c.id))); ctx.it = yield* this.makeTokens(ctx.you, this.copyDef(k), 1); },
  *connive(st, ctx) {
    for (const id of this.objsOf(st.what, ctx)) {
      const p = this.ch(id).controller, n = Math.max(0, this.num(st.n, ctx)); if (this.obj(id).zone !== 'battlefield') continue; yield* this.draw(p, n);
      const h = this.player(p).hand, k = Math.min(n, h.length), r = k ? yield* this.choose(p, 'discard', `Connive: discard ${k}`, h.map(i => this.opt(i)), { min: k, max: k }) : [], up = r.filter(i => !this.ch(i).types.includes('land')).length;
      if (r.length) yield* this.discard(p, r); if (up && this.obj(id)?.zone === 'battlefield') yield* this.addCounters([{ to: id, kind: '+1/+1', n: up }], { by: ctx.you });
    }
  },
  *amass(st, ctx) {
    const you = ctx.you; let l = this.permanents(parseFilter('Army you control'), ctx).filter(c => c.types.includes('creature')).map(c => c.id);
    if (!l.length) l = yield* this.makeTokens(you, tokenDef({ colors: ['B'], types: ['creature'], subtypes: [st.sub, 'Army'], power: 0, toughness: 0 }), 1);
    const [k] = l.length > 1 ? yield* this.choose(you, 'amass', 'Amass: choose an Army', l.map(i => this.opt(i))) : l; if (k == null) return;
    yield* this.addCounters([{ to: k, kind: '+1/+1', n: Math.max(0, this.num(st.n, ctx)) }], { by: you }); if (this.obj(k) && !this.ch(k).subtypes.includes(st.sub)) this.addFx(you, ctx.self, [k], [{ layer: 4, addSubs: [st.sub] }], null); ctx.it = [k];
  },
  *discover(st, ctx) {
    const you = ctx.you, p = this.player(you), n = Math.max(0, this.num(st.n, ctx)), seen = []; let hit = null;
    while (p.library.length) { const m = yield* this.moveAll([{ id: p.library[0], to: 'exile' }]), k = Object.values(m)[0]; if (k == null) break; seen.push(k); const c = this.ch(k); if (!c.types.includes('land') && c.mv <= n) { hit = k; break; } }
    let cast = false; if (hit != null && !this.whyNotCast(you, hit, 0, { free: true }) && (yield* this.yes(you, `Discover: cast ${this.name(hit)} without paying its mana cost? If not, it goes to your hand.`, { cards: [hit] }))) cast = yield* this.cast(you, hit, { free: true });
    if (hit != null && !cast) yield* this.moveAll([{ id: hit, to: 'hand' }]);
    const rest = seen.filter(i => this.obj(i)?.zone === 'exile'); this.shuffleList(rest); for (const i of rest) this.relocate(i, 'library'); this.dirty();
  },
  *roll(st, ctx) { ctx.result = 1 + Math.floor(this.random() * st.sides); this.log(`${this.player(ctx.you).name} rolls a d${st.sides}: ${ctx.result}.`); this.fire([{ type: 'rolled', player: ctx.you, amount: ctx.result }]); },
  *handOnto(st, ctx) {
    const you = ctx.you, o = this.player(you).hand.filter(i => (st.filter ? matches(plain(st.filter), this.ch(i), { you, self: ctx.self, x: ctx.x }) : true) && this.ch(i).types.some(t => ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'].includes(t)));
    const r = yield* this.choose(you, 'fromHand', `Put ${st.n > 1 ? 'cards' : 'a card'} from your hand onto the battlefield`, o.map(i => this.opt(i)), { min: st.min, max: Math.min(st.n, o.length), always: !st.min }); ctx.it = []; ctx.did = r.length > 0;
    if (r.length) ctx.it = Object.values(yield* this.moveAll(r.map(id => ({ id, to: 'battlefield', controller: you, tapped: st.tapped }))));
  },
  *handToLibrary(st, ctx) { const h = this.player(ctx.you).hand, n = Math.min(st.n, h.length); if (!n) return; const r = yield* this.choose(ctx.you, 'handToLibrary', `Put ${n} card${n > 1 ? 's' : ''} from your hand on ${st.where === 'top' ? 'top of your library. The first you pick is on top' : 'the bottom of your library'}.`, h.map(i => this.opt(i)), { min: n, max: n, ordered: true }); for (const id of st.where === 'top' ? [...r].reverse() : r) this.relocate(id, 'library', { where: st.where }); this.dirty(); this.log(`${this.player(ctx.you).name} puts ${n} card${n > 1 ? 's' : ''} from their hand on the ${st.where} of their library.`); },
  *allFromGrave(st, ctx) { const from = st.all ? this.s.players.filter(p => !p.lost) : [this.player(ctx.you)], ids = from.flatMap(p => p.graveyard).filter(i => matches(plain(st.filter), this.ch(i), { you: ctx.you, self: ctx.self, x: ctx.x })); ctx.it = ids.length ? Object.values(yield* this.moveAll(ids.map(id => ({ id, to: st.to, controller: st.to === 'battlefield' ? ctx.you : undefined, tapped: st.tapped })), ctx)) : []; },
  *oneFromGrave(st, ctx) { const l = this.player(ctx.you).graveyard.filter(i => matches(plain(st.filter), this.ch(i), { you: ctx.you, self: st.filter.other ? ctx.self : null, x: ctx.x })); ctx.it = []; ctx.did = false; if (!l.length) return; const r = yield* this.choose(ctx.you, 'fromGrave', `Return which ${st.say} from your graveyard?`, l.map(i => this.opt(i))); ctx.did = true; ctx.it = Object.values(yield* this.moveAll(r.map(id => ({ id, to: st.to, controller: ctx.you, tapped: st.tapped })), ctx)); },
  *graveToLibrary(st, ctx) { for (const p of this.playersOf(st.who, ctx)) { const g = [...this.player(p).graveyard]; if (g.length) yield* this.moveAll(g.map(id => ({ id, to: 'library', where: 'shuffle', silent: true }))); this.log(`${this.player(p).name} shuffles their graveyard into their library.`); } },
  *wheel(st, ctx) {
    const ps = this.playersOf(st.who, ctx), had = ps.map(p => this.player(p).hand.length), all = ps.flatMap(p => this.player(p).hand); for (const [i, p] of ps.entries()) if (had[i]) this.log(`${this.player(p).name} discards their hand (${had[i]}).`);
    if (all.length) yield* this.moveAll(all.map(id => ({ id, to: 'graveyard', cause: 'discard', silent: true }))); for (const [i, p] of ps.entries()) yield* this.draw(p, st.greatest ? Math.max(0, ...had) : st.n ?? had[i]);
  },
  *bothDraw(st, ctx) { const n = this.num(st.n, ctx), ps = new Set([ctx.you, ...this.playersOf(st.who, ctx)]); for (const p of this.order()) if (ps.has(p)) yield* this.draw(p, n); },
  /** A copy of an ability on the stack (707.10): same choices, and its new controller may choose new targets. */
  *copyAbility(st, ctx) {
    const o = this.obj(this.objsOf(st.what, ctx)[0]), you = ctx.you; if (o?.kind !== 'ability' || o.zone !== 'stack') return;
    const id = this.s.nextId++, c = this.s.objs[id] = { ...o, id, controller: you, owner: you, targets: o.targets?.map(t => [...t]), ctx: { ...o.ctx, you, map: { ...o.ctx?.map } }, ts: this.s.ts++, counters: {}, key: undefined, ch: { ...o.ch, id, controller: you } };
    this.s.zones.stack.push(id); this.dirty(); this.log(`${this.player(you).name} copies ${o.name}'s ability.`); const eff = o.effect || o.ability.effect;
    if (o.targets?.flat().length && eff?.targets?.length && (yield* this.yes(you, `Choose new targets for the copy?`))) { const t = yield* this.pickTargets(you, eff, c, {}); if (t) { c.targets = t.targets; c.division = t.division; } } this.targetedEvents(c);
  },
  *commanderToHand(st, ctx) { const l = this.s.zones.command.filter(i => this.obj(i).commander && this.obj(i).owner === ctx.you); if (!l.length) return; const r = yield* this.choose(ctx.you, 'commander', 'Put which commander into your hand?', l.map(i => this.opt(i))); yield* this.moveAll(r.map(id => ({ id, to: 'hand' }))); },
  *noCast(st, ctx) { const l = this.playersOf(st.who, ctx); if (l.length) { this.s.rulesFor.push({ q: 'noCast', players: l, filter: st.filter, you: ctx.you, source: ctx.self, name: ctx.src?.name || 'An effect', until: 'eot' }); this.dirty(); } },
  *lookHand(st, ctx) { for (const p of this.playersOf(st.who, ctx)) { ctx.that = p; const h = this.player(p).hand.map(i => this.name(i)).join(', ') || 'an empty hand'; this.log(`${this.player(ctx.you).name} looks at ${this.player(p).name}'s hand.`, { secret: ctx.you, secretText: `${this.player(p).name} has ${h}.` }); } },
  *lookTop1(st, ctx) { for (const p of this.playersOf(st.who, ctx)) { const t = this.player(p).library[0]; if (t != null) this.log(`${this.player(ctx.you).name} looks at the top card of ${this.player(p).name}'s library.`, { secret: ctx.you, secretText: `The top card of ${this.player(p).name}'s library is ${this.name(t)}.` }); } },
  *protection(st, ctx) { const l = this.live(st.what, ctx), [c] = yield* this.choose(ctx.you, 'color', 'Protection from which colour?', COLORS); if (l.length) this.addFx(ctx.you, ctx.self, l, [{ layer: 6, add: keyword(`protection from ${NAMES[c]}`) }], 'eot'); },
  *loseKw(st, ctx) { const l = this.live(st.what, ctx); if (l.length) this.addFx(ctx.you, ctx.self, l, st.kw.map(k => ({ layer: 6, lose: k })), 'eot'); },
  *eitherToken(st, ctx) { const [k] = yield* this.choose(ctx.you, 'token', 'Create which token?', [{ key: 'a', label: st.a.def.name }, { key: 'b', label: st.b.def.name }]); ctx.it = yield* this.makeTokens(ctx.you, st[k].def, 1); },
  /** A creature deals damage equal to its power. If it's gone, nothing happens (608.2b). */
  *bite(st, ctx) {
    const id = this.objsOf(st.source, ctx)[0], c = st.source.ref === 'it' ? this.ch(id) || this.s.lki[ctx.it?.[0]] : this.ch(id); if (!c || st.source.ref === 'target' && this.obj(id)?.zone !== 'battlefield') return;
    const hits = []; for (const r of st.to) { for (const p of this.playersOf(r, ctx)) hits.push({ source: c, to: pk(p), n: c.power ?? 0 }); if (!['players', 'opponents', 'you', 'defending', 'controllerOf', 'ownerOf', 'thatPlayer'].includes(r.ref)) for (const k of this.objsOf(r, ctx)) if (!(r.notSource && k === id)) hits.push({ source: c, to: k, n: c.power ?? 0 }); } yield* this.damage(hits);
  },
  *distribute(st, ctx) { yield* this.addCounters((ctx.targets[st.i] || []).filter(k => this.obj(k)?.zone === 'battlefield').map(k => ({ to: k, kind: st.kind, n: ctx.division?.[k] || 0 })), { by: ctx.you }); },
  *woundAgain(st, ctx) { yield* this.loseLife(this.opponents(ctx.you).map(p => ({ player: p, n: this.didThis(p, 'lifeLost') }))); },
  *sacGreatest(st, ctx) {
    const all = []; for (const p of this.opponents(ctx.you)) { const l = this.permanents(st.filter, ctx).filter(c => c.controller === p), top = Math.max(...l.map(c => c[st.stat] ?? 0)), o = l.filter(c => (c[st.stat] ?? 0) === top); if (o.length) all.push(...(yield* this.choose(p, 'sacrifice', 'Sacrifice one', o.map(c => this.opt(c.id))))); }
    if (all.length) { this.log(`${all.map(i => this.name(i)).join(', ')} ${all.length > 1 ? 'are' : 'is'} sacrificed.`); yield* this.moveAll(all.map(id => ({ id, to: 'graveyard', cause: 'sacrifice' }))); }
  },
  *unearth(st, ctx) {
    if (this.obj(ctx.self)?.zone !== 'graveyard') return; const m = yield* this.moveAll([{ id: ctx.self, to: 'battlefield', controller: ctx.you }], ctx), n = m[ctx.self], o = this.obj(n); if (o?.zone !== 'battlefield') return;
    o.exileOnLeave = true; this.addFx(ctx.you, n, [n], [{ layer: 6, add: keyword('haste') }], null);
    this.s.delayed.push({ at: 'end', made: `${this.s.turn}/${this.s.step}`, controller: ctx.you, source: n, name: o.def.name, ch: this.ch(n), ability: { text: 'At the beginning of the next end step, exile it.', effect: { targets: [], steps: [{ do: 'exile', what: { ref: 'it' } }] } }, ctx: { you: ctx.you, self: n, it: [n], map: {} } });
  },
  *embalm(st, ctx) { const d = this.obj(ctx.stackId)?.srcDef; if (d) yield* this.makeTokens(ctx.you, exceptDef(d, { addSubs: ['Zombie'], colors: [st.big ? 'B' : 'W'], noCost: true, pt: st.big ? [4, 4] : undefined }), 1); },

  // ---------- spells: overload, and paying with creatures, artifacts or the graveyard ----------
  /** Overload changes each "target" into "each" (702.96). Null when the effect isn't that simple. */
  overloaded(effect) {
    if (!effect || effect.modes || !effect.targets.length || effect.targets.some(t => !t.filter || t.player || t.any || t.max !== 1 || !['battlefield', 'stack'].includes(t.zone))) return null;
    const f = v => Array.isArray(v) ? v.map(f) : !v || typeof v !== 'object' ? v : v.ref === 'target' ? { ref: 'each', filter: { ...effect.targets[v.i].filter, other: effect.targets[v.i].filter.other }, zone: effect.targets[v.i].zone } : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'token' ? x : f(x)]));
    return { targets: [], steps: f(effect.steps) };
  },
  helpKinds(def) { return ['convoke', 'improvise', 'delve'].filter(k => def.abilities.some(a => a.kind === 'keyword' && a.k === k)); },
  helpers(p, kind) { return kind === 'delve' ? [...this.player(p).graveyard] : [...this.field().values()].filter(c => c.controller === p && !c.tapped && c.types.includes(kind === 'convoke' ? 'creature' : 'artifact')).map(c => c.id); },
  /** The cost that's left after these help, or null when one of them would pay for nothing. */
  helped(need, kind, ids) {
    let generic = need.generic; const pips = [...need.pips]; if (kind !== 'convoke') return ids.length <= generic ? { ...need, generic: generic - ids.length } : null;
    const list = ids.map(i => this.ch(i).colors), match = new Map(); // a creature pays for a coloured symbol of its own colour, or for generic mana
    const tryIt = (i, seen) => { for (let k = 0; k < pips.length; k++) if (!seen.has(k) && pips[k].some(c => list[i].includes(c))) { seen.add(k); if (!match.has(k) || tryIt(match.get(k), seen)) { match.set(k, i); return true; } } return false; };
    list.forEach((_, i) => tryIt(i, new Set())); const left = ids.length - match.size; return left <= generic ? { ...need, pips: pips.filter((_, k) => !match.has(k)), generic: generic - left } : null;
  },
  /** Could this be paid with help? Those that make no mana themselves help first. */
  affordableWith(p, need, kinds) {
    if (this.affordable(p, need, null, !!kinds.length)) return true; if (!kinds.length) return false;
    const [kind, ...more] = kinds, src = new Set(this.manaSources(p).map(x => x.key)), l = this.helpers(p, kind).sort((a, b) => src.has(a) - src.has(b)), use = []; const busy = this._busy; let ok = false;
    for (const id of l) { const n = this.helped(need, kind, [...use, id]); if (!n) continue; use.push(id); this._busy = new Set([...(busy || []), ...(kind === 'delve' ? [] : use)]); if (this.affordableWith(p, n, more)) { ok = true; break; } }
    this._busy = busy; return ok || this.affordableWith(p, need, more);
  },
  *payHelp(p, need, def, name) {
    for (const [k, kind] of this.helpKinds(def).entries()) {
      const l = this.helpers(p, kind); if (!l.length || !(need.generic || kind === 'convoke' && need.pips.length)) continue;
      const rest = this.helpKinds(def).slice(k + 1), busy = this._busy, fits = ids => { const n = this.helped(need, kind, ids); if (!n) return 'They would pay for more than the cost.'; this._busy = new Set([...(busy || []), ...(kind === 'delve' ? [] : ids)]); const ok = this.affordableWith(p, n, rest) || this.oddSources(p).length; this._busy = busy; return ok ? null : 'The rest of the cost can\'t be paid.'; };
      const r = yield* this.choose(p, 'help', `${name}: ${kind === 'delve' ? 'exile which cards from your graveyard' : `tap which ${kind === 'convoke' ? 'creatures' : 'artifacts'}`} to help pay (${cap(kind)})?`, l.map(i => this.opt(i)), { min: 0, max: Math.min(l.length, need.generic + (kind === 'convoke' ? need.pips.length : 0)), always: true, cancel: true, check: ks => fits(ks.map(Number)) });
      if (!r) return null; need = this.helped(need, kind, r); if (!need) return null; if (!r.length) continue; if (kind === 'delve') yield* this.moveAll(r.map(id => ({ id, to: 'exile' }))); else this.tapAll(r);
    }
    return need;
  },
  /** An activation cost after the effects that make it cheaper. */
  cheaper(p, c, a) {
    let n = 0, least = 0; if (!a.cost?.mana) return a.cost?.mana; for (const [v, r] of this.ruleAbilities('abilityCost')) if ((r.who === 'any' || v.controller === p) && (r.equip ? a.equip : matches(r.filter, c, { you: v.controller, self: v.id }))) { n += r.n; least = Math.max(least, r.least || 0); }
    if (a.less && (!a.less.cond || this.cond(a.less.cond, { you: p, self: c.id }))) n += a.less.n * this.num(a.less.each, { you: p, self: c.id });
    if (!n) return a.cost.mana; const all = symbols(a.cost.mana), rest = all.filter(y => !/^\d+$/.test(y)), g = all.filter(y => /^\d+$/.test(y)).reduce((x, y) => x + +y, 0), left = Math.max(0, g - n, rest.length ? 0 : Math.min(g, least)); return (left || !rest.length ? `{${left}}` : '') + rest.map(y => `{${y}}`).join('');
  },
  /** Why this player may not cast this right now, because of "can't cast" effects. */
  castBan(p, def, o, from) {
    const v = this.offChar(o, def, p);
    for (const [c, r] of this.ruleAbilities('noCast')) { if (r.players ? !r.players.includes(p) : r.who === 'opp' ? c.controller === p : r.who === 'you' && c.controller !== p) continue; if (r.during === 'yours' && this.s.active !== c.controller || r.notHand && from === 'hand') continue; if (matches({ ...r.filter, spell: undefined }, v, { you: c.controller, self: c.id })) return `${c.name}: you can't cast that now.`; }
    for (const [c, r] of this.ruleAbilities('oneOf')) if (matches({ ...r.filter, spell: undefined }, v, {}) && (this.s.did[p]?.castList || []).some(x => matches({ ...r.filter, spell: undefined }, x, {}))) return `${c.name}: only one such spell each turn.`;
    return null;
  },
  fromTop(p, o, def) { if (o.zone !== 'library' || this.player(p).library[0] !== o.id) return false; for (const [c, r] of this.ruleAbilities('fromTop')) if (c.controller === p && (def.types.includes('land') ? r.lands : r.filter && matches({ ...r.filter, spell: undefined }, this.offChar(o, def, p), { you: p, self: c.id, chosenType: this.obj(c.id)?.chosen?.type }))) return true; return false; },
  /** Colours that lands could make right now (106.7). */
  couldMake(p, whose, colors) {
    if (this._could) return []; this._could = true; const all = new Set();
    try { for (const c of this.field().values()) if (c.types.includes('land') && (whose === 'you' ? c.controller === p : c.controller !== p)) for (const a of c.abilities) if (a.mana && a.effect) for (const st of a.effect.steps) if (st.do === 'mana') for (const m of this.manaOptions(c.controller, st, { you: c.controller, self: c.id })) m.forEach(x => all.add(x)); } finally { this._could = false; }
    return ['W', 'U', 'B', 'R', 'G', 'C'].filter(x => all.has(x) && !(colors && x === 'C')).map(x => [x]);
  },

  // ---------- amounts and conditions ----------
  moreNum(a, ctx, field) {
    const you = ctx.you, among = f => [...field.values()].filter(v => matches(f, v, this.fctx({ ...ctx, field: undefined, selfPower: 0 }))), me = this.player(you);
    if (a.total) return among(a.among).reduce((n, v) => n + (v[a.total] ?? 0), 0);
    if (a.tally) { const t = ctx.tally || {}; return a.tally === 'gone' ? (t.gone || []).filter(c => matches(a.filter, c, { you, self: null })).length : t[a.tally] || 0; }
    if (a.result) return ctx.result || 0;
    if (a.did) return this.didThis(a.of || you, a.did);
    if (a.alive) return this.alive().length;
    if (a.colorsAmong) return new Set(among(a.colorsAmong).flatMap(v => v.colors)).size;
    if (a.identity) return new Set(Object.values(this.s.objs).filter(o => o.commander && o.owner === you).flatMap(o => [...(o.def.identity || '')]).filter(c => 'WUBRG'.includes(c))).size;
    if (a.kicks) return ctx.kicked ?? this.obj(ctx.self)?.kicked ?? 0;
    if (a.namesAmong) return new Set(among(a.namesAmong).map(v => v.name).filter(Boolean)).size;
    if (a.sameName) { const n = {}; for (const v of among(a.sameName)) if (v.name) n[v.name] = (n[v.name] || 0) + 1; return Math.max(0, ...Object.values(n)); }
    if (a.typesInGraves === 'you') { const t = new Set(); for (const id of me.graveyard) this.plain(id).types.forEach(x => t.add(x)); return t.size; }
    return null;
  },
  moreCond(c, ctx, field) {
    const you = ctx.you, me = this.player(you), self = this.obj(ctx.self);
    switch (c.c) {
      case 'num': { const a = this.num(c.a, ctx); return c.op === '=' ? a === c.n : c.op === '>=' ? a >= c.n : a <= c.n; }
      case 'myTurns': return this.s.active === you && me.turnsTaken <= c.n;
      case 'oppDid': return this.opponents(you).some(i => this.didThis(i, c.what) >= c.n);
      case 'commander': return [...field.values()].some(v => v.commander && v.controller === you && (!c.own || v.owner === you));
      case 'mainPhase': return /^main/.test(this.s.step) && this.s.active === you;
      case 'lifeOver': return me.life >= (this.config.players?.[you]?.life ?? this.startLife) + c.n;
      case 'oppPoison': return this.opponents(you).some(i => this.player(i).poison >= c.n);
      case 'castFrom': return !!self?.wasCast && self.castFrom === c.zone;
      case 'and': return c.list.every(x => this.cond(x, ctx));
      case 'level': { const l = self?.level || 1; return c.up ? l >= c.n : l === c.n; }
      case 'blessed': return !!me.blessed;
      case 'greatestMine': { const l = [...field.values()].filter(v => matches(c.filter, v, { you })), top = Math.max(...l.map(v => v[c.stat] ?? 0)); return l.some(v => v.controller === you && (v[c.stat] ?? 0) === top); }
    }
    return false;
  },
};
void isPlayer;
