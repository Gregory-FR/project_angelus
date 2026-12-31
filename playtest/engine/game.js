// The referee. Runs a game as one long procedure that stops whenever a player must decide something.
// Same decks + same seed + same answers = the same game, so every game can be replayed.
import { deepSteps } from './deep.js';
import { matches, parseFilter } from './filter.js';
import { offDef, makeDefs, manaValue, symbols, tokenDef, parseText, cap } from './oracle.js';
import { computeField, offField } from './layers.js';
import { readCost, payFrom, plan, showCost } from './mana.js';
import { manySteps } from './many.js';
import { moreSteps } from './moresteps.js';
import { effectMethods } from './effects.js';
import { castMethods } from './cast.js';
import { combatMethods } from './combat.js';
import { manualMethods } from './manual.js';
import { triggerMethods } from './triggers.js';
import { specialMethods } from './special.js';
import { faceDownMethods } from './facedown.js';

const SHARED = new Set(['def', 'srcDef', 'defs', 'ability', 'effect', 'ch', 'lki', 'src', 'trig', 'token', 'steps', 'mods', 'filter', 'card', 'sacrificed', 'castList', 'gone']);
function clone(v, k) {
  if (v === null || typeof v !== 'object' || SHARED.has(k) && k !== 'token') return v;
  if (Array.isArray(v)) return v.map(x => clone(x));
  if (v instanceof Set) return new Set(v);
  const r = {}; for (const key in v) r[key] = clone(v[key], key); return r;
}
export const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k);
export const pk = i => 'p' + i;
export const STEP_NAMES = { untap: 'Untap', upkeep: 'Upkeep', draw: 'Draw', main1: 'First main', beginCombat: 'Beginning of combat', attackers: 'Declare attackers', blockers: 'Declare blockers', firstDamage: 'First strike damage', damage: 'Combat damage', endCombat: 'End of combat', main2: 'Second main', end: 'End step', cleanup: 'Cleanup' };

export class Game {
  /**
   * players: [{name, deck: [card], commanders: [card], life?}]
   * options: {seed, first, mulligans (default true), shuffle (default true), setup(game) - arrange a board before the first turn}
   */
  constructor({ players, seed = 1, format = 'constructed', first, mulligans = true, shuffle = true, setup, startStep }) {
    this.config = { mulligans, shuffle, format, first, startStep };
    this.setup = setup; this.record = []; this.rev = 0; this._field = null; this.listeners = [];
    const life = this.startLife = format === 'commander' ? 40 : 20;
    this.s = {
      players: players.map((p, i) => ({ i, name: p.name, life: p.life ?? life, poison: 0, energy: 0, mana: [], tied: [], library: [], hand: [], graveyard: [], landPlays: 0, extraLands: 0, turnStart: -1, cmdDamage: {}, cmdCasts: {}, lost: false, drewEmpty: false, turnsTaken: 0 })),
      objs: {}, zones: { battlefield: [], exile: [], stack: [], command: [] }, lki: {}, gone: {}, moved: {},
      fx: [], rulesFor: [], linked: {}, pend: [], delayed: [], until: [], shields: {}, turn: 0, active: 0, step: null, ts: 1, nextId: 1, nextCard: 1, rng: seed >>> 0 || 1,
      did: {}, log: [], extraTurns: [], turnControl: [], extraPhases: [], combat: null, monarch: null, over: null, fog: false, priority: null, passes: 0, stateTriggered: {}, onceUsed: {}, searching: null,
    };
    this.decks = players;
    players.forEach((p, i) => {
      for (const c of p.deck || []) this.newCard(c, i, 'library');
      for (const c of p.commanders || []) this.s.objs[this.newCard(c, i, 'command')].commander = true;
    });
    this.run = this.main();
    this.advance();
  }

