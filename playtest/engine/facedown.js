// Face-down cards (708), the other special actions (116.2), who may see what, and controlling another player's turn (722).
import { readCost } from './mana.js';
import { downDef } from './down.js';
import { offDef, roomDef } from './oracle.js';
const SPELL_ONLY = d => d.types.includes('instant') || d.types.includes('sorcery');
const HOW = { foretell: { cost: () => ({ mana: '{2}' }), flag: 'foretold', rule: '702.143a' }, plot: { cost: a => a.plot, flag: 'plotted', rule: '702.170a' } };

export const faceDownMethods = {
  // ---------- who may see what ----------
  /** The player who makes this player's choices at the moment (722.1). */
  decider(p) { const c = this.s.players[p]?.controlledBy; return c != null && !this.s.players[c].lost ? c : p; },
  /** May this player know which card this is? A face-down permanent or spell: only who controls it (708.5). */
  canLook(p, id) {
    const o = this.obj(id); if (!o || o.kind === 'ability') return true;
    const sees = q => q === p || this.decider(q) === p; // who controls a player sees what that player sees (722.4)
    if (o.zone === 'library') return false; if (o.zone === 'hand') return sees(o.owner);
    if (!o.faceDown) return true;
    return this.s.players.some(q => sees(q.i) && (o.zone === 'exile' ? !!o.lookers?.includes(q.i) : (this.ch(id)?.controller ?? o.controller) === q.i));
  },
  /** The printed side a player may see: null for somebody else's face-down card; both halves of a split card or a Room. */
  shown(p, id) { const o = this.obj(id); return !o || o.kind === 'ability' ? null : o.faceDown ? this.canLook(p, id) ? o.def : null : o.doors ? roomDef(o.roomDefs || o.defs, o.doors.map(() => true)) : offDef(o); },
  /** The name a player may know; the others hear "a face-down card". */
  nameFor(p, id) { const o = this.obj(id); return o?.faceDown && this.canLook(p, id) ? o.def.name : this.name(id); },
  /** Everything one player may know, and nothing else: what a page or a program playing for that player should be given. */
  seenBy(p) {
    const s = this.s, card = id => {
      const o = this.obj(id); if (!o) return null; if (['hand', 'library'].includes(o.zone) && !this.canLook(p, id)) return { hidden: true };
      const c = this.ch(id), known = this.canLook(p, id); return { id, name: this.name(id), really: o.faceDown && known ? o.def.name : undefined, faceDown: !!o.faceDown || undefined, cost: c?.cost, types: c?.types, subtypes: c?.subtypes, colors: c?.colors, power: c?.power, toughness: c?.toughness, keywords: c?.keywords && [...c.keywords], text: o.kind === 'ability' ? o.ability.text : o.faceDown ? downDef(o.down).text : o.def?.text, controller: c?.controller ?? o.controller, owner: o.owner, tapped: !!o.tapped, damage: o.damage, counters: { ...o.counters }, attachedTo: o.attachedTo ?? undefined, attacking: o.attacking ?? undefined, blocking: o.blocking ?? undefined, targets: o.targets };
    };
    const q = this.decision, mine = q && this.decider(q.player) === p;
    return {
      you: p, turn: s.turn, step: s.step, active: s.active, over: s.over?.text || null, monarch: s.monarch,
      players: s.players.map(x => ({ i: x.i, name: x.name, life: x.life, poison: x.poison, energy: x.energy, mana: [...x.mana, ...x.tied.map(m => m.c)], lost: x.lost, controlledBy: x.controlledBy ?? undefined, library: x.library.length, hand: x.hand.map(card), graveyard: x.graveyard.map(card) })),
      battlefield: [...this.field().keys()].map(card), stack: s.zones.stack.map(card), exile: s.zones.exile.map(card), command: s.zones.command.map(card),
      log: s.log.map(e => e.secret !== undefined && this.decider(e.secret) === p ? e.secretText : e.text),
      question: !q ? null : mine ? { ...q, check: undefined } : { player: q.player, waiting: true },
    };
  },
  /** Leaving the battlefield or the stack, leaving the game and the end of the game all show the card (708.9). */
  revealDown(o) { if (o.faceDown && o.kind === 'card' && !o.isCopy && ['battlefield', 'stack'].includes(o.zone)) this.log(`The face-down card was ${o.def.name}.`, { rule: '708.9', id: o.id }); },

  // ---------- turning over ----------
  /** What a face-down permanent would be if it were face up: effects that take its morph ability away count (702.37e). */
  underneath(id) {
    const o = this.obj(id), had = this._cache, f = this._field; if (!o?.faceDown || o.zone !== 'battlefield' || o.phased) return null;
    o.faceDown = false; this._cache = null; const c = this.field().get(id); o.faceDown = true; this._cache = had; this._field = f; if (!had) this.dirty(); return c;
  },
  /** The ways a player may turn it face up: its morph or disguise cost, and for manifested and cloaked creature cards their mana cost. */
  upWays(id) {
    const o = this.obj(id), u = this.underneath(id); if (!u || SPELL_ONLY(o.def)) return [];
    const l = u.abilities.filter(a => a.kind === 'morph').map(a => ({ how: a.how, cost: a.cost, text: a.text }));
    if (['manifest', 'cloak'].includes(o.down) && o.def.types.includes('creature') && u.cost) l.push({ how: 'mana', cost: { mana: u.cost }, text: u.cost }); // 701.40b asks about the card, also when it wouldn't be a creature now
    return l;
  },
  showCostOf(w) { return w.how === 'mana' ? w.cost.mana : w.cost?.mana && Object.keys(w.cost).length === 1 ? w.cost.mana : w.text; },
  whyNotUp(p, id, k = 0) {
    const o = this.obj(id), c = o && this.ch(id); if (o?.zone !== 'battlefield' || !o.faceDown) return 'It isn\'t face down on the battlefield.';
    if (c.controller !== p) return 'Only its controller can turn it face up (702.37e).';
    const w = this.upWays(id)[k]; if (!w) return 'This one can\'t be turned face up: it has no morph or disguise cost now, and it isn\'t a manifested creature card (701.40b).';
    if (!w.cost) return `I don't know how to pay for this one: ${w.text} Do it by hand.`;
    const why = this.whyNotPayOther(p, id, w.cost); if (why) return why;
    return !w.cost.mana || this.affordable(p, readCost(w.cost.mana, 0)) ? null : `Not enough mana: ${w.cost.mana}.`;
  },
  *turnUpFor(p, id, k) { // a special action: no stack, nobody can respond (116.2b)
    const why = this.whyNotUp(p, id, k); if (why) { this.error = why; return false; }
    const w = this.upWays(id)[k], o = this.obj(id), undo = this.snapshot(), real = o.def.name, back = () => { this.restore(undo); return false; }; let x = 0;
    if (/\{X\}/.test(w.cost.mana || '') && w.how !== 'mana') { let max = 0; while (max < 200 && this.affordable(p, readCost(w.cost.mana, max + 1), null, true)) max++; const r = yield* this.ask({ kind: 'number', what: 'x', player: p, title: `${real}: choose X`, min: 0, max, cancel: true }); if (r.cancel) return back(); x = r.n; }
    if (w.cost.mana && !(yield* this.payMana(p, readCost(w.cost.mana, x), `Turn ${real} face up`, { cancel: true }))) return back();
    if (!(yield* this.payOther(p, id, w.cost, {}))) return back();
    const n = this.obj(id); if (n?.zone !== 'battlefield') return true; // it was used up to pay
    if (x) n.x = x; yield* this.turnUp(id, { by: p, mega: w.how === 'megamorph' }); return true;
  },
  *turnUp(id, { by, mega } = {}) {
    const o = this.obj(id); if (o?.zone !== 'battlefield' || !o.faceDown) return;
    if (SPELL_ONLY(o.def)) { this.log(`The face-down card is ${o.def.name}. It isn't a permanent card, so it stays face down.`, { rule: '701.40g' }); return; }
    o.faceDown = false; o.down = null; o.ts = this.s.ts++; this.dirty(); this.log(`${by != null ? this.player(by).name + ' turns' : 'Turned'} ${o.def.name} face up.`, { rule: '708.8', id, player: by });
    const list = []; if (mega) list.push({ to: id, kind: '+1/+1', n: 1 });
    for (const a of this.ch(id).abilities) if (a.kind === 'turnUp') list.push({ to: id, ...a.counters }); // "as", so before anything can happen (708.11)
    if (list.length) yield* this.addCounters(list, { by });
    this.fire([{ type: 'faceUp', id, ch: this.ch(id) }]);
  },
  turnDown(id) {
    const o = this.obj(id); if (o?.zone !== 'battlefield' || o.faceDown) return; if (o.defs?.length > 1 && /transform|modal_dfc|meld/.test(o.def.layout || '')) { this.log(`${this.name(id)} is double-faced, so it can't be turned face down.`, { rule: '712.16' }); return; }
    this.log(`${this.name(id)} is turned face down.`); o.faceDown = true; o.down = 'turned'; o.ts = this.s.ts++; this.dirty();
  },
  /** Cards go onto the battlefield face down (701.40, 701.58). Returns the new objects. */
  *manifest(p, ids, how) {
    if (!ids.length) return []; const names = ids.map(i => this.obj(i).def.name), out = [];
    for (const id of ids) { this.log(`${this.player(p).name} ${how}s a card.`, { secret: p, secretText: `${this.player(p).name} ${how}s ${names[out.length]}.` }); const m = yield* this.moveAll([{ id, to: 'battlefield', controller: p, faceDown: true, down: how, silent: true }]); out.push(...Object.values(m)); } // one at a time (701.40e)
    return out;
  },
  *manifestTop(p, n, how, dread) {
    const lib = this.player(p).library; if (!dread) return yield* this.manifest(p, lib.slice(0, n), how);
    const two = lib.slice(0, 2); if (!two.length) return []; // 701.62a
    const r = two.length > 1 ? yield* this.choose(p, 'manifest', 'Manifest dread: which card goes onto the battlefield face down? The other goes to your graveyard.', two.map(i => this.opt(i)), { always: true, cards: two }) : two;
    const out = yield* this.manifest(p, r, how), rest = two.filter(i => !r.includes(i)); if (rest.length) yield* this.moveAll(rest.map(id => ({ id, to: 'graveyard' }))); return out;
  },

  // ---------- foretell and plot, opening the doors of a Room ----------
  whyNotAside(p, id, how) {
    const o = this.obj(id), a = o?.zone === 'hand' && o.owner === p && this.offDefs(o).flatMap(d => d.abilities).find(a => a.name === how); if (!a) return `It can't be ${HOW[how].flag}.`;
    if (this.s.active !== p) return `That's only possible during your own turn (${HOW[how].rule}).`; if (how === 'plot' && !this.sorceryTime(p)) return 'Plot a card in your main phase, with an empty stack (702.170a).';
    const c = HOW[how].cost(a); return !c ? `I don't know how to pay for this one: ${a.text}` : this.whyNotPayOther(p, id, c) || (this.affordable(p, readCost(c.mana, 0)) ? null : `Not enough mana: ${c.mana}.`);
  },
  offDefs(o) { return o.defs || [o.def]; },
  *aside(p, id, how) {
    const why = this.whyNotAside(p, id, how); if (why) { this.error = why; return false; }
    const real = this.name(id), me = this.player(p).name, c = HOW[how].cost(this.offDefs(this.obj(id)).flatMap(d => d.abilities).find(a => a.name === how)), undo = this.snapshot();
    if (!(yield* this.payMana(p, readCost(c.mana, 0), `${how === 'plot' ? 'Plot' : 'Foretell'} ${real}`, { cancel: true })) || !(yield* this.payOther(p, id, c, {}))) { this.restore(undo); return false; }
    const m = yield* this.moveAll([{ id, to: 'exile', faceDown: how === 'foretell', silent: true }]), o = this.obj(m[id]);
    if (o) { o[HOW[how].flag] = true; o.asideTurn = this.s.turn; if (how === 'foretell') o.lookers = [p]; } this.dirty();
    this.log(how === 'plot' ? `${me} plots ${real}.` : `${me} foretells a card.`, { player: p, ...(how === 'foretell' ? { secret: p, secretText: `${me} foretells ${real}.` } : {}) }); return true;
  },
  whyNotUnlock(p, id, k) {
    const o = this.obj(id), c = o && this.ch(id); if (!o?.doors) return 'That isn\'t a Room.'; if (c.controller !== p) return 'Only its controller can unlock it (709.5e).'; if (o.doors[k]) return 'That door is already unlocked.';
    if (!this.sorceryTime(p)) return 'Unlock a door in your main phase, with an empty stack (709.5e).'; const cost = (o.roomDefs || o.defs)[k].cost; return this.affordable(p, readCost(cost, 0)) ? null : `Not enough mana: ${cost}.`;
  },
  *unlock(p, id, k) {
    const why = this.whyNotUnlock(p, id, k); if (why) { this.error = why; return false; } const o = this.obj(id), d = (o.roomDefs || o.defs)[k], undo = this.snapshot();
    if (!(yield* this.payMana(p, readCost(d.cost, 0), `Unlock ${d.name}`, { cancel: true }))) { this.restore(undo); return false; }
    this.obj(id).doors[k] = true; this.dirty(); this.log(`${this.player(p).name} unlocks ${d.name}.`, { player: p, rule: '709.5e' }); this.fire([{ type: 'unlock', id, door: k, player: p, ch: this.ch(id) }]); return true;
  },
  /** All of these are special actions: they don't use the stack. */
  specialActions(p) {
    const out = [], add = (key, id, label, cost) => out.push({ key, type: 'activate', id, label, cost });
    for (const c of this.field().values()) if (c.controller === p) { const o = this.obj(c.id);
      if (o.faceDown) this.upWays(c.id).forEach((w, k) => { if (!this.whyNotUp(p, c.id, k)) add(`up:${c.id}:${k}`, c.id, `Turn ${o.def.name} face up`, this.showCostOf(w)); });
      if (o.doors) o.doors.forEach((_, k) => { if (!this.whyNotUnlock(p, c.id, k)) { const d = (o.roomDefs || o.defs)[k]; add(`door:${c.id}:${k}`, c.id, `Unlock ${d.name}`, d.cost); } });
    }
    for (const id of this.player(p).hand) for (const a of this.offDefs(this.obj(id)).flatMap(d => d.abilities)) if (HOW[a.name] && !this.whyNotAside(p, id, a.name)) add(`${a.name}:${id}`, id, `${a.name === 'plot' ? 'Plot' : 'Foretell'} ${this.name(id)}`, HOW[a.name].cost(a).mana);
    return out;
  },

  // ---------- another player's turn (722) ----------
  startControl(p) { const s = this.s, l = s.turnControl.filter(x => x.player === p); s.turnControl = s.turnControl.filter(x => x.player !== p); const last = l.findLast(x => !this.player(x.by).lost); if (!last) return; // the newest one wins (722.1a)
    this.player(p).controlledBy = last.by; if (last.extra) this.player(p).extraAfter = true; this.log(`${this.player(last.by).name} controls ${this.player(p).name} this turn: they make every choice, with ${this.player(p).name}'s cards and mana.`, { rule: '722.5', big: true }); },
  endControl(p) { const x = this.player(p); if (x.extraAfter) { this.s.extraTurns.push(p); this.log(`${x.name} will take an extra turn.`); } delete x.extraAfter; delete x.controlledBy; },
};
