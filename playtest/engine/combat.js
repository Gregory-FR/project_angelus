// The combat phase (506-511).
import { matches } from './filter.js';
const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), num = k => +k.slice(1), pk = i => 'p' + i;

export const combatMethods = {
  *combat() {
    const s = this.s, me = s.active; if (s.players[me].lost) return;
    s.combat = { blocked: {}, gone: {} }; this.count('all', 'combats');
    s.step = 'beginCombat'; this.dirty(); this.stepTriggers('beginCombat'); yield* this.priority(); this.emptyMana();
    if (this.s.over) return;
    s.step = 'attackers'; this.dirty();
    if (!s.players[me].lost) yield* this.declareAttackers();
    const any = () => [...this.field().values()].some(c => c.attacking);
    if (any() || s.combat.declared) {
      yield* this.priority(); this.emptyMana(); if (this.s.over) return;
      if (any()) {
        s.step = 'blockers'; this.dirty(); yield* this.declareBlockers(); yield* this.priority(); this.emptyMana(); if (this.s.over) return;
        const first = () => [...this.field().values()].some(c => (c.attacking || c.blocking) && (c.keywords.has('first strike') || c.keywords.has('double strike')));
        s.combat.dealtFirst = null;
        if (first()) { s.step = 'firstDamage'; this.dirty(); yield* this.combatDamage(true); yield* this.priority(); this.emptyMana(); if (this.s.over) return; }
        s.step = 'damage'; this.dirty(); yield* this.combatDamage(false); yield* this.priority(); this.emptyMana(); if (this.s.over) return;
      }
    }
    s.step = 'endCombat'; this.dirty(); this.stepTriggers('endCombat'); yield* this.priority(); this.emptyMana();
    for (const id of s.zones.battlefield) { const o = this.obj(id); o.attacking = null; o.blocking = null; o.band = null; }
    s.combat = null; this.dirty();
  },
  defenderOf(k) { if (k == null) return null; if (isPlayer(k)) return num(k); if (this.s.combat?.gone[k] !== undefined) return this.s.combat.gone[k]; const c = this.ch(k); return c ? (c.types.includes('battle') ? this.obj(k)?.chosen?.player ?? c.controller : c.controller) : null; },
  removeFromCombat(id) { const o = this.obj(id); if (!o) return; o.attacking = null; o.blocking = null; o.band = null; this.dirty(); },
  canAttack(c) {
    if (!c.types.includes('creature') || c.tapped || c.sick) return false;
    if (c.keywords.has('defender') && !c.rules.some(r => /attack as though/.test(r.rule))) return false;
    if (c.rules.some(r => r.rule === 'attacks only up to hand' && c.power > this.player(this.ch(r.source)?.controller ?? c.controller).hand.length)) return false;
    return !c.rules.some(r => r.rule === "can't attack" || r.rule === "can't attack or block");
  },
  /** A goaded creature attacks a player other than the one who goaded it, if able (701.15b). Null: it's free to choose. */
  goadedTo(c, to) {
    const by = c.rules.filter(r => r.rule === 'goaded').map(r => r.by === 'controller' ? this.ch(r.source)?.controller : r.by); if (!by.length) return null;
    const l = to.filter(k => isPlayer(k) && !by.includes(num(k)) && !this.attackTax(k)); return l.length ? l : null;
  },
  attackTargets(p) { return [...this.opponents(p).map(pk), ...[...this.field().values()].filter(c => c.controller !== p && (c.types.includes('planeswalker') || c.types.includes('battle'))).map(c => c.id)]; },
  *declareAttackers() {
    const s = this.s, me = s.active, make = () => {
      const list = [...this.field().values()].filter(c => c.controller === me && this.canAttack(c)), to = this.attackTargets(me);
      return list.length && to.length ? { kind: 'attack', player: me, title: 'Choose attackers', attackers: list.map(c => ({ ...this.opt(c.id), must: c.rules.some(r => /attacks? each combat|goaded/.test(r.rule)) || !!this.mustHit(c.id), only: this.goadedTo(c, to), mustAt: this.mustHit(c.id) })), defenders: to.map(k => this.opt(k)) } : null;
    };
    if (!make()) return;
    let at;
    for (;;) {
      const a = yield* this.ask(make); if (!a) return;
      at = Object.entries(a.attacks || {}).map(([k, v]) => [+k, isPlayer(v) ? v : +v]); if (!at.length) return;
      const tax = at.reduce((n, [, d]) => n + this.attackTax(d), 0); // 508.1h
      if (!tax || (yield* this.payMana(me, { pips: [], generic: tax, phyrexian: [] }, `Pay {${tax}} to attack`, { cancel: true }))) break;
      this.log(`${this.player(me).name} doesn't pay {${tax}}, so that attack isn't made.`);
    }
    const bands = yield* this.chooseBands(me, at);
    s.combat.declared = true; { const who = [...new Set(at.map(x => x[1]).filter(isPlayer).map(num))]; s.combat.hit = { by: me, who }; const d = s.did[me] ||= {}; d.hit = [...new Set([...(d.hit || []), ...who])]; }
    for (const [id, d] of at) this.obj(id).attacking = d; bands.forEach((l, k) => l.forEach(id => { this.obj(id).band = k + 1; })); this.dirty();
    this.tapAll(at.filter(([id]) => !this.has(id, 'vigilance')).map(x => x[0]));
    this.log(`${this.player(me).name} attacks: ${at.map(([id, d]) => `${this.name(id)} → ${this.name(d)}`).join(', ')}.${bands.map(l => ` ${l.map(i => this.name(i)).join(' and ')} attack as a band.`).join('')}`, { player: me });
    const all = at.map(x => x[0]), ev = at.map(([id, d]) => ({ type: 'attacks', id, ch: this.ch(id), defending: this.defenderOf(d), to: d, total: all.length, all }));
    for (const id of all) for (const a of this.ch(id).abilities) if (a.kind === 'exert' && a.effect && (yield* this.yes(me, `Exert ${this.name(id)}? It won't untap in your next untap step.`, { source: id }))) { this.obj(id).stunned = true; this.log(`${this.name(id)} is exerted.`, { rule: '701.43a' }); s.pend.push({ controller: me, source: id, name: this.name(id), ch: this.ch(id), ability: { text: `When you exert it, ${a.effectText}`, effect: a.effect }, ctx: { you: me, self: id, src: this.ch(id), it: [id], map: {} }, cause: 'it was exerted' }); }
    this.fire([{ type: 'youAttack', player: me, ids: all, defending: this.defenderOf(at[0][1]) }, ...ev]);
  },
  /** Encore: this one must attack that player if able. */
  mustHit(id) { const m = this.obj(id)?.mustAttack; return m?.turn === this.s.turn && !this.player(m.player).lost ? pk(m.player) : undefined; },
  /** Creatures that may attack as one band: some with banding and at most one without, or all of the kind that one of them "bands with" (702.22c). */
  canBand(ids) {
    const l = ids.map(i => this.ch(i)); if (l.length < 2) return false;
    if (l.some(c => c.keywords.has('banding')) && l.filter(c => !c.keywords.has('banding')).length <= 1) return true;
    return l.some(c => this.bandsWith(c).some(f => l.every(x => matches(f, x, { you: c.controller }))));
  },
  bandsWith(c) { return c.abilities.filter(a => a.kind === 'keyword' && a.bands).map(a => a.bands); },
  /** Do these creatures take the dividing of damage away from the other side (702.22j, k)? */
  bandRules(ids) { const l = ids.map(i => this.ch(i)).filter(Boolean); return l.some(c => c.keywords.has('banding') || this.bandsWith(c).some(f => matches(f, c, { you: c.controller }) && l.some(x => x !== c && matches(f, x, { you: c.controller })))); },
  *chooseBands(p, at) {
    const bands = []; let left = at;
    for (;;) {
      const can = left.filter(([id, d]) => left.some(([x, e]) => x !== id && e === d && this.canBand([id, x]))); if (!can.length) return bands;
      const r = yield* this.choose(p, 'band', 'Attack as a band? Choose the creatures of one band, or none', can.map(x => this.opt(x[0])), { min: 0, max: can.length, always: true, check: ks => {
        if (!ks.length) return null; const l = ks.map(Number); if (l.length < 2) return 'A band has two or more creatures.'; if (new Set(l.map(i => at.find(x => x[0] === i)[1])).size > 1) return 'A whole band attacks the same player or permanent (702.22d).';
        return this.canBand(l) ? null : 'A band has creatures with banding and at most one without (702.22c).'; } });
      if (!r.length) return bands; bands.push(r); left = left.filter(x => !r.includes(x[0]));
    }
  },
  /** What each creature attacking this must pay (Propaganda and friends). */
  attackTax(k) { let n = 0; const who = this.defenderOf(k); for (const [c, r] of this.ruleAbilities('attackTax')) if (c.controller === who && (isPlayer(k) || r.walkers && this.ch(k)?.types.includes('planeswalker'))) n += Math.max(0, this.num(r.tax, { you: c.controller, self: c.id })); return n; },
  checkAttack(q, at) {
    if (Object.keys(at).length > 1) for (const k in at) if (this.ch(+k)?.rules.some(r => r.rule === 'only attacks alone')) return `${this.name(+k)} can only attack alone.`;
    for (const [k, v] of Object.entries(at)) { if (!q.attackers.some(o => o.id === +k)) return `${this.name(+k)} can't attack.`; if (!q.defenders.some(o => String(o.key) === String(v))) return 'You can\'t attack that.'; }
    for (const o of q.attackers) if (o.only && o.id in at && !o.only.some(k => String(k) === String(at[o.id]))) return `${o.label} is goaded: it has to attack another player if able (701.15b).`;
    for (const o of q.attackers) if (o.must && !(o.id in at) && q.defenders.some(d => !this.attackTax(d.key))) return `${o.label} attacks each combat if able (508.1d).`;
    for (const o of q.attackers) if (o.mustAt && o.id in at && at[o.id] !== o.mustAt && !this.attackTax(o.mustAt)) return `${o.label} attacks ${this.name(o.mustAt)} if able (508.1d).`;
    return null;
  },
  /** null when b may block a, otherwise the reason. */
  whyNotBlock(b, a) {
    const B = this.ch(b), A = this.ch(a), k = A.keywords;
    if (!B.types.includes('creature') || B.tapped) return `${this.name(B.id)} can't block.`;
    if (B.rules.some(r => r.rule === "can't block" || r.rule === "can't attack or block")) return `${this.name(B.id)} can't block.`;
    if (k.has('flying') && !B.keywords.has('flying') && !B.keywords.has('reach')) return `${this.name(A.id)} has flying (702.9b).`;
    if (B.rules.some(r => r.rule === 'blocks only flying') && !k.has('flying')) return `${this.name(B.id)} can block only creatures with flying.`;
    if (k.has('shadow') !== B.keywords.has('shadow')) return 'Shadow only blocks shadow (702.28b).';
    if (k.has('horsemanship') && !B.keywords.has('horsemanship')) return `${this.name(A.id)} has horsemanship.`;
    if (k.has('fear') && !B.types.includes('artifact') && !B.colors.includes('B')) return `${this.name(A.id)} has fear.`;
    if (k.has('intimidate') && !B.types.includes('artifact') && !B.colors.some(c => A.colors.includes(c))) return `${this.name(A.id)} has intimidate.`;
    if (k.has('skulk') && B.power > A.power) return `${this.name(A.id)} has skulk.`;
    if (this.protectedFrom(A, B)) return `${this.name(A.id)} has protection from ${this.name(B.id)} (702.16f).`;
    const lands = [...this.field().values()].filter(c => c.controller === B.controller && c.types.includes('land'));
    for (const w of k) { const m = w.match(/^(plains|island|swamp|mountain|forest)walk$/); if (m && lands.some(c => c.subtypes.includes(m[1][0].toUpperCase() + m[1].slice(1)))) return `${this.name(A.id)} has ${w}.`; }
    for (const r of A.rules) {
      if (r.rule === "can't be blocked" && (!r.except || !['two', 'three'].includes(r.except) && !this.fits(r.except, B, A))) return `${this.name(A.id)} can't be blocked${r.except ? ' by that' : ''}.`;
      if (r.rule === "can't be blocked by" && r.by !== 'one' && this.fits(r.by, B, A)) return `${this.name(A.id)} can't be blocked by ${this.name(B.id)}.`;
    }
    return null;
  },
  fits(f, c, by) { return this.permanents(f, { you: by.controller, self: by.id, selfPower: by.power }).some(x => x.id === c.id); },
  *declareBlockers() {
    const s = this.s;
    const attackers = () => [...this.field().values()].filter(c => c.attacking), chosen = [];
    const defs = this.order().filter(i => i !== s.active && attackers().some(a => this.defenderOf(this.obj(a.id).attacking) === i));
    for (const p of defs) {
      const make = () => {
        const at = attackers().filter(a => this.defenderOf(this.obj(a.id).attacking) === p), bl = [...this.field().values()].filter(c => c.controller === p && c.types.includes('creature') && !c.tapped && at.some(a => !this.whyNotBlock(c.id, a.id)));
        return at.length && bl.length ? { kind: 'block', player: p, title: 'Choose blockers', attackers: at.map(a => this.opt(a.id)), blockers: bl.map(b => ({ ...this.opt(b.id), can: at.filter(a => !this.whyNotBlock(b.id, a.id)).map(a => a.id), most: this.mostBlocks(b) })) } : null;
      };
      if (!make()) continue;
      const a = yield* this.ask(make); if (!a) continue;
      for (const [b, list] of Object.entries(a.blocks || {})) if ([].concat(list).length) chosen.push([+b, [].concat(list).map(Number)]);
    }
    for (const c of chosen) { const has = c[1], extra = attackers().filter(a => !has.includes(a.id) && this.obj(a.id).band && has.some(h => this.obj(h).band === this.obj(a.id).band)).map(a => a.id); c[1] = [...has, ...extra]; } // blocking one of a band blocks them all (702.22h)
    for (const [b, list] of chosen) this.obj(b).blocking = list; this.dirty();
    const ev = [], by = {}; const firstA = new Set();
    for (const [b, list] of chosen) list.forEach((a, k) => { (by[a] ||= []).push(b); ev.push({ type: 'blocks', id: b, ch: this.ch(b), blocked: a, first: k === 0 }); });
    for (const a of attackers()) {
      const bs = by[a.id] || [], d = this.defenderOf(this.obj(a.id).attacking);
      if (bs.length) { s.combat.blocked[a.id] = true; for (const b of bs) { ev.push({ type: 'becomesBlocked', id: a.id, ch: a, by: b, defending: d, first: !firstA.has(a.id), count: bs.length }); firstA.add(a.id); } }
      else if (!s.combat.blocked[a.id]) ev.push({ type: 'unblocked', id: a.id, ch: a, defending: d });
    }
    if (chosen.length) this.log(`Blocks: ${chosen.map(([b, l]) => `${this.name(b)} blocks ${l.map(a => this.name(a)).join(' and ')}`).join('; ')}.`); else this.log('No blocks.');
    this.fire(ev);
  },
  mostBlocks(b) { let n = 1; for (const r of b.rules) { if (r.rule === 'can block any number of creatures') return 99; if (r.rule === 'can block an additional creature each combat') n++; } return n; },
  checkBlock(q, bl) {
    const count = {};
    for (const [b, list] of Object.entries(bl)) {
      const x = q.blockers.find(o => o.id === +b), l = [].concat(list).map(Number); if (!l.length) continue;
      for (const a of l) { if (!q.attackers.some(o => o.id === a)) return 'That creature isn\'t attacking you (509.1a).'; const why = this.whyNotBlock(+b, a); if (why) return why; count[a] = (count[a] || 0) + 1; }
      if (!x) return `${this.name(+b)} can't block.`;
      if (l.length > x.most) return `${x.label} can block only ${x.most} creature${x.most > 1 ? 's' : ''}.`; if (new Set(l).size < l.length) return 'Block each attacker once.';
    }
    for (const [a, n] of Object.entries(count)) {
      const A = this.ch(+a); if (n < 2 && (A.keywords.has('menace') || A.rules.some(r => r.except === 'two'))) return `${this.name(A.id)} needs two or more blockers (702.111b).`;
      if (n > 1 && A.rules.some(r => r.by === 'one')) return `${this.name(A.id)} can't be blocked by more than one creature.`;
    }
    for (const o of q.attackers) if (this.ch(o.id).rules.some(r => r.rule === 'must be blocked if able') && !count[o.id]) { const free = q.blockers.find(b => b.can.includes(o.id) && ![].concat(bl[b.id] || []).length); if (free) return `${o.label} must be blocked if able (509.1c).`; }
    return null;
  },
  /** Lethal damage to t from src, counting damage already there or being dealt now (702.19b, 702.2c). */
  lethal(t, src, hits = []) { const o = this.obj(t.id), before = hits.filter(h => h.to === t.id), now = before.reduce((n, h) => n + h.n, 0); let n = t.types.includes('creature') ? t.toughness - o.damage : 0; if (t.types.includes('planeswalker')) n = Math.max(n, o.counters.loyalty || 0); n = Math.max(0, n - now); return before.some(h => h.source.keywords.has('deathtouch')) ? 0 : src.keywords.has('deathtouch') ? Math.min(n, 1) : n; },
  *combatDamage(first) {
    const s = this.s, f = this.field(), hits = [];
    const strikes = c => first ? c.keywords.has('first strike') || c.keywords.has('double strike') : c.keywords.has('double strike') || !(s.combat.dealtFirst || []).includes(c.id); // 510.4
    const fighters = [...f.values()].filter(c => c.attacking || c.blocking);
    if (first) s.combat.dealtFirst = fighters.filter(strikes).map(c => c.id);
    const add = (src, to, n) => { if (n > 0) { hits.push({ source: src, to, n, combat: true }); } };
    for (const c of fighters.filter(c => c.attacking && strikes(c))) {
      const power = Math.max(0, c.power), to = this.obj(c.id).attacking, there = isPlayer(to) ? !this.player(num(to)).lost : ['planeswalker', 'battle'].some(t => f.get(to)?.types.includes(t)) && !(to in s.combat.gone);
      const bl = fighters.filter(b => this.obj(b.id).blocking?.includes(c.id)); if (!power) continue;
      if (!s.combat.blocked[c.id]) { if (there) add(c, to, power); continue; }
      const trample = c.keywords.has('trample');
      if (!bl.length) { if (trample && there) add(c, to, power); continue; } // once blocked, always blocked (510.1c, 702.19d)
      if (bl.length === 1 && !(trample && there)) { add(c, bl[0].id, power); continue; }
      if (this.bandRules(bl.map(b => b.id))) { // the defending player divides it, as they like (702.22j)
        if (bl.length === 1) { add(c, bl[0].id, power); continue; }
        const a = yield* this.ask({ kind: 'split', what: 'combatDamage', player: this.defenderOf(to) ?? bl[0].controller, title: `${this.name(c.id)}: assign ${power} damage among the band blocking it`, total: power, options: bl.map(b => this.opt(b.id)), suggest: { ...Object.fromEntries(bl.map(b => [b.id, 0])), [bl[0].id]: power }, source: c.id });
        for (const [k, n] of Object.entries(a.split)) add(c, +k, n); continue;
      }
      const need = Object.fromEntries(bl.map(b => [b.id, this.lethal(b, c, hits)])), opts = [...bl.map(b => ({ ...this.opt(b.id), lethal: need[b.id] })), ...(trample && there ? [this.opt(to)] : [])];
      const suggest = {}; let left = power; for (const b of bl) { const n = Math.min(left, need[b.id]); suggest[b.id] = n; left -= n; } if (trample && there) suggest[to] = left; else suggest[bl[0].id] += left;
      const a = yield* this.ask({ kind: 'split', what: 'combatDamage', player: c.controller, title: `${this.name(c.id)}: assign ${power} damage`, total: power, options: opts, suggest, source: c.id, check: v => trample && v[to] > 0 && bl.some(b => (v[b.id] || 0) < need[b.id]) ? 'With trample, give every blocker lethal damage first (702.19b).' : null });
      for (const [k, n] of Object.entries(a.split)) add(c, isPlayer(k) ? k : +k, n);
    }
    for (const c of fighters.filter(c => c.blocking && !c.attacking && strikes(c))) {
      const power = Math.max(0, c.power), at = this.obj(c.id).blocking.filter(a => f.get(a)?.attacking); if (!power || !at.length) continue;
      if (at.length === 1) { add(c, at[0], power); continue; }
      const suggest = {}; let left = power; for (const a of at) { const n = Math.min(left, this.lethal(f.get(a), c, hits)); suggest[a] = n; left -= n; } suggest[at[0]] += left;
      const a = yield* this.ask({ kind: 'split', what: 'combatDamage', player: this.bandRules(at) ? s.active : c.controller, title: `${this.name(c.id)}: assign ${power} damage`, total: power, options: at.map(k => this.opt(k)), suggest, source: c.id });
      for (const [k, n] of Object.entries(a.split)) add(c, +k, n);
    }
    const deal = hits.filter(h => !h.source.rules.some(r => r.rule === 'assigns no combat damage')); if (deal.length) yield* this.damage(deal);
  },
};