  // ---------- small helpers ----------
  dirty() { this.rev++; this._cache = null; }
  field() { if (this._computing) return this._field; if (!this._cache) { this._computing = true; try { this._cache = computeField(this); } finally { this._computing = false; } this._field = this._cache; } return this._cache; } // questions asked while computing see the work so far
  obj(id) { return this.s.objs[id]; }
  player(i) { return this.s.players[i]; }
  /** Current characteristics; last known ones if it has left. */
  ch(id) {
    const o = this.s.objs[id];
    if (!o) return this.s.lki[id];
    if (o.kind === 'ability') return o.ch;
    if (o.zone === 'battlefield') return this.field().get(id) || this.s.lki[id];
    return offField(this, o);
  }
  /** The same, but follows a card that moved from a zone where nothing was remembered about it, such as a graveyard. */
  chNow(id) { return this.ch(id) || (this.s.moved[id] != null ? this.chNow(this.s.moved[id]) : undefined); }
  has(id, k) { return !!this.ch(id)?.keywords.has(k); }
  alive() { return this.s.players.filter(p => !p.lost).map(p => p.i); }
  /** Players in turn order, starting with the active player (101.4). */
  order(from = this.s.active) { const n = this.s.players.length; return Array.from({ length: n }, (_, k) => (from + k) % n).filter(i => !this.s.players[i].lost); }
  opponents(i) { return this.order(i).filter(j => j !== i); }
  next(i) { const n = this.s.players.length; for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (!this.s.players[j].lost) return j; } return i; }
  name(k) { return isPlayer(k) ? this.player(+k.slice(1)).name : this.ch(k)?.name || this.obj(k)?.name || (this.obj(k)?.doors ? 'a Room with both doors locked' : 'a face-down card'); }
  /** Does it have this name? A split card away from the stack has two (709.4b). */
  named(id, n) { const c = this.ch(id); return !!c && (c.name === n || !!c.names?.includes(n)); }
  permanents(filter, ctx) { return [...this.field().values()].filter(c => !filter || matches(filter, c, this.fctx(ctx))); }
  fctx(ctx = {}) { return { ...ctx, selfPower: ctx.selfPower ?? (ctx.self != null ? this.ch(ctx.self)?.power : 0), selfToughness: ctx.selfToughness ?? (ctx.self != null && ctx.selfPower === undefined ? this.ch(ctx.self)?.toughness : 0), chosenType: this.obj(ctx.self)?.chosen?.type, chosenColor: this.obj(ctx.self)?.chosen?.color }; }
  random() { let t = (this.s.rng += 0x6D2B79F5) | 0; this.s.rng >>>= 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  shuffleList(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }
  log(text, extra = {}) { const e = { n: this.s.log.length, text, turn: this.s.turn, step: this.s.step, ...extra }; this.s.log.push(e); this.listeners.forEach(f => f(e)); }
  count(who, what, n = 1) { const d = this.s.did[who] ||= {}; return d[what] = (d[what] || 0) + n; }
  didThis(who, what) { return this.s.did[who]?.[what] || 0; }
  snapshot() { return clone(this.s); }
  /** Goes back to a snapshot. Players and state keep their identity, because the running procedure still points at them. */
  restore(snap) {
    const c = clone(snap), players = this.s.players;
    c.players.forEach((p, i) => { for (const k of Object.keys(players[i])) if (!(k in p)) delete players[i][k]; Object.assign(players[i], p); });
    c.players = players; for (const k of Object.keys(this.s)) if (!(k in c)) delete this.s[k];
    Object.assign(this.s, c); this.dirty();
  }

  newCard(card, owner, zone) {
    const defs = makeDefs(card);
    return this.make({ cardId: this.s.nextCard++, defs, def: defs[0], owner, controller: owner }, zone);
  }
  make(o, zone, where = 'bottom') {
    const id = this.s.nextId++;
    this.s.objs[id] = { id, kind: 'card', zone, counters: {}, tapped: false, damage: 0, ts: this.s.ts++, ...o };
    if (zone === 'battlefield') { this.s.objs[id].since = this.s.ts++; this.s.objs[id].controller0 = o.controller; }
    const list = this.zoneList(zone, o.owner); where === 'top' ? list.unshift(id) : list.push(id);
    this.dirty(); return id;
  }
  zoneList(zone, owner) { return ['library', 'hand', 'graveyard'].includes(zone) ? this.player(owner)[zone] : this.s.zones[zone]; }
  /** Control changed hands: it's "new" for summoning sickness and leaves combat (506.4). */
  noteControl(id, who) { const o = this.obj(id); if (o.controller0 === who) return; if (this.s.combat) this.s.combat.gone[id] = o.controller0; o.controller0 = who; o.since = this.s.ts++; o.attacking = null; o.blocking = null; o.band = null; }

  // ---------- asking players ----------
  /** The only place where the game waits. `d` may be a function so that it can be rebuilt after a manual change. */
  *ask(d) {
    for (;;) {
      const q = typeof d === 'function' ? d() : d;
      if (!q) return null;
      const by = this.decider(q.player); if (by !== q.player) q.by = by; // somebody else decides for them this turn (722.5)
      this.decision = q;
      const a = yield q;
      if (a && a.manual) {
        try { yield* this.manualOp(a.manual, q); } catch (e) { if (!e.rule) throw e; this.error = e.message; }
        if (q.kind === 'priority') return { again: true };
        if (q.options && typeof d !== 'function') { // cards that were moved away can't be chosen any more
          q.options = q.options.filter(o => o.id == null || this.obj(o.id)); if (!q.options.length && q.min > 0) return { pick: [] };
          q.min = Math.min(q.min ?? 0, q.options.length); q.max = Math.min(q.max ?? 0, q.options.length);
        }
        continue;
      }
      const bad = this.checkAnswer(q, a || {});
      if (bad) { this.error = bad; continue; }
      return a;
    }
  }
  checkAnswer(q, a) {
    if (a.cancel) return q.cancel ? null : 'This choice can\'t be cancelled.';
    if (q.kind === 'priority' || q.kind === 'pay') return a.auto && q.kind === 'pay' ? (q.auto ? null : 'There isn\'t enough mana.') : q.actions.some(x => x.key === a.do) ? null : (q.kind === 'priority' && this.whyNot(q.player, a.do)) || 'That isn\'t possible now.';
    if (q.kind === 'choose') {
      const p = a.pick; if (!Array.isArray(p)) return 'Pick from the list.';
      if (p.some(k => !q.options.some(o => String(o.key) === String(k)))) return 'That isn\'t one of the choices.';
      if (new Set(p.map(String)).size !== p.length) return 'Pick each one only once.';
      if (p.length < q.min || p.length > q.max) return `Pick ${q.min === q.max ? q.min : `${q.min} to ${q.max}`}.`;
      return q.check?.(p) || null;
    }
    if (q.kind === 'number') return Number.isInteger(a.n) && a.n >= q.min && a.n <= q.max ? null : `Choose a number from ${q.min} to ${q.max}.`;
    if (q.kind === 'split') { const v = Object.values(a.split || {}); if (v.some(n => !Number.isInteger(n) || n < 0) || v.reduce((x, y) => x + y, 0) !== q.total) return `Divide exactly ${q.total}.`; if (Object.keys(a.split).some(k => !q.options.some(o => String(o.key) === k))) return 'That isn\'t one of the choices.'; return q.check?.(a.split) || null; }
    if (q.kind === 'name') { const n = String(a.name || '').trim(); if (!n) return 'Name a card.'; a.name = q.suggest.find(x => x.toLowerCase() === n.toLowerCase()) || n; return null; }
    if (q.kind === 'attack') return this.checkAttack(q, a.attacks || {});
    if (q.kind === 'block') return this.checkBlock(q, a.blocks || {});
    if (q.kind === 'byHand') return a.done ? null : 'Do it by hand, then say it is done.';
    return null;
  }
  *choose(player, what, title, options, { min = 1, max = 1, ...more } = {}) {
    max = Math.min(max, options.length); min = Math.min(min, max);
    if (!max) return [];
    if (min === max && options.length === min && !more.ordered && !more.always) return options.map(o => o.key);
    const a = yield* this.ask({ kind: 'choose', what, player, title, options, min, max, ...more });
    if (a.cancel) return null;
    return a.pick.map(k => options.find(o => String(o.key) === String(k)).key);
  }
  *yes(player, title, more = {}) { const r = yield* this.choose(player, 'may', title, [{ key: 'yes', label: 'Yes' }, { key: 'no', label: 'No' }], { always: true, ...more }); return r[0] === 'yes'; }
  opt(k) { return isPlayer(k) ? { key: k, player: +k.slice(1), label: this.name(k) } : { key: k, id: k, label: this.name(k) }; }

  /** Gives the next answer. Throws when it isn't allowed; the game is then unchanged. */
  answer(a) {
    if (this.s.over && !a.manual) throw new Error('The game is over.');
    this.error = null;
    const r = this.advance(a);
    if (this.error) { const e = new Error(this.error); this.error = null; throw e; }
    this.record.push(JSON.parse(JSON.stringify(a)));
    return r;
  }
  advance(a) { const r = this.run.next(a); if (r.done) this.decision = null; return this.decision; }

  // ---------- the whole game ----------
  *main() {
    const s = this.s, n = s.players.length;
    if (this.config.shuffle) for (const p of s.players) this.shuffleList(p.library);
    s.active = this.config.first ?? Math.floor(this.random() * n);
    if (this.setup) { this.setup(this); this.dirty(); }
    if (this.config.mulligans) yield* this.mulligans();
    this.log(`${s.players[s.active].name} goes first.`);
    for (const i of this.order()) { // opening hands, once round the table (103.6)
      const l = s.players[i].hand.filter(id => this.obj(id).def.abilities.some(a => a.q === 'openingHand')); if (!l.length) continue;
      const r = yield* this.choose(i, 'opening', `${s.players[i].name}: begin the game with these on the battlefield?`, l.map(k => this.opt(k)), { min: 0, max: l.length, always: true }); if (r.length) yield* this.moveAll(r.map(id => ({ id, to: 'battlefield', controller: i })));
    }
    let start = this.config.startStep || null, last = s.active; // whose normal turn it was last: extra turns don't change the order (500.7)
    while (!this.s.over) {
      yield* this.turn(start); start = null;
      if (this.s.over) break;
      this.endControl(this.s.active); let extra; do extra = this.s.extraTurns.pop(); while (extra !== undefined && this.s.players[extra].lost);
      this.s.active = extra ?? (last = this.next(last));
    }
    for (const id of [...s.zones.battlefield, ...s.zones.stack]) this.revealDown(this.obj(id)); // 708.9
    this.log(this.s.over.text, { big: true });
  }
  *mulligans() { // 103.5, all decisions first, then together
    const s = this.s, taken = s.players.map(() => 0); let still = this.order();
    for (const i of still) this.rawDraw(i, 7);
    const free = s.players.length > 2 || this.config.format === 'commander' && s.players.length > 2 ? 1 : 0;
    while (still.length) {
      const again = [];
      for (const i of still) { if (taken[i] - free >= 7) continue; const r = yield* this.choose(i, 'mulligan', `${s.players[i].name}: keep this hand?${taken[i] ? ` (mulligans taken: ${taken[i]})` : ''}`, [{ key: 'keep', label: 'Keep' }, { key: 'mulligan', label: 'Mulligan' }], { always: true, cards: [...s.players[i].hand] }); if (r[0] === 'mulligan') again.push(i); }
      for (const i of again) { const p = s.players[i]; taken[i]++; for (const id of [...p.hand]) this.relocate(id, 'library'); this.shuffleList(p.library); this.rawDraw(i, 7); this.log(`${p.name} takes a mulligan.`); }
      for (const i of still) if (!again.includes(i)) {
        const down = Math.max(0, taken[i] - free);
        if (down) { const r = yield* this.choose(i, 'bottom', `Put ${down} on the bottom of your library`, s.players[i].hand.map(k => this.opt(k)), { min: down, max: down, ordered: true }); for (const id of r) this.relocate(id, 'library'); }
      }
      still = again;
    }
  }
  rawDraw(i, n) { for (let k = 0; k < n && this.player(i).library.length; k++) this.relocate(this.player(i).library[0], 'hand'); }
  /** Moves a card without any event. A new object each time (400.7). Returns the new id. */
  relocate(id, zone, { where = 'bottom', controller, ...more } = {}) {
    const o = this.obj(id); if (!o) return null;
    if (o.zone === 'battlefield' || o.zone === 'stack') { const was = this.ch(id); if (o.zone === 'battlefield') was.copied = this.copyDef(id); this.s.lki[id] = was; if (o.zone === 'stack') this.s.gone[id] = o; if (!more.faceDown) this.revealDown(o); }
    const list = this.zoneList(o.zone, o.owner), at = list.indexOf(id); if (at >= 0) list.splice(at, 1);
    delete this.s.objs[id];
    const keepFace = zone === 'stack' || zone === 'battlefield' ? o.def : null;
    const base = { cardId: o.cardId, defs: o.defs, def: keepFace && o.copied == null ? keepFace : o.defs ? o.defs[0] : o.def, owner: o.owner, controller: controller ?? o.owner, commander: o.commander, token: o.token, ...more };
    if (zone === 'battlefield' && !more.faceDown && base.def?.subtypes.includes('Room') && base.defs?.length > 1) { base.doors = base.defs.map(() => false); if (o.zone === 'stack') base.doors[base.def.face] = true; }
    const nid = this.make(base, zone, where);
    this.s.moved[id] = nid; return nid;
  }

  // ---------- turn ----------
  *turn(startStep) {
    const s = this.s, me = s.active, p = s.players[me];
    s.turn++; p.turnsTaken++; s.did = {}; s.gone = {}; s.onceUsed = {}; s.fog = false; p.turnStart = s.ts++; p.landPlays = 0; p.extraLands = 0; s.extraPhases = []; this.startControl(me);
    this.dirty();
    this.log(`Turn ${s.turn}: ${p.name}`, { big: true, player: me });
    let phases = ['untap', 'upkeep', 'draw', 'main1', 'combat', 'main2', 'end', 'cleanup'];
    if (startStep) phases = phases.slice(phases.indexOf(startStep));
    for (let k = 0; k < phases.length; k++) {
      if (this.s.over) return;
      const name = phases[k];
      if (name === 'combat') yield* this.combat(); else yield* this.step(name);
      if (this.s.players[me].lost && name !== 'cleanup') { /* the turn goes on without them (800.4) */ }
      if (this.s.extraPhases.length && ['main1', 'combat', 'main2'].includes(name)) { const x = this.s.extraPhases.shift(); phases.splice(k + 1, 0, ...x); }
      if (phases.length > 200) return;
    }
  }
  *step(name) {
    const s = this.s, me = s.active, p = s.players[me];
    s.step = name; this.dirty();
    if (name === 'untap') {
      this.phasingStep(me);
      const list = [], mine = [...this.field().values()].filter(c => c.controller === me), held = new Set(mine.map(c => c.id).filter(i => this.obj(i).stunned)); for (const i of held) this.obj(i).stunned = false; // only this untap step, tapped or not
      for (const c of mine) if (c.tapped) {
        const o = this.obj(c.id);
        if (held.has(c.id)) continue;
        if (c.counters.stun > 0) { o.counters.stun--; continue; }
        if (c.rules.some(r => /untap during/.test(r.rule))) continue;
        if (c.abilities.some(a => a.q === 'mayNotUntap') && !(yield* this.yes(me, `Untap ${c.name}?`))) continue;
        list.push(c.id);
      }
      for (const [c, r] of this.ruleAbilities('untapOthers')) if (c.controller !== me) for (const v of r.self ? [this.ch(c.id)] : this.permanents(r.filter, { you: c.controller, self: c.id })) if (v.tapped && !list.includes(v.id)) list.push(v.id);
      this.untapAll(list); this.expire('yourTurn', me);
      return; // nobody gets priority (502.4)
    }
    if (name === 'draw' && !this.playerRule('skipDraw', me) && !(s.turn === 1 && s.players.length === 2 && !this.config.startStep)) yield* this.draw(me, 1);
    if (name === 'main1') for (const c of [...this.field().values()]) if (c.controller === me && c.subtypes.includes('Saga')) yield* this.addCounters([{ to: c.id, kind: 'lore', n: 1 }], { turn: true });
    if (name === 'cleanup') { yield* this.cleanup(); return; }
    this.stepTriggers(name);
    yield* this.priority();
    this.emptyMana();
  }
  *cleanup() {
    const s = this.s, me = s.active, p = s.players[me];
    for (;;) {
      if (!p.lost && !this.playerRule('noMaxHand', me) && p.hand.length > 7) { const n = p.hand.length - 7, r = yield* this.choose(me, 'discard', `Discard down to seven: choose ${n}`, p.hand.map(k => this.opt(k)), { min: n, max: n }); yield* this.discard(me, r); }
      for (const id of s.zones.battlefield) { this.obj(id).damage = 0; this.obj(id).deathtouched = false; this.obj(id).regen = 0; this.obj(id).damagedBy = null; }
      this.expire('eot'); this.dirty();
      const again = (yield* this.settle());
      if (!again || s.over) break;
      yield* this.priority(); this.emptyMana(); // 514.3a
    }
    this.emptyMana();
  }
  expire(until, who) {
    const s = this.s;
    s.fx = s.fx.filter(f => !(f.until === until && (who === undefined || f.you === who))); s.rulesFor = s.rulesFor.filter(f => !(f.until === until && (who === undefined || f.you === who)));
    if (until === 'eot') s.objsRules = null;
    this.dirty();
  }
  emptyMana() { for (const p of this.s.players) { p.mana = []; p.tied = p.tied.filter(m => m.keep && this.s.step !== 'cleanup'); } }
  untapAll(ids) { const ev = []; for (const id of ids) { const o = this.obj(id); if (o?.tapped) { o.tapped = false; ev.push({ type: 'untapped', id }); } } this.dirty(); this.fire(ev); }
  tapAll(ids) { const ev = []; for (const id of ids) { const o = this.obj(id); if (o && !o.tapped) { o.tapped = true; ev.push({ type: 'tapped', id }); } } this.dirty(); this.fire(ev); }
  /** Every ability that sets a rule for players: on the battlefield and from emblems. Gives [characteristics, ability]. */
  *ruleAbilities(q) {
    for (const c of this.field().values()) for (const a of c.abilities) if (a.kind === 'playerRule' && a.q === q && (!a.cond || this.cond(a.cond, { you: c.controller, self: c.id }))) yield [c, a];
    for (const id of this.s.zones.command) { const o = this.obj(id); if (o.emblem) for (const a of o.def.abilities) if (a.kind === 'playerRule' && a.q === q) yield [{ id, name: o.def.name, controller: o.controller }, a]; if (o.commander) for (const a of o.def.abilities) if (a.kind === 'playerRule' && a.q === q && a.cond?.c === 'eminence') yield [this.ch(id), a]; }
    for (const r of this.s.rulesFor) if (r.q === q) yield [{ id: r.source, name: r.name, controller: r.you }, r];
  }
  playerRule(q, who) {
    let n = 0;
    for (const [c, a] of this.ruleAbilities(q)) { const w = a.who || 'you'; if (w === 'any' || w === 'you' && c.controller === who || w === 'opp' && c.controller !== who) n += a.n || 1; }
    return n;
  }

  // ---------- priority (117) ----------
  *priority() {
    const s = this.s; let who = this.order()[0], passes = 0;
    for (;;) {
      yield* this.settle();
      if (this.s.over) return;
      if (this.s.players[who].lost) { who = this.next(who); passes = 0; }
      this.s.priority = who; this.s.passes = passes;
      const a = yield* this.ask(() => ({ kind: 'priority', player: who, title: this.s.zones.stack.length ? `Respond to ${this.name(this.s.zones.stack.at(-1))}, or pass` : 'Play something, or pass', actions: this.actions(who) }));
      if (a.again) { passes = 0; continue; }
      if (a.do === 'pass') {
        passes++; who = this.next(who);
        if (passes >= this.alive().length) {
          this.s.priority = null;
          if (!this.s.zones.stack.length) return;
          yield* this.resolveTop(); who = this.order()[0]; passes = 0;
        }
      } else if (a.do === 'concede') { this.lose(who, 'concedes'); yield* this.settle(); if (this.s.over) return; who = this.order()[0]; passes = 0; }
      else { const ok = yield* this.perform(who, a.do, a); if (ok) passes = 0; }
    }
  }
  /** Before anyone gets priority: state-based actions, then waiting triggers, until nothing happens (117.5). */
  *settle() {
    let any = false;
    for (let guard = 0; guard < 1000; guard++) {
      if (this.s.over) return any;
      this.tidyPrepared(); if (yield* this.stateActions()) { any = true; continue; }
      for (const c of this.field().values()) if (c.keywords.has('ascend') && !this.player(c.controller).blessed && this.permanents(null).filter(v => v.controller === c.controller).length >= 10) { this.player(c.controller).blessed = true; this.log(`${this.player(c.controller).name} gets the city's blessing.`, { rule: '702.131' }); this.dirty(); any = true; }
      this.checkStateTriggers();
      if (this.s.pend.length) { yield* this.stackTriggers(); any = true; continue; }
      return any;
    }
    this.s.over = { text: 'The game is a draw: a loop that nothing can stop (104.4b).' };
    return any;
  }

  // ---------- state-based actions (704) ----------
  *stateActions() {
    const s = this.s, die = [], destroy = [], losers = [], cancel = [], sac = [];
    yield* this.returnHome();
    const over = f => f.until === 'source' && !(this.field().has(f.source) && (!f.held || this.ch(f.source).controller === f.you)); if (s.fx.some(over)) { s.fx = s.fx.filter(f => !over(f)); this.dirty(); } // such a duration ends once and doesn't start again
    for (const p of s.players) if (!p.lost) {
      const drewEmpty = p.drewEmpty; p.drewEmpty = false; // only since the last check
      if (this.playerRule('cantLose', p.i)) continue;
      if (p.life <= 0 && !this.playerRule('zeroLifeOk', p.i)) losers.push([p.i, 'has 0 or less life']);
      else if (p.poison >= 10) losers.push([p.i, 'has ten or more poison counters']);
      else if (drewEmpty) losers.push([p.i, 'drew from an empty library']);
      else for (const [c, n] of Object.entries(p.cmdDamage)) if (n >= 21) { losers.push([p.i, 'took 21 or more damage from one commander']); break; }
    }
    const leave = () => { for (const [i, why] of losers) this.lose(i, why, true); this.checkOver(); return true; }; // everything below happens together with it (704.3)
    if (losers.length && this.alive().length - losers.length < 2) return leave();
    // cards that stopped being tokens' homes
    for (const id of Object.keys(s.objs)) { const o = s.objs[id]; if (o.token && o.zone !== 'battlefield' && o.zone !== 'stack') { const l = this.zoneList(o.zone, o.owner), k = l.indexOf(+id); if (k >= 0) l.splice(k, 1); delete s.objs[id]; this.dirty(); } }
    const f = this.field(); let changed = false;
    for (const c of f.values()) {
      const o = this.obj(c.id);
      if (c.types.includes('creature')) {
        if (c.toughness <= 0) die.push(c.id);
        else if (!c.keywords.has('indestructible') && (o.damage >= c.toughness || o.deathtouched)) destroy.push(c.id);
      }
      o.deathtouched = false; // only since the last check (704.5h)
      if (c.types.includes('planeswalker') && !(c.counters.loyalty > 0)) die.push(c.id);
      if (c.types.includes('battle') && !(c.counters.defense > 0)) die.push(c.id);
      const isAura = c.subtypes.includes('Aura');
      if (isAura && !this.legalAttach(c.id, o.attachedTo)) { if (o.def.bestowBase) { o.def = o.def.bestowBase; o.attachedTo = null; o.ts = s.ts++; changed = true; this.log(`${c.name} stops being an Aura and is a creature again.`, { rule: '702.103f' }); } else die.push(c.id); }
      if (!isAura && o.attachedTo != null) { const t = f.get(o.attachedTo); if (!t || !t.types.includes('creature') || c.types.includes('creature') || this.protectedFrom(t, c)) { o.attachedTo = null; changed = true; } }
      const plus = c.counters['+1/+1'] || 0, minus = c.counters['-1/-1'] || 0;
      if (plus > 0 && minus > 0) cancel.push([c.id, Math.min(plus, minus)]);
      if (c.subtypes.includes('Saga')) {
        const last = Math.max(0, ...c.abilities.filter(a => a.trig?.chapters).flatMap(a => a.trig.chapters));
        const waiting = [...s.zones.stack, ...s.pend.map(p => p)].some(x => (typeof x === 'object' ? x : this.obj(x))?.source === c.id);
        if (last && (c.counters.lore || 0) >= last && !waiting && !c.rules.some(r => r.rule === "can't be sacrificed")) sac.push(c.id);
      }
    }
    for (const c of this.field().values()) if (c.ringBearer != null && c.ringBearer !== c.controller) { this.obj(c.id).ringBearer = undefined; this.dirty(); } // 701.54a: over once somebody else controls it
    // legend rule
    const names = new Map();
    for (const c of f.values()) if (c.supertypes.includes('Legendary') && c.name && this.obj(c.id) && !this.playerRule('noLegendRule', c.controller)) { const k = c.controller + '/' + c.name; names.set(k, [...(names.get(k) || []), c.id]); }
    for (const ids of names.values()) if (ids.length > 1) { const [keep] = yield* this.choose(this.ch(ids[0]).controller, 'legend', `Legend rule: keep which ${this.name(ids[0])}?`, ids.map(i => this.opt(i))); die.push(...ids.filter(i => i !== keep)); }
    const worlds = [...f.values()].filter(c => c.supertypes.includes('World')); // 704.5k: only the newest one stays
    if (worlds.length > 1) { const age = c => this.obj(c.id).ts, top = Math.max(...worlds.map(age)); die.push(...worlds.filter(c => age(c) < top).map(c => c.id)); this.log('A newer world enchantment replaces the old one.', { rule: '704.5k' }); }
    if (changed) this.dirty();
    const really = [];
    for (const id of new Set(destroy)) if (!die.includes(id)) { if (this.umbra(id) || this.regenerates(id)) changed = true; else really.push(id); }
    const all = [...new Set([...die, ...really, ...sac])];
    if (all.length) yield* this.moveAll(all.map(id => ({ id, to: 'graveyard', cause: sac.includes(id) ? 'sacrifice' : 'sba' })));
    for (const [id, n] of cancel) { const o = this.obj(id); if (o) { o.counters['+1/+1'] -= n; o.counters['-1/-1'] -= n; this.dirty(); changed = true; } }
    if (this._umbra?.length) { const l = this._umbra; this._umbra = null; yield* this.moveAll(l.filter(i => this.obj(i)).map(id => ({ id, to: 'graveyard' }))); changed = true; }
    if (losers.length) return leave();
    if (all.length) return true;
    // commanders may go home (903.9a)
    for (const o of Object.values(s.objs)) if (o.commander && ['graveyard', 'exile'].includes(o.zone) && !o.askedHome) {
      o.askedHome = true;
      if (yield* this.yes(o.owner, `Move ${o.def.name} to the command zone?`, { cards: [o.id] })) { this.relocate(o.id, 'command'); this.log(`${o.def.name} goes back to the command zone.`, { rule: '903.9a' }); }
      return true;
    }
    return changed;
  }
  /** What steps in when an effect destroys something: a shield counter (122.1c) or regeneration (701.19). State-based actions know only the second. */
  *saved(id, noRegen) {
    const o = this.obj(id), regen = o.regen > 0 && !noRegen;
    if (o.counters.shield > 0 && !(regen && (yield* this.choose(this.ch(id).controller, 'replacement', `${this.name(id)} would be destroyed`, [{ key: 'shield', label: 'Remove a shield counter' }, { key: 'regen', label: 'Regenerate' }]))[0] === 'regen')) { o.counters.shield--; this.dirty(); this.log(`A shield counter saves ${this.name(id)}.`, { rule: '122.1c' }); return true; }
    if (this.umbra(id)) return true;
    return regen && this.regenerates(id);
  }
  /** Umbra armor (702.89): works for destruction of any kind, state-based actions too. */
  umbra(id) {
    const o = this.obj(id);
    const u = [...this.field().values()].find(c => this.obj(c.id).attachedTo === id && c.abilities.some(a => a.kind === 'umbra') && !this._umbra?.includes(c.id)); if (u) { o.damage = 0; o.deathtouched = false; (this._umbra ||= []).push(u.id); this.dirty(); this.log(`${u.name} is destroyed instead of ${this.name(id)}.`, { rule: '702.89' }); return true; }
    return false;
  }
  regenerates(id) {
    const o = this.obj(id);
    if (o.regen > 0) { o.regen--; o.damage = 0; o.deathtouched = false; o.attacking = null; o.blocking = null; o.band = null; if (!o.tapped) this.tapAll([id]); this.dirty(); this.log(`${this.name(id)} regenerates.`); return true; }
    return false;
  }
  lose(i, why, quiet) {
    const p = this.player(i); if (p.lost) return; if (why !== 'concedes' && this.playerRule('cantLose', i)) { this.log(`${p.name} can't lose the game.`, { rule: '104.3f' }); return; } p.lost = true; this.log(`${p.name} loses the game: ${why}.`, { big: true });
    this.fire([{ type: 'playerLost', player: i }]);
    const s = this.s, before = this.field(), out = []; // 800.4a
    s.fx = s.fx.filter(f => !f.mods.some(m => m.control === i || m.control === 'you' && f.you === i));
    for (const o of Object.values(s.objs)) if (o.owner === i) this.revealDown(o); for (const x of s.players) if (x.controlledBy === i) delete x.controlledBy; s.turnControl = s.turnControl.filter(x => x.by !== i && x.player !== i);
    for (const o of Object.values(s.objs)) if (o.owner === i || o.kind === 'ability' && o.controller === i) { const l = this.zoneList(o.zone, o.owner ?? i), k = l.indexOf(o.id); if (k >= 0) l.splice(k, 1); if (before.has(o.id)) { s.lki[o.id] = before.get(o.id); out.push([o.id, null]); } delete s.objs[o.id]; }
    this.dirty();
    for (const id of [...[...this.field().values()].filter(c => c.controller === i).map(c => c.id), ...s.zones.stack.filter(k => this.obj(k).controller === i)]) { const to = this.relocate(id, 'exile'); if (before.has(id)) out.push([id, to]); }
    s.pend = s.pend.filter(t => t.controller !== i); s.delayed = s.delayed.filter(t => t.controller !== i);
    this.fire(out.flatMap(([id, newId]) => { const e = { id, newId, ch: before.get(id), from: 'battlefield', to: newId ? 'exile' : null }; return [{ type: 'leaves', ...e }, ...(newId ? [{ type: 'exiled', ...e }] : [])]; }), before);
    if (s.monarch === i) s.monarch = this.alive().includes(s.active) ? s.active : this.next(i);
    if (!quiet) this.checkOver();
  }
  win(i) {
    if (this.playerRule('cantWin', i)) { this.log(`${this.player(i).name} can't win the game.`); return; }
    this.s.over = { winner: i, text: `${this.player(i).name} wins the game.` };
  }
  checkOver() { const a = this.alive(); if (this.s.over) return; if (this.s.players.length > 1 && a.length === 1) this.s.over = { winner: a[0], text: `${this.player(a[0]).name} wins the game.` }; else if (!a.length) this.s.over = { text: this.s.players.length > 1 ? 'The game is a draw.' : 'The game is over.' }; }

  // ---------- protection, targets ----------
  protectedFrom(t, src) {
    for (const a of t.abilities) if (a.kind === 'keyword' && a.k.startsWith('protection from')) {
      if (a.prot === 'everything') return true;
      if (a.prot && src && matches(a.prot, src, { you: t.controller })) return true;
      const cs = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
      for (const [n, c] of Object.entries(cs)) if (a.k.includes(n) && src?.colors.includes(c)) return true;
      if (/from (?:all|each) color/.test(a.k) && src?.colors.length) return true;
      const m = a.k.match(/from (artifacts|creatures|enchantments|instants|sorceries|planeswalkers|lands)/); if (m && src?.types.includes({ sorceries: 'sorcery' }[m[1]] || m[1].slice(0, -1))) return true;
    }
    return false;
  }
  canTarget(k, by, src) { // by: player, src: characteristics of the source
    if (isPlayer(k)) return !this.player(+k.slice(1)).lost && !this.playerRule('playerProtected', +k.slice(1)) && (+k.slice(1) === by || !this.playerRule('playerHexproof', +k.slice(1))) && !this.playerRule('playerShroud', +k.slice(1));
    const c = this.ch(k); if (!c) return false; const o = this.obj(k);
    if (o?.zone !== 'battlefield') return true;
    if (c.keywords.has('shroud')) return false;
    if (c.controller !== by && (c.keywords.has('hexproof') || c.rules.some(r => /target of spells or abilities your opponents/.test(r.rule)))) return false;
    if (c.controller !== by) for (const kw of c.keywords) if (kw.startsWith('hexproof from ')) { const col = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[kw.slice(14)]; if (src?.colors.includes(col)) return false; }
    return !this.protectedFrom(c, src);
  }
  legalAttach(aura, to) {
    if (to == null) return false;
    const a = this.ch(aura), en = a.abilities.find(x => x.kind === 'enchant') || this.obj(aura).def.abilities.find(x => x.kind === 'enchant');
    if (a.types.includes('creature')) return false;
    const me = this.obj(aura); if (me.animates != null) { if (me.animates !== to) return false; } else if (en?.grave) return this.obj(to)?.zone === 'graveyard';
    if (isPlayer(to)) return !!en?.player && !this.player(+to.slice(1)).lost;
    const t = this.field().get(to); if (!t) return false;
    if (en?.filter && me.animates == null && !matches(en.filter, t, { you: a.controller, self: aura })) return false;
    return !this.protectedFrom(t, a);
  }

  // ---------- numbers and conditions ----------
  num(a, ctx = {}) {
    if (typeof a === 'number') return a; if (a == null) return 0;
    const field = ctx.field || this.field();
    const more = this.moreNum(a, ctx, field) ?? this.manyNum(a, ctx) ?? this.deepNum(a, ctx); if (more != null) return more;
    if (a.x) return ctx.x ?? this.obj(ctx.self)?.x ?? 0;
    if (a.event) return ctx.n ?? 0;
    if (a.times !== undefined) return a.times * this.num(a.of, ctx);
    if (a.plus !== undefined) return a.plus + this.num(a.of, ctx);
    if (a.count) { const c = this.fctx({ ...ctx, field: undefined, selfPower: 0 }); let n = 0; for (const v of field.values()) if (matches(a.count, v, c)) n++; return n; }
    if (a.counters) { const id = a.on.ref === 'self' ? ctx.self : ctx.it?.[0] ?? (a.on.orSelf ? ctx.self : undefined); const has = this.obj(id)?.counters || this.s.lki[id]?.counters || {}; return a.counters === '*' ? Object.values(has).reduce((x, y) => x + y, 0) : has[a.counters] || 0; }
    if (a.hand) return this.player(a.hand === 'you' ? ctx.you : ctx.that ?? ctx.you).hand.length;
    if (a.countGrave) { const c = { you: ctx.you, self: ctx.self }; return this.s.players.filter(p => a.whose === 'all' || p.i === ctx.you).reduce((n, p) => n + p.graveyard.filter(id => matches(a.countGrave, { ...this.plain(id) }, c)).length, 0); }
    if (a.opponents) return this.opponents(ctx.you).length;
    if (a.minus !== undefined) return -this.num(a.minus, ctx);
    if (a.life) return this.player(ctx.you).life;
    if (a.typesInGraves) { const t = new Set(); for (const p of this.s.players) if (a.whose !== 'you' || p.i === ctx.you) for (const id of p.graveyard) this.plain(id).types.forEach(x => t.add(x)); return t.size; }
    if (a.blocking) return this.obj(ctx.self)?.blocking?.length || 0;
    if (a.sum !== undefined) return a.sum.reduce((n, x) => n + this.num(x, ctx), 0);
    if (a.stat) { const c = a.of.ref === 'self' ? (this.obj(ctx.self)?.zone === 'battlefield' ? this.ch(ctx.self) : ctx.src || this.ch(ctx.self)) : a.of.ref === 'sacrificed' ? ctx.sacrificed : this.chNow(this.itOf(a.of, ctx)[0]); return c?.[a.stat] ?? 0; }
    if (a.greatest) return Math.max(0, ...[...field.values()].filter(v => matches(a.among, v, this.fctx({ ...ctx, selfPower: 0 }))).map(v => v[a.greatest] ?? 0));
    if (a.devotion) return [...field.values()].filter(v => v.controller === ctx.you).reduce((n, v) => n + symbols(v.cost).filter(y => y.split('/').some(k => [].concat(a.devotion).includes(k))).length, 0);
    if (a.halfLife) return Math.ceil(this.player(ctx.who ?? ctx.you).life / 2);
    if (a.storm) return ctx.stormCount ?? 0;
    if (a.diedThisTurn) return this.didThis('all', 'creatureDied');
    return 0;
  }
  /** Characteristics without computing the layers (for cards in graveyards, while the layers are being worked out). */
  plain(id) { const o = this.obj(id), d = offDef(o); return { id, name: d.name, names: d.names, types: d.types, subtypes: d.subtypes, supertypes: d.supertypes, colors: d.colors, keywords: new Set(d.abilities.filter(a => a.kind === 'keyword').map(a => a.k)), mv: manaValue(d.cost), power: d.power, toughness: d.toughness, owner: o.owner, controller: o.owner, counters: {}, token: o.token }; }
  cond(c, ctx) {
    if (!c) return true;
    const field = ctx.field || this.field(), self = this.obj(ctx.self), lki = ctx.src || this.s.lki[ctx.self], cmp = (a, op, b) => op === '>=' ? a >= b : a <= b;
    const had = () => { const k = (ctx.it?.length && this.s.lki[ctx.it[0]] || lki)?.counters || {}; return c.kind === '*' ? Object.values(k).some(n => n > 0) : k[c.kind] > 0; };
    switch (c.c) {
      case 'hadNoCounter': return !had();
      case 'hadCounter': return had();
      case 'notMark': return !self?.marks?.[c.mark];
      case 'kicked': return !!(ctx.kicked ?? self?.kicked);
      case 'wasCast': return (!!self?.wasCast && (!c.hand || self.castFrom === 'hand')) !== !!c.not;
      case 'oppLife': return this.opponents(ctx.you).some(i => cmp(this.player(i).life, c.op, c.n));
      case 'inGraveyard': return self?.zone === 'graveyard';
      case 'escaped': return !!(self?.escaped ?? lki?.escaped) !== !!c.not;
      case 'evoked': return !!self?.evoked;
      case 'echoDue': return !!self && !self.marks?.echo;
      case 'yourTurn': return (this.s.active === ctx.you) !== !!c.not;
      case 'step': return this.s.step === c.step && this.s.active === ctx.you;
      case 'count': { const f = this.fctx({ ...ctx, field: undefined, selfPower: 0 }); let n = 0; for (const v of field.values()) if (matches(c.filter, v, f)) n++; return cmp(n, c.op, c.n); }
      case 'oppMore': { const k = i => [...field.values()].filter(v => v.controller === i && matches(c.filter, v, { you: i })).length, mine = k(ctx.you); return this.opponents(ctx.you).some(i => k(i) > mine); }
      case 'life': return cmp(this.player(ctx.you).life, c.op, c.n);
      case 'hand': return cmp(this.player(ctx.you).hand.length, c.op, c.n);
      case 'grave': return this.player(ctx.you).graveyard.filter(id => !c.filter || matches(c.filter, this.plain(id), { you: ctx.you })).length >= c.n;
      case 'evolve': { const a = this.ch(ctx.it?.[0]), b = this.ch(ctx.self); return !!a && !!b && (a.power > b.power || a.toughness > b.toughness); }
      case 'did': return c.what === 'creatureDied' ? this.didThis('all', c.what) > 0 : c.what === 'oppLostLife' ? this.opponents(ctx.you).some(i => this.didThis(i, 'lostLife')) : this.didThis(ctx.you, c.what) > 0;
      case 'self': { const v = field.get(ctx.self); return !!v && matches(c.filter, v, { you: ctx.you, self: null }); }
      case 'it': { const v = this.chNow(ctx.it?.[0]); return !!v && matches(c.filter, v, { you: ctx.you, self: ctx.self }); }
      case 'attached': { const v = field.get(self?.attachedTo); return !!v && matches(c.filter, v, { you: ctx.you, self: ctx.self }); }
      case 'monarch': return this.s.monarch === ctx.you;
      case 'noMonarch': return this.s.monarch == null;
      case 'eminence': return ['command', 'battlefield'].includes(self?.zone);
      case 'noCounter': return !!self && !(self.counters[c.kind] > 0);
    }
    return this.deepCond(c, ctx) ?? this.moreCond(c, ctx, field);
  }
}
Object.assign(Game.prototype, triggerMethods, effectMethods, castMethods, combatMethods, manualMethods, moreSteps, manySteps, deepSteps, specialMethods, faceDownMethods);
export { readCost, payFrom, plan, showCost, tokenDef, parseText, parseFilter, cap, matches };
