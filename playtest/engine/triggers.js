// Notices what triggers when something happens (603), and puts it on the stack in the right order.
import { matches } from './filter.js';
import { downDef } from './down.js';
const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), num = k => +k.slice(1);
// These look back to just before the event (603.10)
const LOOK_BACK = new Set(['exploits', 'dies', 'leaves', 'exiled', 'sacrifice', 'leftGraveyard', 'playerLost']);
const who = (w, player, you) => w === 'any' || !w || (w === 'you' ? player === you : player !== you);

export const triggerMethods = {
  /**
   * events: things that just happened, all at the same time.
   * before: what the battlefield looked like just before (needed when something left).
   */
  fire(events, before) {
    if (!events.length) return;
    this.lastEvents = events;
    this.bookkeeping(events);
    const now = this.field(), batchSeen = new Set();
    const sources = [];
    for (const c of now.values()) sources.push({ c, now: true, before: before?.has(c.id) });
    if (before) for (const c of before.values()) if (!now.has(c.id)) sources.push({ c, now: false, before: true });
    // abilities that work from elsewhere
    for (const p of this.s.players) for (const id of [...p.graveyard, ...p.hand]) { const o = this.obj(id); if (o?.def.abilities.some(a => a.kind === 'triggered' && (a.zone === o.zone || a.trig?.on?.includes('toGraveyard') && a.trig.self || a.trig?.on?.includes('discard') && a.trig.self))) sources.push({ c: this.ch(id), now: true, before: false, away: o.zone }); }
    for (const id of this.s.zones.command) { const o = this.obj(id); if (o.emblem) sources.push({ c: this.ch(id), now: true, before: true }); else if (o.commander && o.def.abilities.some(a => a.eminence)) sources.push({ c: this.ch(id), now: true, before: true, away: 'command' }); }
    for (const id of this.s.zones.stack) { const o = this.obj(id); if (o.kind === 'card') sources.push({ c: this.ch(id), now: true, away: 'stack' }); }
    for (const e of events) for (const src of sources) {
      const old = LOOK_BACK.has(e.type);
      if (old ? !(src.before || src.away) : !src.now) continue;
      const c = old && before?.get(src.c.id) || src.c;
      for (const a of c.abilities) {
        if (a.kind !== 'triggered' || !a.trig) continue;
        if (src.away ? !(a.zone === src.away || a.eminence && src.away === 'command' || a.trig.self && ['toGraveyard', 'discard'].some(t => a.trig.on?.includes(t))) : a.zone) continue;
        for (const t of a.trig.any || [a.trig]) {
          const hit = this.triggerHit(t, e, c, before); if (!hit) continue;
          if (t.batch || t.s?.batch && !(hit.isSelf && !t.s.filter)) { const k = `${c.id}/${a.text}/${e.type}/${hit.perPlayer ?? ''}`; if (batchSeen.has(k)) { const p = this.s.pend.findLast(x => x.source === c.id && x.ability === a); if (p) { p.ctx.it = [...new Set([...p.ctx.it, ...hit.it])]; if (e.amount) p.ctx.n += e.amount; } continue; } batchSeen.add(k); }
          for (let k = t.eachOne ? e.amount : 1; k > 0; k--) this.addTrigger(a, c, hit, e, {}, old && before); // "a counter is put" happens once for each
        }
      }
    }
    // delayed triggers waiting for an event
    for (const d of [...this.s.delayed]) if (d.nextCast) { const e = events.find(e => e.type === 'cast' && e.player === d.controller && matches({ ...d.nextCast, spell: undefined }, e.ch, { you: d.controller })); if (e || d.turn !== this.s.turn) this.s.delayed.splice(this.s.delayed.indexOf(d), 1); if (e && d.turn === this.s.turn) this.s.pend.push({ ...d, nextCast: undefined, turn: undefined, cause: this.describe(e), ctx: { you: d.controller, self: d.source, src: d.ch, it: [e.id], map: {} } }); } // each promise waits by itself, so ten of them all meet the same spell (603.7)
    for (const d of [...this.s.delayed]) if (d.when && events.some(e => e.type === d.when.type && e.id === d.when.id)) { this.s.delayed.splice(this.s.delayed.indexOf(d), 1); this.s.pend.push({ ...d, at: undefined, when: undefined }); }
    // "until ... leaves the battlefield" ends at once, without the stack (610.3)
    for (const e of events) if (e.type === 'leaves') for (const u of this.s.until.filter(u => u.source === e.id)) { this.s.until.splice(this.s.until.indexOf(u), 1); this.returnNow ||= []; this.returnNow.push(...u.cards); }
  },
  addTrigger(a, c, hit, e, extra = {}, before) {
    const you = c.controller;
    if (this.s.players[you].lost) return;
    const ctx = { you, self: c.id, src: c, it: hit.it || [], map: hit.map || {}, that: hit.that, n: hit.n ?? 0, defending: hit.defending, attacked: hit.attacked, made: e?.made, x: this.obj(c.id)?.x, stormCount: e?.before, ...extra };
    if (a.cond && !this.cond(a.cond, ctx)) return; // 603.4, checked again on resolution
    if (a.limit) { const k = `${c.id}/${a.text}`; if (this.s.onceUsed[k]) return; this.s.onceUsed[k] = true; }
    let times = 1; if (e?.kinds) ctx.kinds = e.kinds;
    for (const [v, r] of this.ruleAbilities('doubleOf')) if (v.controller === you && (r.s.self ? v.id === c.id : r.s.attached ? this.obj(v.id)?.attachedTo === c.id : matches(r.s.filter, c, { you, self: v.id, chosenType: this.obj(v.id)?.chosen?.type }))) times++;
    for (const v of (before || this.field()).values()) for (const r of v.abilities) if (r.kind === 'playerRule' && r.q === 'double' && v.controller === you && e && e.type === r.on && e.ch && matches(r.filter, e.ch, { you, self: v.id }) && !hit.fromStack) times++;
    if (e?.type === 'enters') for (const v of this.field().values()) for (const r of v.abilities) if (r.q === 'noEnterTriggers' && !(r.foes && v.controller === you) && matches(r.filter, e.ch, { you: v.controller })) return;
    for (let k = 0; k < times; k++) this.s.pend.push({ controller: you, source: c.id, name: c.name, ability: a, ch: c, ctx, cause: hit.cause || this.describe(e), extra: k > 0 });
  },
  /** Does this trigger condition fit this event? Gives what "it", "that player" and "that much" mean. */
  triggerHit(t, e, c, before) {
    if (!t.on || !t.on.includes(e.type)) return null;
    const you = c.controller, ctx = { you, self: c.id, that: undefined, chosenType: this.obj(c.id)?.chosen?.type, selfPower: c.power };
    const subj = (id, ch) => {
      const s = t.s; if (!s) return { ok: true };
      if (s.self && id === c.id) return { ok: true, isSelf: true };
      if (s.attached) { const host = this.obj(c.id)?.attachedTo ?? this.s.lki[c.id]?.attachedTo ?? c.attachedTo; return { ok: host === id }; }
      return { ok: !!s.filter && !!ch && matches(s.filter, ch, ctx) };
    };
    const it = e.id != null ? { it: [e.id], map: e.newId ? { [e.id]: e.newId } : {} } : {};
    switch (e.type) {
      case 'enters': case 'dies': case 'leaves': case 'exiled': case 'tapped': case 'untapped': case 'faceUp': case 'transforms': case 'explores': {
        if (t.notDies && e.to === 'graveyard') return null; if (t.grave && (e.ch.owner === you) !== (t.grave === 'you')) return null;
        if (t.damagedBy) { const by = t.damagedBy === 'self' ? c.id : this.obj(c.id)?.attachedTo; if (!e.damagedBy?.includes(by)) return null; }
        const r = subj(e.id, e.ch || this.ch(e.id)); return r.ok ? { ...it, that: e.ch?.controller, isSelf: r.isSelf } : null;
      }
      case 'attacks': {
        const r = subj(e.id, e.ch); if (!r.ok) return null;
        if (t.alone && e.total !== 1 || t.firstThisTurn && e.nth !== 1) return null;
        if (t.mostLife && (!isPlayer(e.to) || this.alive().some(i => this.player(i).life > this.player(num(e.to)).life))) return null;
        if (t.others) { const o = e.all.filter(x => x !== e.id && (!t.greater || (this.ch(x)?.power ?? 0) > (e.ch.power ?? 0))); if (o.length < t.others) return null; }
        if (t.defender === 'you' && e.defending !== you || t.defender === 'opp' && e.defending === you) return null;
        return { ...it, that: e.defending, defending: e.defending, attacked: e.to, isSelf: r.isSelf };
      }
      case 'youAttack': return e.player === you && e.ids.filter(i => !t.filter || matches(t.filter, this.ch(i), ctx)).length >= t.n ? { it: e.ids, defending: e.defending } : null;
      case 'unblocked': { const r = subj(e.id, e.ch); return r.ok && (!t.player || isPlayer(this.obj(e.id)?.attacking)) ? { ...it, defending: e.defending, that: e.defending } : null; }
      case 'blocks': { if (t.s?.self && e.id === c.id || t.s?.filter && matches(t.s.filter, e.ch, ctx) || subj(e.id, e.ch).ok) { if (t.blocked === 'self' && e.blocked !== c.id) return null; if (!t.each && !e.first && t.blocked !== 'self') return null; return { it: [t.blocked === 'self' || !t.each ? e.id : e.blocked], defending: you }; } return null; }
      case 'becomesBlocked': { const r = subj(e.id, e.ch); if (!r.ok || !t.each && !e.first) return null; return { it: [t.each ? e.by : t.s.self ? c.id : e.id], defending: e.defending, n: e.count }; }
      case 'damage': {
        if (t.combat && !e.combat || t.noncombat && e.combat) return null;
        const r = subj(e.source, e.ch); if (!r.ok) return null;
        const p = isPlayer(e.to) ? num(e.to) : null;
        if (t.to === 'player' && p == null || t.to === 'opp' && (p == null || p === you) || t.to === 'you' && p !== you || t.to === 'creature' && (p != null || !this.ch(e.to)?.types.includes('creature'))) return null;
        return { it: [t.to === 'creature' ? e.to : e.source], that: p ?? this.ch(e.to)?.controller, n: e.amount, perPlayer: e.to };
      }
      case 'damaged': { if (t.combat && !e.combat) return null; const r = subj(e.id, e.ch); return r.ok ? { ...it, n: e.amount } : null; }
      case 'damagedPlayer': return who(t.who, e.player, you) && (!t.combat || e.combat) ? { that: e.player, n: e.amount, it: [e.source] } : null;
      case 'cast': case 'copied': {
        if (t.self) return e.id === c.id && e.type === 'cast' ? { ...it, fromStack: true, that: e.player } : null;
        if (!who(t.who, e.player, you) || t.prepared && !e.prepared) return null;
        if (c.zone === 'stack') return null;
        if (t.filter && !matches({ ...t.filter, spell: undefined }, e.ch, { ...ctx, self: t.filter.other ? c.id : null })) return null;
        if (t.nth && e.type === 'cast') { const n = t.filter.alts[0].types.length || t.filter.notTypes ? this.s.did[e.player]?.castList?.filter(x => matches({ ...t.filter, spell: undefined }, x, ctx)).length : e.nth; if (n !== t.nth) return null; }
        if (t.from && (t.from === 'notHand' ? e.from === 'hand' : e.from !== t.from)) return null;
        if (t.during === 'yours' && this.s.active !== you || t.during === 'notYours' && this.s.active === you || t.during === 'combat' && !this.s.combat) return null;
        if (t.targets && !(e.targets || []).some(k => t.targets.you ? k === 'p' + you : t.targets.self ? k === c.id : t.targets.attached ? k === this.obj(c.id)?.attachedTo : !isPlayer(k) && this.ch(k) && matches(t.targets.filter, this.ch(k), ctx))) return null;
        return { ...it, that: e.player };
      }
      case 'crime': return who(t.who, e.player, you) ? { that: e.player } : null;
      case 'targeted': { const r = subj(e.id, this.ch(e.id)); if (!r.ok) return null; if (t.by === 'spell' && !e.spell || t.by === 'ability' && e.spell || t.by === 'aura' && !e.aura) return null; if (t.ctrl === 'opp' && e.player === you || t.ctrl === 'you' && e.player !== you) return null; if (t.first && this.didThis('t' + e.id, 'targeted') > 1) return null; return { it: [t.ofSpell ? e.by : e.id], that: e.player }; }
      case 'gainLife': case 'loseLife': case 'draw': case 'scry': case 'surveil': case 'search': case 'shuffle': case 'monarch': case 'ringTempts': case 'ringBearer': case 'playerLost': case 'proliferate': case 'investigate': {
        if (!who(t.who, e.player, you)) return null;
        if (t.nth && e.nth !== t.nth || t.first && e.nth !== 1) return null;
        if (t.during === 'yours' && this.s.active !== e.player) return null;
        if (t.notFirstInDrawStep && this.s.step === 'draw' && this.s.active === e.player && e.stepNth === 1) return null;
        return { that: e.player, n: e.amount, it: e.id ? [e.id] : [] };
      }
      case 'discard': if (t.self) return e.newId === c.id || e.id === c.id ? { it: [e.id], map: { [e.id]: e.newId }, that: e.player } : null; return who(t.who, e.player, you) && (!t.filter || matches({ ...t.filter, card: undefined }, e.ch, ctx)) ? { ...it, that: e.player, perPlayer: e.player } : null;
      case 'cycle': return who(t.who, e.player, you) && (!t.self || e.newId === c.id || e.id === c.id) ? { ...it, that: e.player } : null;
      case 'sacrifice': { if (!who(t.who, e.player, you)) return null; const r = subj(e.id, e.ch); return r.ok ? { ...it, that: e.player } : null; }
      case 'countersPut': { const r = subj(e.id, this.ch(e.id)); if (!r.ok || e.kind !== t.kind || t.byYou && e.player !== you) return null; return { ...it, n: e.amount }; }
      case 'toGraveyard': { if (t.self) return e.newId === c.id && (t.from !== 'library' || e.from === 'library') ? { it: [e.id], map: { [e.id]: e.newId } } : null; if (c.zone === 'graveyard') return null; if (t.whose === 'you' && e.ch.owner !== you || t.whose === 'opp' && e.ch.owner === you) return null; if (t.from === 'library' && e.from !== 'library' || t.from === 'notBattlefield' && e.from === 'battlefield') return null; if (e.ch.token || t.filter && !matches({ ...t.filter, card: undefined }, e.ch, ctx)) return null; return { ...it, that: e.ch.owner }; }
      case 'leftGraveyard': return e.ch.owner === you && (!t.filter || matches({ ...t.filter, card: undefined }, e.ch, ctx)) ? { ...it } : null;
      case 'playLand': return who(t.who, e.player, you) ? { ...it, that: e.player } : null;
      case 'tokenMade': return e.player === you && matches(t.filter, this.ch(e.id), ctx) ? { ...it } : null;
      case 'activate': { if (!who(t.who, e.player, you) || t.loyalty && !e.loyalty) return null; if (t.ability) return subj(e.source, this.ch(e.source)).ok ? { it: [e.id], that: e.player } : null; const r = subj(e.source, this.ch(e.source)); return r.ok ? { it: [e.source], that: e.player } : null; }
      case 'tappedForMana': { const r = subj(e.id, e.ch); return r.ok && who(t.who, e.player, you) ? { ...it, that: e.player } : null; }
      case 'level': return e.id === c.id && e.level === t.level ? { ...it } : null;
      case 'exploits': return e.id === c.id ? { ...it } : null;
      case 'unlock': return e.id === c.id && (t.door === undefined || t.door === e.door) ? { ...it, that: e.player } : null;
      case 'chapter': return e.id === c.id && t.chapters.includes(e.chapter) ? { ...it } : null;
      default: return null;
    }
  },
  bookkeeping(events) {
    for (const e of events) {
      if (e.type === 'dies' && e.ch?.types.includes('creature')) { this.count('all', 'creatureDied'); this.count(e.ch.controller, 'creatureDied'); }
      if (e.type === 'enters' && e.ch) { this.count(e.ch.controller, 'entered'); if (e.ch.types.includes('creature')) this.count(e.ch.controller, 'creaturesEntered'); }
      if (e.type === 'gainLife') { e.nth = this.count(e.player, 'gainedLife'); }
      if (e.type === 'loseLife') { e.nth = this.count(e.player, 'lostLife'); }
      if (e.type === 'draw') { e.nth = this.count(e.player, 'drew'); if (this.s.step === 'draw') e.stepNth = this.count(e.player, 'drewInStep'); }
      if (e.type === 'gainLife') this.count(e.player, 'lifeGained', e.amount); if (e.type === 'loseLife') this.count(e.player, 'lifeLost', e.amount);
      if (e.type === 'tokenMade') this.count(e.player, 'tokens'); if (e.type === 'attacks') e.nth = this.count('a' + e.id, 'attacks');
      if (e.type === 'youAttack') { this.count(e.player, 'attacked'); this.count(e.player, 'attackers', e.ids.length); }
      if (e.type === 'damagedPlayer') { this.count(e.player, 'hurt', e.amount); if (e.combat) { this.count('all', 'hits'); (this.s.did.all.hitBy ||= []).push({ by: e.ch.controller, subs: e.ch.subtypes || [], all: !!e.ch.allTypes, commander: !!e.ch.commander }); } }
      if (e.type === 'targeted') this.count('t' + e.id, 'targeted');
    }
  },
  describe(e) {
    if (!e) return '';
    const n = e.ch?.name || (e.id != null && !isPlayer(e.id) ? this.name(e.id) : ''), p = e.player != null ? this.player(e.player).name : '';
    const T = { activate: `an ability of ${this.name(e.source)} was used`, exploits: `${n} exploited a creature`, faceUp: `${n} was turned face up`, unlock: `a door of ${n} was unlocked`, enters: `${n} entered`, dies: `${n} died`, leaves: `${n} left the battlefield`, attacks: `${n} attacked`, youAttack: `${p} attacked`, blocks: `${n} blocked`, becomesBlocked: `${n} became blocked`, damage: `${n} dealt ${e.amount} damage`, damaged: `${n} was dealt damage`, damagedPlayer: `${p} was dealt damage`, cast: `${p} cast ${n}`, targeted: `${this.name(e.id)} became a target`, gainLife: `${p} gained ${e.amount} life`, loseLife: `${p} lost ${e.amount} life`, draw: `${p} drew a card`, discard: `${p} discarded ${n}`, sacrifice: `${p} sacrificed ${n}`, tapped: `${n} became tapped`, untapped: `${n} became untapped`, countersPut: `${n} got counters`, playLand: `${p} played ${n}`, step: `${e.label}`, chapter: `chapter ${e.chapter}`, unblocked: `${n} wasn't blocked`, tokenMade: `${n} was made`, cycle: `${n} was cycled` };
    return T[e.type] || e.type;
  },

  stepTriggers(step) {
    const s = this.s, active = s.active, label = `the ${{ upkeep: 'upkeep', draw: 'draw step', end: 'end step', main1: 'main phase', main2: 'second main phase', beginCombat: 'beginning of combat', endCombat: 'end of combat' }[step] || step} began`;
    for (const c of [...this.field().values(), ...s.zones.command.filter(i => this.obj(i).emblem).map(i => this.ch(i))]) for (const a of c.abilities) {
      const t = a.kind === 'triggered' && a.trig; if (!t || !t.on?.includes('step')) continue;
      if (t.step !== step && !(t.step === 'main' && /^main/.test(step))) continue;
      const w = t.whose === 'attachedController' ? this.ch(this.obj(c.id).attachedTo)?.controller === active : who(t.whose, active, c.controller);
      if (w) this.addTrigger(a, c, { that: active, it: [], cause: label }, null);
    }
    for (const id of s.zones.command) { const o = this.obj(id); if (o.commander) for (const a of o.def.abilities) if (a.eminence && a.trig?.step === step && who(a.trig.whose, active, o.owner)) this.addTrigger(a, this.ch(id), { that: active, it: [], cause: label }, null); }
    for (const p of s.players) for (const id of p.graveyard) { const o = this.obj(id); for (const a of o.def.abilities) if (a.kind === 'triggered' && a.zone === 'graveyard' && a.trig?.step === step && who(a.trig.whose, active, p.i)) this.addTrigger(a, this.ch(id), { that: active, it: [], cause: label }, null); }
    if (step === 'end' && s.monarch === active) s.pend.push({ controller: active, source: null, name: 'The monarch', ability: { text: 'At the beginning of your end step, draw a card.', effect: { targets: [], steps: [{ do: 'draw', who: { ref: 'you' }, amount: 1 }] } }, ctx: { you: active, it: [] }, cause: label });
    if (step === 'upkeep') for (const id of s.zones.exile) { const o = this.obj(id); if (o.suspended && o.owner === active && o.counters.time > 0) s.pend.push({ controller: active, source: id, name: o.def.name, ch: this.ch(id), ability: { text: 'At the beginning of your upkeep, remove a time counter. When the last is removed, cast it without paying its mana cost.', effect: { targets: [], steps: [{ do: 'special', fn: 'suspendTick' }] } }, ctx: { you: active, self: id, it: [], map: {} }, cause: label }); }
    for (const d of [...s.delayed]) if ((d.at === step || d.at === 'main' && /^main/.test(step)) && (!d.your || d.controller === active) && d.made !== `${s.turn}/${step}`) { s.delayed.splice(s.delayed.indexOf(d), 1); s.pend.push({ ...d, at: undefined, cause: label }); }
  },
  checkStateTriggers() { // 603.8: once, and again only after it has left the stack
    const s = this.s;
    for (const c of this.field().values()) for (const a of c.abilities) if (a.kind === 'triggered' && a.trig?.state) {
      const k = `${c.id}/${a.text}`, busy = s.pend.some(p => p.key === k) || s.zones.stack.some(i => this.obj(i).key === k);
      if (!busy && this.cond(a.trig.state, { you: c.controller, self: c.id })) s.pend.push({ key: k, controller: c.controller, source: c.id, name: c.name, ability: a, ch: c, ctx: { you: c.controller, self: c.id, src: c, it: [], map: {} }, cause: 'the state of the game' });
    }
  },

  /** 603.3b: the active player puts theirs on first, in any order, then each other player in turn order. */
  *stackTriggers() {
    const s = this.s, batch = s.pend; s.pend = [];
    this.triggerBatch = (this.triggerBatch || 0) + 1;
    for (const p of this.order()) {
      let mine = batch.filter(t => t.controller === p); if (!mine.length) continue;
      if (mine.length > 1) {
        const same = mine.every(t => t.ability.text === mine[0].ability.text && t.name === mine[0].name && !t.ability.effect?.targets.length && (String(t.ctx.it) === String(mine[0].ctx.it) || !/\b(it|its|that|them|they|their|those)\b/i.test(t.ability.text.slice(t.ability.text.indexOf(',') + 1)))); // the same thing several times: the order can't matter
        if (!same) {
          const pick = yield* this.choose(p, 'orderTriggers', `${mine.length} abilities triggered. Choose the order: the first you pick resolves first.`, mine.map((t, i) => ({ key: 't' + i, id: t.source, label: t.name, text: t.ability.text.replaceAll('~', t.name), cause: t.cause, extra: t.extra })), { min: mine.length, max: mine.length, ordered: true, batch: this.triggerBatch });
          mine = pick.map(k => mine[+k.slice(1)]).reverse(); // the last one put on resolves first
        }
      }
      for (const t of mine) yield* this.putTrigger(t);
    }
  },
  *putTrigger(t) {
    const s = this.s, a = t.ability; if (s.players[t.controller].lost) return;
    const id = s.nextId++, src = t.ch || {};
    const o = { id, kind: 'ability', zone: 'stack', trigger: true, srcDef: t.srcDef || (this.obj(t.source)?.faceDown ? downDef(this.obj(t.source).down) : this.obj(t.source)?.def) || this.obj(s.moved[t.source])?.def, ability: a, name: t.name || this.name(t.source), controller: t.controller, owner: t.controller, source: t.source, ctx: { ...t.ctx }, cause: t.cause, key: t.key, extra: t.extra, counters: {}, ts: s.ts++, ch: { ...src, id, name: t.name, abilities: [], keywords: new Set(), types: src.types || [], subtypes: src.subtypes || [], colors: src.colors || [], controller: t.controller } };
    s.objs[id] = o; s.zones.stack.push(id);
    let effect = a.effect;
    if (effect?.modes) { const picked = yield* this.pickModes(t.controller, a, effect, id); if (!picked) { this.offStack(id); return; } effect = picked; o.effect = effect; }
    if (effect?.targets.length) {
      const ts = yield* this.pickTargets(t.controller, effect, o, { must: true });
      if (!ts) { this.offStack(id); this.log(`${t.name}'s ability has no legal target, so it's removed.`, { rule: '603.3d' }); return; }
      o.targets = ts.targets; o.division = ts.division; o.ctx.x = o.ctx.x ?? ts.x;
    }
    this.log(`${t.name} triggers: ${a.text.replaceAll('~', t.name)}`, { player: t.controller, cause: t.cause, trigger: true });
    this.dirty(); this.targetedEvents(o);
  },
  offStack(id) { const l = this.s.zones.stack, i = l.indexOf(id); if (i >= 0) l.splice(i, 1); this.s.lki[id] = this.ch(id); this.s.gone[id] = this.s.objs[id]; delete this.s.objs[id]; this.dirty(); },
  targetedEvents(o) {
    const ev = [], seen = new Set();
    for (const k of (o.targets || []).flat()) if (!isPlayer(k) && !seen.has(k) && this.obj(k)?.zone === 'battlefield') { seen.add(k); ev.push({ type: 'targeted', id: k, by: o.id, player: o.controller, spell: o.kind === 'card', aura: o.def?.subtypes.includes('Aura') }); }
    const against = k => isPlayer(k) ? num(k) !== o.controller : { battlefield: this.ch(k)?.controller, stack: this.obj(k)?.controller, graveyard: this.obj(k)?.owner }[this.obj(k)?.zone] ?? o.controller; // 700.13
    this.fire(!o.isCopy && (o.targets || []).flat().some(k => { const w = against(k); return w === true || typeof w === 'number' && w !== o.controller; }) ? [...ev, { type: 'crime', player: o.controller }] : ev);
    for (const e of ev) { // ward (702.21) is a triggered ability with a cost
      const c = this.ch(e.id); if (!c || c.controller === e.player) continue;
      for (const a of c.abilities) if (a.kind === 'ward') this.s.pend.push({ controller: c.controller, source: c.id, name: c.name, ch: c, ability: { text: `Ward—${a.say}`, effect: { targets: [], steps: [{ do: 'special', fn: 'theyPay', who: { ref: 'controllerOf' }, cost: a.cost, text: a.say, no: [{ do: 'counter', what: { ref: 'it' } }] }] } }, ctx: { you: c.controller, self: c.id, it: [o.id], map: {} }, cause: 'it became a target' });
      for (const k of c.keywords) { const m = k.match(/^ward (\{.+)$/); if (m) this.s.pend.push({ controller: c.controller, source: c.id, name: c.name, ch: c, ability: { text: `Ward ${m[1].toUpperCase()}`, effect: { targets: [], steps: [{ do: 'counter', what: { ref: 'it' }, unless: m[1].toUpperCase() }] } }, ctx: { you: c.controller, self: c.id, it: [o.id], map: {}, that: e.player }, cause: `${c.name} became a target` }); }
    }
  },
};
