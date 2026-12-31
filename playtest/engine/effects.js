// Carries out what cards say: moving things, damage, life, counters, tokens, searching.
// Every change first passes the replacement effects (614-616), then happens, then triggers are collected.
import { matches } from './filter.js';
import { makeDefs, tokenDef, parseText, cap, keyword, fullKeyword } from './oracle.js';
import { readCost } from './mana.js';
import { exceptDef } from './moresteps.js';
import { downDef } from './down.js';
const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), num = k => +k.slice(1), pk = i => 'p' + i;
const PERMANENT = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];

export const effectMethods = {
  // ---------- moving cards ----------
  /** moves: [{id, to, controller?, tapped?, counters?, where?, cause?, by?}] all at the same time. Returns {old id: new id}. */
  *moveAll(moves, ctx) {
    const s = this.s, map = {}; let list = moves.filter(m => this.obj(m.id)).map(m => ({ ...m, from: this.obj(m.id).zone }));
    list = list.filter(m => { const o = this.obj(m.id); if (!o.isCopy || o.zone !== 'stack' || m.to === 'battlefield') return true; this.offStack(m.id); return false; }); // a copy of a spell exists only on the stack (707.10a)
    if (list.some(m => m.to === 'battlefield') && this.playerRule('noCreaturesBack', this.s.active)) list = list.filter(m => { if (m.to !== 'battlefield' || !['graveyard', 'library'].includes(m.from) || !this.ch(m.id).types.includes('creature')) return true; this.log(m.from === 'library' ? 'That creature card can\'t enter from the library.' : `${this.name(m.id)} is a creature card there, so it can't enter from the graveyard.`); return false; }); // the card as it is there, not as what it would become
    if (!list.length) return map;
    const before = this.field();
    // replacement effects on where it goes
    for (const m of list) {
      const c = this.ch(m.id), o = this.obj(m.id);
      if (m.to === 'graveyard' || m.from === 'battlefield' && m.to === 'graveyard') {
        const opts = [];
        for (const [id, v] of before) for (const a of v.abilities) if (a.kind === 'replacement') {
          if (a.r === 'toGraveyard' && !a.self && (a.whose === 'any' || a.whose === 'opp' && c.owner !== v.controller) && !(o.token && !/token/.test(a.text))) opts.push({ key: 'r' + id, a, label: v.name });
          if (a.r === 'dies' && m.from === 'battlefield' && c.types.includes('creature') && (a.s.self ? id === m.id : a.s.filter && matches(a.s.filter, c, { you: v.controller, self: id }))) opts.push({ key: 'r' + id, a, label: v.name });
        }
        for (const a of (c.abilities || [])) if (a.kind === 'replacement' && a.r === 'toGraveyard' && a.self) opts.push({ key: 'self', a, label: c.name });
        for (const [r, x] of this.ruleAbilities('exileMyGrave')) if (r.controller === o.owner && !o.token) opts.push({ key: 'y', a: { exile: true }, label: x.name });
        if (o.exileOnLeave || (o.flashback || o.exileInstead) && m.from === 'stack') opts.push({ key: 'x', a: { exile: true }, label: 'Exile it instead' });
        if (opts.length) {
          const k = new Set(opts.map(x => x.a.exile ? 'exile' : 'shuffle')).size > 1 ? (yield* this.choose(c.controller ?? c.owner, 'replacement', `Which effect applies to ${c.name}?`, opts.map((x, i) => ({ key: 'o' + i, label: x.label, text: x.a.text }))))[0] : 'o0', r = opts[+k.slice(1)].a;
          if (r.exile) m.to = 'exile'; else if (r.shuffle) { m.to = 'library'; m.where = 'shuffle'; }
          this.log(`${c.name} ${r.exile ? 'is exiled' : 'is shuffled into its library'} instead.`, { rule: '614.6' }); m.silent = true;
        }
      }
      if (m.cause === 'discard' && m.to === 'graveyard' && c.abilities?.some(a => a.kind === 'madness')) { m.to = 'exile'; m.mad = true; } // 702.35a
      if (m.back && !o.flashback) m.to = 'hand';
      if (o.exileOnLeave && m.from === 'battlefield' && m.to !== 'exile') m.to = 'exile';
      if (o.flashback && m.from === 'stack' && m.to !== 'battlefield') m.to = 'exile';
      if (o.commander && (m.to === 'hand' || m.to === 'library') && (yield* this.yes(o.owner, `${c.name} would go to your ${m.to}. Put it into the command zone instead?`))) m.to = 'command'; // 903.9b
    }
    // how it enters (614.12): looks at the permanent as it would be, and at the battlefield just before
    const entering = [];
    for (const m of list) if (m.to === 'battlefield') { const plan = yield* this.howItEnters(m, before); if (plan) entering.push([m, plan]); else m.to = null; }
    list = list.filter(m => m.to);
    if (list.some(m => m.from === 'battlefield')) for (const m of list) if (m.from === 'battlefield') { const o = this.obj(m.id), c = before.get(m.id); if (c) { c.attachedTo = o.attachedTo; m.attached = [...before.keys()].filter(i => this.obj(i)?.attachedTo === m.id); } m.damagedBy = o.damagedBy; m.escaped = o.escaped; m.wasAttacking = o.attacking; }
    const events = [];
    for (const m of list) {
      const o = this.obj(m.id), was = m.from === 'battlefield' ? before.get(m.id) || this.ch(m.id) : this.ch(m.id), plan = entering.find(e => e[0] === m)?.[1];
      if (o.kind === 'ability') { this.offStack(m.id); continue; }
      const extra = m.to === 'battlefield' ? { down: m.faceDown ? m.down : undefined, escaped: o.escaped && m.from === 'stack', controller: m.controller ?? o.controller ?? o.owner, x: o.x, kicked: o.kicked, wasCast: o.wasCast && m.from === 'stack', castFrom: o.castFrom, faceDown: m.faceDown, evoked: o.evoked && m.from === 'stack', dashed: o.dashed && m.from === 'stack', suspendHaste: o.suspendHaste && m.from === 'stack', ...(m.from === 'stack' ? { paid: o.castAs, paidMana: o.paidMana } : {}), extraSubs: plan.subs, ...plan.fields } : m.to === 'exile' && m.faceDown ? { faceDown: true } : {};
      const nid = this.relocate(m.id, m.to, { where: m.where === 'top' ? 'top' : 'bottom', ...extra });
      if (nid == null) continue;
      map[m.id] = nid; if (ctx?.map) ctx.map[m.id] = nid;
      if (m.where === 'shuffle') m.shuffle = true;
      if (m.to === 'battlefield') { const n = this.obj(nid); if (plan.tapped) n.tapped = true; if (plan.def) { n.def = plan.def; n.copied = true; } n.entersCounters = plan.counters; n.attachedTo = m.attachTo ?? null; if (plan.turnDown) for (const c of before.values()) if (c.id !== nid && c.types.includes('creature') && !c.token && this.obj(c.id)?.zone === 'battlefield' && !(this.obj(c.id).defs?.length > 1)) this.obj(c.id).faceDown = true; if (m.from === 'stack' && o.sneakAt != null && this.s.combat) { n.tapped = true; m.attacking = o.sneakAt; } if (m.attacking != null && this.s.combat) n.attacking = m.attacking; n.exileOnLeave = m.exileOnLeave; }
      m.newId = nid; m.was = was; if (m.from === 'battlefield') { was.copied = s.lki[m.id]?.copied; s.lki[m.id] = was; } // as it was before anything left
    }
    this.dirty();
    // counters it enters with are part of entering
    for (const m of list) if (m.newId && m.to === 'battlefield') { const n = this.obj(m.newId); for (const [k, v] of Object.entries(n.entersCounters || {})) if (v > 0) n.counters[k] = (n.counters[k] || 0) + v; delete n.entersCounters; }
    this.dirty();
    for (const m of list) if (m.newId) {
      const now = this.ch(m.newId), base = { id: m.id, newId: m.newId, ch: m.was, from: m.from, to: m.to, damagedBy: m.damagedBy };
      if (m.from === 'battlefield' && m.to !== 'battlefield') {
        events.push({ type: 'leaves', ...base }); if (m.to === 'graveyard') events.push({ type: 'dies', ...base }); if (m.to === 'exile') events.push({ type: 'exiled', ...base });
      }
      if (m.to === 'graveyard') events.push({ type: 'toGraveyard', ...base });
      if (m.from === 'graveyard') events.push({ type: 'leftGraveyard', ...base });
      if (m.to === 'battlefield') { events.push({ type: 'enters', id: m.newId, ch: now, from: m.from }); const n0 = this.obj(m.newId); if (n0.doors) n0.doors.forEach((open, door) => { if (open) events.push({ type: 'unlock', id: m.newId, door, player: now.controller, ch: now }); }); for (const [k, v] of Object.entries(this.obj(m.newId).counters)) if (v > 0) events.push({ type: 'countersPut', id: m.newId, kind: k, amount: v, player: now.controller, ch: now }); for (let k = 1; k <= (this.obj(m.newId).counters.lore || 0); k++) events.push({ type: 'chapter', id: m.newId, chapter: k, ch: now }); }
      if (m.cause === 'sacrifice') events.push({ type: 'sacrifice', ...base, player: m.was.controller });
      if (m.cause === 'discard') events.push({ type: 'discard', ...base, player: m.was.owner });
      if (m.from !== 'library' || m.to !== 'hand') this.logMove(m);
    }
    for (const m of list) if (m.shuffle) this.shuffleList(this.player(m.was.owner).library);
    for (const m of list) if (m.newId) { const n = this.obj(m.newId); if (m.cause === 'discard' && n) n.discardedOn = s.turn; if (m.mad && n) this.mad(m.newId); if (m.to === 'battlefield' && n) { if (n.paid) this.arrived(m.newId, n.paid); if (n.prepareIt) { delete n.prepareIt; this.makePrepared(m.newId); } } }
    this.fire(events, before);
    yield* this.returnHome();
    return map;
  },
  *returnHome() { if (this.returnNow?.length) { const back = this.returnNow; this.returnNow = null; yield* this.moveAll(back.filter(i => this.obj(i)?.zone === 'exile').map(i => ({ id: i, to: 'battlefield', controller: this.obj(i).owner }))); } },
  logMove(m) {
    const n = m.was?.name || (m.was?.faceDown ? 'A face-down card' : 'A card'), token = m.was?.token;
    if (m.silent) return;
    if (m.to === 'battlefield') this.log(cap(`${this.obj(m.newId)?.kind !== "token" && this.obj(m.newId)?.def?.name !== this.name(m.newId) && !this.obj(m.newId)?.faceDown && !this.obj(m.newId)?.doors && this.obj(m.newId)?.def ? `${this.obj(m.newId).def.name} enters the battlefield as ${this.name(m.newId)}` : `${this.name(m.newId)} enters the battlefield`}${this.obj(m.newId)?.tapped ? ' tapped' : ''}.`), { id: m.newId });
    else if (m.from === 'battlefield' && m.to === 'graveyard') this.log(m.was.types.includes('creature') ? `${n} dies.` : `${n} goes to the graveyard.`);
    else if (m.to === 'graveyard' && m.from !== 'stack') this.log(`${n} goes to the graveyard.`);
    else if (m.to === 'exile') this.log(`${n} is exiled.`);
    else if (m.from === 'battlefield') this.log(`${n} goes to ${m.to === 'command' ? 'the command zone' : `its owner's ${m.to}`}.${token ? ' A token there stops existing.' : ''}`);
  },
  *howItEnters(m, before) {
    const o = this.obj(m.id), you = m.controller ?? o.controller ?? o.owner, plan = { counters: { ...(m.counters || {}) }, fields: {}, tapped: !!m.tapped };
    let def = m.faceDown ? null : m.def || o.def;
    if (def && !def.types.some(t => PERMANENT.includes(t))) return null; // an instant or sorcery stays where it is (400.4a)
    const add = (k, n) => { plan.counters[k] = (plan.counters[k] || 0) + n; };
    // as it would exist on the battlefield: what do continuous effects do to its own abilities?
    const look = () => {
      if (!def) return { ...downDef(m.down), faceDown: true, mv: 0, keywords: new Set(), rules: [], controller: you, owner: o.owner, id: m.id, counters: {} };
      const saved = this.s.objs[m.id], cached = this._cache, fake = { ...o, zone: 'battlefield', def, controller: you, controller0: you, tapped: false, counters: {}, ts: this.s.ts + 1, since: this.s.ts + 1, attachedTo: null, attacking: null, blocking: null, faceDown: false };
      this.s.objs[m.id] = fake; this.s.zones.battlefield.push(m.id); this._cache = null;
      const c = this.field().get(m.id); this.s.zones.battlefield.pop(); this.s.objs[m.id] = saved; this._cache = cached; if (cached) this._field = cached; else this.dirty();
      return c;
    };
    if (m.def) plan.def = m.def;
    let c = look();
    const ctx = { you, self: m.id, x: o.x, src: c, kicked: o.kicked, it: [] };
    const cp = c.abilities.find(a => a.kind === 'replacement' && a.copy);
    if (cp) {
      const list = cp.grave ? this.s.players.flatMap(p => p.graveyard).filter(i => i !== m.id && matches({ ...cp.copy, card: undefined }, this.ch(i), { you })).map(i => this.opt(i)) : [...before.values()].filter(v => matches(cp.copy, v, { you, self: m.id })).map(v => this.opt(v.id));
      if (list.length) { const r = yield* this.choose(you, 'copy', `${def.name}: enter as a copy of which one?`, list, { min: 0, max: 1 }); if (r.length) { if (cp.copyTapped) plan.tapped = true; const d = this.copyDef(r[0]); def = plan.def = cp.except?.sakashima ? { ...d, name: o.def.name, supertypes: [...new Set([...d.supertypes, 'Legendary'])], abilities: [...d.abilities, ...cp.except.abilities] } : cp.except?.addSubs ? { ...d, subtypes: [...new Set([...d.subtypes, ...cp.except.addSubs])] } : cp.except?.addTypes ? { ...d, types: [...new Set([...d.types, ...cp.except.addTypes])] } : d; if (cp.copyTapped) plan.tapped = true; c = look(); } }
    }
    for (const a of c.abilities) if (a.kind === 'replacement' && a.r === 'enters' && a.self && !a.copy) {
      if (a.onlyIf && !this.cond(a.onlyIf, ctx)) continue;
      if (a.unless && this.cond(a.unless, { ...ctx, self: null })) continue;
      if (a.payLife) { if (this.player(you).life >= a.payLife && (yield* this.yes(you, `${def.name}: pay ${a.payLife} life so that it enters untapped?`))) { yield* this.loseLife([{ player: you, n: a.payLife }]); continue; } }
      if (a.revealHand) { const l = this.player(you).hand.filter(i => i !== m.id && matches({ ...a.revealHand, card: undefined }, this.ch(i), { you })); if (l.length) { const r = yield* this.choose(you, 'reveal', `${def.name}: reveal a card from your hand so that it enters untapped?`, l.map(i => this.opt(i)), { min: 0, max: 1, always: true }); if (r.length) { this.log(`${this.player(you).name} reveals ${this.name(r[0])}.`); continue; } } }
      if (a.tapped) plan.tapped = true;
      if (a.turnDown) plan.turnDown = true;
      if (a.loseAllLife && this.player(you).life > 0) yield* this.loseLife([{ player: you, n: this.player(you).life }]);
      if (a.devour) { // 702.82: what they say while they're still there counts for this entering (614.17a)
        const food = [...before.values()].filter(v => v.controller === you && v.types.includes('creature') && v.id !== m.id && this.field().has(v.id)); if (!food.length) continue;
        const r = yield* this.choose(you, 'sacrifice', `${def.name}: devour which creatures?`, food.map(v => this.opt(v.id)), { min: 0, max: food.length, always: true }); if (r.length) { const gone = yield* this.sacrificeThese(you, r); add('+1/+1', a.devour * Object.keys(gone).length); }
      }
      if (a.counters) add(a.counters.kind, this.num(a.counters.amount, ctx));
      if (a.riot || a.mayCounter) { const r = yield* this.choose(you, 'may', `${def?.name || 'It'}: enter with a +1/+1 counter?`, [{ key: 'yes', label: 'A +1/+1 counter' }, { key: 'no', label: a.riot ? 'Haste instead' : 'No counter' }], { always: true }); if (r[0] === 'yes') add('+1/+1', 1); else if (a.riot) plan.fields.suspendHaste = true; }
      if (a.prepared) plan.fields.prepareIt = true;
      if (a.amplify) { const l = this.player(you).hand.filter(i => i !== m.id && this.ch(i).types.includes('creature') && this.ch(i).subtypes.some(t => c.subtypes.includes(t))); if (l.length) { const r = yield* this.choose(you, 'reveal', `${def.name}: reveal which cards from your hand (amplify)?`, l.map(i => this.opt(i)), { min: 0, max: l.length, always: true }); if (r.length) { this.log(`${this.player(you).name} reveals ${r.map(i => this.name(i)).join(', ')}.`); add('+1/+1', a.amplify * r.length); } } }
      if (a.choose) plan.fields.chosen = yield* this.chooseAs(you, a.choose, def);
    }
    if (plan.fields.turnDown) { delete plan.fields.turnDown; plan.turnDown = true; }
    for (const [id, v] of before) for (const a of v.abilities) if (a.kind === 'replacement' && a.r === 'enters' && a.filter && matches(a.filter, c, { you: v.controller, self: id })) {
      if (a.addSub) (plan.subs ||= []).push(a.addSub);
      if (a.tapped) plan.tapped = true;
      if (a.counters) add(a.counters.kind, this.num(a.counters.amount, { you: v.controller, self: id }));
    }
    if (c.subtypes.includes('Aura') && m.attachTo == null) { // put there without being cast: it doesn't target (303.4f)
      const en = c.abilities.find(a => a.kind === 'enchant'), list = en?.grave ? this.s.players.flatMap(p => p.graveyard).filter(i => i !== m.id && this.ch(i).types.includes('creature')) : en?.player ? this.order().map(pk) : [...before.values()].filter(v => (!en?.filter || matches(en.filter, v, { you, self: m.id })) && !this.protectedFrom(v, c)).map(v => v.id);
      if (!list.length) { if (!o.token) { this.log(`${c.name} has nothing to enchant, so it stays where it is.`, { rule: '303.4g' }); return null; } } else m.attachTo = (yield* this.choose(you, 'enchant', `${c.name}: attach to which one?`, list.map(k => this.opt(k))))[0];
    }
    for (const r of o.richer || []) add(r.kind, r.n);
    if (def?.loyalty !== undefined && c.types.includes('planeswalker')) add('loyalty', def.loyalty);
    if (def?.defense !== undefined) add('defense', def.defense);
    if (c.subtypes.includes('Saga')) add('lore', 1);
    // counters it enters with can be multiplied by effects already there (614.12, 614.16)
    for (const k of Object.keys(plan.counters)) plan.counters[k] = yield* this.howManyCounters({ ch: c, kind: k, n: plan.counters[k], entering: true }, before);
    if (plan.fields.chosen === undefined) delete plan.fields.chosen;
    return plan;
  },
  *chooseAs(you, what, def) {
    if (what === 'a color') { const cs = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' }; const r = yield* this.choose(you, 'color', `${def.name}: choose a colour`, Object.entries(cs).map(([key, label]) => ({ key, label }))); return { color: r[0] }; }
    if (what === 'a creature type') { const all = new Set(); for (const o of Object.values(this.s.objs)) { if (o.def?.types.includes('creature')) o.def.subtypes.forEach(t => all.add(t)); for (const m of JSON.stringify(o.def?.abilities || []).matchAll(/"types":\[[^\]]*"creature"[^\]]*\],"subtypes":(\[[^\]]*\])/g)) JSON.parse(m[1]).forEach(t => all.add(t)); } // also of the tokens these cards make
      const r = yield* this.choose(you, 'creatureType', `${def.name}: choose a creature type`, [...all].sort().map(k => ({ key: k, label: k }))); return { type: r[0] }; }
    if (what === 'an opponent') { const r = yield* this.choose(you, 'opponent', `${def.name}: choose an opponent`, this.opponents(you).map(i => this.opt(pk(i)))); return { player: num(r[0]) }; }
    return {};
  },

  // ---------- counters ----------
  *howManyCounters({ ch, kind, n, entering, cost, by, turn }, field = this.field()) {
    if (n > 0 && ch.rules?.some(r => r.rule === 'no counters' && (r.by === '*' || r.by === kind))) { this.log(`${ch.name} can't have ${kind} counters put on it.`, { rule: '614.17' }); return 0; }
    const opts = [];
    for (const [id, v] of field) v.abilities.forEach((a, i) => { if (a.kind === 'replacement' && a.r === 'counters' && a.s && (a.counter === '*' || a.counter === kind) && !((turn || cost) && a.effectOnly) && (!a.by || (a.by === 'you') === ((by ?? ch.controller) === v.controller)) && (a.s.self ? id === ch.id : matches(a.s.filter, ch, { you: v.controller, self: id }))) opts.push({ key: `${id}/${i}`, id, label: v.name, text: a.text, a }); });
    if (!opts.length || n <= 0) return n;
    let left = opts;
    while (left.length) { // the controller of the affected object chooses, one at a time (616.1)
      const differ = new Set(left.map(o => `${o.a.times}/${o.a.plus}`)).size > 1;
      const k = differ ? (yield* this.choose(ch.controller, 'replacement', `${n} ${kind} counter${n > 1 ? 's' : ''} on ${ch.name}: apply which effect first?`, left))[0] : left[0].key;
      const a = left.find(o => o.key === k).a; n = Math.floor(n * a.times + a.plus); left = left.filter(o => o.key !== k);
    }
    return n;
  },
  /** list: [{to: id or 'p0', kind, n}]. turn: the rules put them there (a Saga's turn, combat damage), not an effect (614.16) */
  *addCounters(list, { by, cost, turn } = {}) {
    const ev = [];
    for (const { to, kind, n } of list) {
      if (isPlayer(to)) { this.playerCounters(num(to), kind, n, by); continue; }
      const c = this.field().get(to); if (!c || n <= 0) continue;
      const m = yield* this.howManyCounters({ ch: c, kind, n, cost, by, turn }); if (m <= 0) continue; const o = this.obj(to);
      const was = o.counters[kind] || 0; o.counters[kind] = was + m; (o.counterTs ||= {})[kind] = this.s.ts++;
      this.log(`${c.name} gets ${m} ${kind} counter${m > 1 ? 's' : ''}.`, { id: to });
      ev.push({ type: 'countersPut', id: to, kind, amount: m, player: by ?? c.controller, ch: c });
      if (kind === 'lore') for (let k = was + 1; k <= was + m; k++) ev.push({ type: 'chapter', id: to, chapter: k, ch: c });
    }
    this.dirty(); this.fire(ev);
  },

  playerCounters(i, kind, n, by = i) {
    const more = []; for (const v of this.field().values()) for (const a of v.abilities) if (a.kind === 'replacement' && a.r === 'counters' && a.player && (a.by ? (a.by === 'you') === (by === v.controller) : v.controller === i)) more.push(a);
    more.sort((a, b) => (kind === 'poison' ? 1 : -1) * (a.plus - b.plus)); for (const a of more) n = Math.floor(n * a.times + a.plus); if (n <= 0) return; // the order that's best for that player
    for (const [c, r] of this.ruleAbilities('noPlayerCounters')) if ((r.who === 'any' || (r.who === 'you') === (c.controller === i)) && (!r.kind || r.kind === kind)) { this.log(`${this.player(i).name} can't get ${kind} counters.`); return; }
    this.player(i)[kind] += n; this.log(`${this.player(i).name} gets ${n} ${kind} counter${n > 1 ? 's' : ''} (${this.player(i)[kind]}).`); this.dirty();
  },
  // ---------- life, cards ----------
  *gainLife(i, n) {
    if (n <= 0 || this.playerRule('noLifeGain', i) || this.playerRule('lifeLocked', i)) return;
    const opts = []; for (const [id, v] of this.field()) v.abilities.forEach((a, k) => { if (a.kind === 'replacement' && a.r === 'gainLife' && v.controller === i) opts.push({ key: `${id}/${k}`, id, label: v.name, text: a.text, a }); });
    let left = opts; while (left.length) { const differ = new Set(left.map(o => `${o.a.times}/${o.a.plus}`)).size > 1; const k = differ ? (yield* this.choose(i, 'replacement', `You would gain ${n} life: apply which effect first?`, left))[0] : left[0].key; const a = left.find(o => o.key === k).a; if (a.draw) { n = -n; break; } n = n * a.times + a.plus; left = left.filter(o => o.key !== k); }
    if (n < 0) { this.log(`${this.player(i).name} draws instead of gaining life.`); return yield* this.draw(i, -n); }
    this.player(i).life += n; this.dirty(); this.log(`${this.player(i).name} gains ${n} life (${this.player(i).life}).`, { life: i }); this.fire([{ type: 'gainLife', player: i, amount: n }]);
  },
  *loseLife(list) { const ev = []; for (const { player, n } of list) if (n > 0 && !this.playerRule('lifeLocked', player)) { this.player(player).life -= n; this.log(`${this.player(player).name} loses ${n} life (${this.player(player).life}).`, { life: player }); ev.push({ type: 'loseLife', player, amount: n }); } this.dirty(); this.fire(ev); },
  *draw(i, n) { // one at a time (121.2)
    if (n >= 2) for (const c of this.field().values()) if (c.controller !== i && c.abilities.some(a => a.kind === 'replacement' && a.r === 'drawMany')) { this.log(`${c.name}: ${this.player(c.controller).name} and ${this.player(i).name} each draw one card instead.`); for (const p of this.order()) if (p === i || p === c.controller) yield* this.draw(p, 1); return; }
    for (let k = 0; k < n; k++) { if (this.player(i).lost || this.s.over) return; yield* this.drawOne(i, new Set()); }
  },
  *drawOne(i, used) {
    const p = this.player(i), s = this.s, opts = [], first = s.step === 'draw' && s.active === i && !this.didThis(i, 'drewInStep');
    if (this.playerRule('drawLimit', i) && this.didThis(i, 'drew') >= 1) { this.log(`${p.name} can't draw another card this turn.`); return; }
    for (const [id, v] of this.field()) v.abilities.forEach((a, k) => {
      if (a.kind !== 'replacement' || a.r !== 'draw' || used.has(`${id}/${k}`)) return;
      if (a.who === 'you' && v.controller !== i || a.who === 'opp' && v.controller === i || a.notFirst && first || a.emptyWin && p.library.length) return;
      opts.push({ key: `${id}/${k}`, id, label: v.name, text: a.text, a, by: v.controller });
    });
    if (!used.has('dredge')) for (const id of p.graveyard) { const d = this.ch(id).abilities.find(a => a.kind === 'dredge'); if (d && p.library.length >= d.n) opts.push({ key: `d${id}`, id, label: `Dredge ${this.name(id)}: mill ${d.n}, return it to your hand`, dredge: d.n }); }
    if (opts.length) {
      const free = opts.every(o => o.dredge); let o = opts[0];
      if (free || opts.length > 1) { const r = yield* this.choose(i, 'draw', `${p.name} would draw a card`, [...(free ? [{ key: 'draw', label: 'Just draw' }] : []), ...opts], { always: true }); o = opts.find(x => x.key === r[0]); }
      if (o) {
        used.add(o.dredge ? 'dredge' : o.key);
        if (o.dredge) { yield* this.mill(i, o.dredge); if (this.obj(o.id)?.zone === 'graveyard') yield* this.moveAll([{ id: o.id, to: 'hand' }]); this.log(`${p.name} dredges ${this.name(s.moved[o.id])}.`, { rule: '702.52a' }); return; }
        if (o.a.emptyWin) { this.log(`${o.label}: ${p.name} wins instead of drawing.`); this.win(i); return; }
        if (o.a.steal) { this.log(`${o.label}: ${this.player(o.by).name} draws instead of ${p.name}.`); return yield* this.drawOne(o.by, used); }
        if (o.a.chains) { this.log(`${o.label}: ${p.name} discards instead of drawing.`); if (!p.hand.length) { yield* this.mill(i, 1); return; } const r = yield* this.choose(i, 'discard', 'Discard a card', p.hand.map(k => this.opt(k)), { always: true }); yield* this.discard(i, r); return yield* this.drawOne(i, used); }
        for (let k = 0; k < o.a.times; k++) yield* this.drawOne(i, new Set(used)); return;
      }
    }
    if (!p.library.length) { p.drewEmpty = true; this.log(`${p.name} tries to draw from an empty library.`, { rule: '704.5b' }); return; }
    const id = this.relocate(p.library[0], 'hand'); this.obj(id).drawnTurn = s.turn; this.log(`${p.name} draws a card.`, { secret: i, secretText: `${p.name} draws ${this.obj(id).def.name}.` });
    this.fire([{ type: 'draw', player: i, id }]);
  },
  *discard(i, ids) { if (ids?.length) { this.log(`${this.player(i).name} discards ${ids.map(k => this.name(k)).join(', ')}.`); return yield* this.moveAll(ids.map(id => ({ id, to: 'graveyard', cause: 'discard', silent: true }))); } return {}; },
  *mill(i, n) { const ids = this.player(i).library.slice(0, n); if (ids.length) this.log(`${this.player(i).name} mills ${ids.map(k => this.name(k)).join(', ')}.`); return yield* this.moveAll(ids.map(id => ({ id, to: 'graveyard', silent: true }))); },
  *sacrificeThese(i, ids) { ids = ids.filter(k => this.field().get(k)?.controller === i && !this.ch(k).rules.some(r => r.rule === "can't be sacrificed")); if (!ids.length) return {}; this.log(`${this.player(i).name} sacrifices ${ids.map(k => this.name(k)).join(', ')}.`); return yield* this.moveAll(ids.map(id => ({ id, to: 'graveyard', cause: 'sacrifice' }))); },
  *destroy(ids, noRegen) { const go = []; for (const id of ids) { const c = this.field().get(id); if (!c) continue; if (c.keywords.has('indestructible')) { this.log(`${c.name} is indestructible.`, { rule: '702.12b' }); continue; } if (!(yield* this.saved(id, noRegen))) go.push(id); } if (this._umbra?.length) { const u = this._umbra; this._umbra = null; yield* this.moveAll(u.filter(i => this.obj(i)).map(id => ({ id, to: 'graveyard' }))); } return yield* this.moveAll(go.map(id => ({ id, to: 'graveyard' }))); },

  // ---------- damage (120) ----------
  /** hits: [{source: characteristics, to, n, combat}] all at the same time */
  *damage(hits) {
    let total = 0; const ev = [], life = [], gain = new Map(), counters = [], poison = [], shields = new Set(); let noPrevent = false;
    for (const v of this.field().values()) if (v.abilities.some(a => a.q === 'noPrevent')) noPrevent = true;
    for (const h of hits) {
      let n = h.n; if (n <= 0) continue; // 120.8
      const t = isPlayer(h.to) ? null : this.field().get(h.to); if (!isPlayer(h.to) && !t) continue;
      const src = h.source;
      if (!noPrevent) {
        if (h.combat && this.s.fog) continue;
        if (h.combat && (src.rules?.some(r => r.rule === 'no combat damage') || t?.rules.some(r => r.rule === 'no combat damage'))) { this.log(`Combat damage from ${src.name} to ${this.name(h.to)} is prevented.`); continue; }
        if (isPlayer(h.to) && this.playerRule('playerProtected', num(h.to))) { this.log(`${this.name(h.to)} has protection from everything: the damage is prevented.`); continue; }
        if (t && this.protectedFrom(t, src)) { this.log(`${t.name} has protection: the damage is prevented.`, { rule: '702.16e' }); continue; }
      }
      const opts = [];
      for (const [id, v] of this.field()) v.abilities.forEach((a, k) => { if (a.kind !== 'replacement' || a.r !== 'damage' || a.combat && !h.combat) return; if (a.toSelf && id !== h.to || a.bySelf && id !== src.id || a.mine && src.controller !== v.controller || a.noncombat && h.combat || a.srcFilter && !matches(a.srcFilter, src, { you: v.controller, self: id }) || a.toFilter && (!t || !matches(a.toFilter, t, { you: v.controller, self: id })) || a.toOpp && (isPlayer(h.to) ? num(h.to) : t.controller) === v.controller || a.color && !src.colors.includes(a.color)) return; if (a.prevent && noPrevent) return; opts.push({ key: `${id}/${k}`, id, label: v.name, text: a.text, a }); });
      if (t?.counters.shield > 0) { if (noPrevent) shields.add(h.to); else opts.push({ key: 'shield', id: h.to, label: 'Shield counter', a: { prevent: true, shield: true } }); } // 122.1c
      let left = opts;
      while (left.length && n > 0) { const differ = new Set(left.map(o => `${o.a.times}/${o.a.plus}/${o.a.prevent}`)).size > 1; const chooser = isPlayer(h.to) ? num(h.to) : t.controller; const k = differ ? (yield* this.choose(chooser, 'replacement', `${n} damage to ${this.name(h.to)}: apply which effect first?`, left))[0] : left[0].key; const a = left.find(o => o.key === k).a; n = a.prevent ? 0 : n * a.times + a.plus; if (a.shield) shields.add(h.to); left = left.filter(o => o.key !== k); }
      if (n <= 0) { this.log(`Damage to ${this.name(h.to)} is prevented.`); continue; }
      const kw = src.keywords || new Set(); total += n;
      if (isPlayer(h.to)) {
        const i = num(h.to), p = this.player(i);
        if (kw.has('infect') || p.life <= 0 && this.playerRule('infectAtZero', i)) poison.push([i, n, src.controller]); else { const lost = this.playerRule('lifeLocked', i) ? 0 : this.playerRule('floor1', i) && p.life - n < 1 ? Math.max(0, p.life - 1) : n; p.life -= lost; if (lost) life.push({ type: 'loseLife', player: i, amount: lost }); }
        if (h.combat) { for (const k of kw) { const m = k.match(/^toxic (\d+)$/); if (m) poison.push([i, +m[1], src.controller]); } const o = this.obj(src.id); if (o?.commander) p.cmdDamage[o.cardId] = (p.cmdDamage[o.cardId] || 0) + n; if (this.s.monarch === i && src.types?.includes('creature')) this.crown = src.controller; }
        ev.push({ type: 'damagedPlayer', player: i, amount: n, combat: !!h.combat, source: src.id, ch: src });
        this.log(`${src.name} deals ${n} damage to ${p.name} (${p.life}).`, { life: i, from: src.id });
      } else {
        const o = this.obj(h.to);
        if (t.types.includes('planeswalker')) o.counters.loyalty = Math.max(0, (o.counters.loyalty || 0) - n);
        if (t.types.includes('battle')) o.counters.defense = Math.max(0, (o.counters.defense || 0) - n);
        if (t.types.includes('creature')) { if (kw.has('wither') || kw.has('infect')) counters.push({ to: h.to, kind: '-1/-1', n }); else o.damage += n; if (kw.has('deathtouch')) o.deathtouched = true; }
        (o.damagedBy ||= []).push(src.id);
        ev.push({ type: 'damaged', id: h.to, amount: n, combat: !!h.combat, source: src.id, ch: t });
        this.log(`${src.name} deals ${n} damage to ${t.name}.`, { from: src.id, id: h.to });
      }
      ev.push({ type: 'damage', source: src.id, ch: src, to: h.to, amount: n, combat: !!h.combat });
      if (kw.has('lifelink')) gain.set(src.controller + '/' + src.id, [src.controller, (gain.get(src.controller + '/' + src.id)?.[1] || 0) + n]);
    }
    for (const [i, n, by] of poison) this.playerCounters(i, 'poison', n, by);
    for (const id of shields) if (this.obj(id)) { this.obj(id).counters.shield--; this.log(`${this.name(id)} loses a shield counter.`, { rule: '122.1c' }); } // one for all the damage dealt at this moment
    this.dirty(); if (counters.length) yield* this.addCounters(counters, { turn: hits.every(h => h.combat) });
    this.fire([...ev, ...life]);
    for (const [i, n] of gain.values()) yield* this.gainLife(i, n);
    if (this.crown !== undefined) { const w = this.crown; this.crown = undefined; this.becomeMonarch(w); }
    return total;
  },
  becomeMonarch(i) { if (this.s.monarch === i) return; this.s.monarch = i; this.log(`${this.player(i).name} becomes the monarch.`); this.fire([{ type: 'monarch', player: i }]); },

  // ---------- tokens ----------
  *makeTokens(you, def, n, { tapped, attacking, kw = [], ctx } = {}) {
    const field = this.field();
    for (const v of field.values()) for (const a of v.abilities) if (a.kind === 'replacement' && a.r === 'tokens' && (v.controller === you || a.who === 'any') && (!a.creature || def.types.includes('creature'))) n *= a.times;
    if (kw.length) def = { ...def, abilities: [...def.abilities, ...kw.map(keyword).flatMap(fullKeyword)] };
    const ids = []; const before = field, ev = [];
    const plans = [];
    for (let k = 0; k < Math.min(n, 500); k++) {
      const id = this.make({ cardId: this.s.nextCard++, def, owner: you, controller: you, token: true }, 'exile'); const m = { id, to: 'battlefield', tapped }, plan = yield* this.howItEnters(m, before);
      if (!plan || (plan.def || def).subtypes.includes('Aura') && m.attachTo == null) { this.s.zones.exile.splice(this.s.zones.exile.indexOf(id), 1); delete this.s.objs[id]; continue; } // 303.4g
      plan.at = m.attachTo; ids.push(id); plans.push(plan);
    }
    const out = [];
    ids.forEach((id, k) => { const o = this.obj(id), l = this.s.zones.exile; if (def.roomDefs) { o.roomDefs = def.roomDefs; o.doors = def.roomDefs.map(() => false); } l.splice(l.indexOf(id), 1); o.zone = 'battlefield'; this.s.zones.battlefield.push(id); o.since = this.s.ts++; o.controller0 = you; o.tapped = plans[k].tapped; if (plans[k].def) o.def = plans[k].def; for (const [c, v] of Object.entries(plans[k].counters)) if (v > 0) o.counters[c] = v; Object.assign(o, plans[k].fields); o.attachedTo = plans[k].at ?? null; if (attacking && this.s.combat) o.attacking = attacking; out.push(id); });
    this.dirty();
    if (n) this.log(`${this.player(you).name} makes ${n > 1 ? n + ' ' : 'a '}${def.name || (def.down ? 'nameless 2/2' : 'Room')}${n > 1 && !/Token$/.test(def.name) ? ' tokens' : n > 1 ? 's' : ''}.`, { id: out[0] });
    for (const id of out) { const c = this.ch(id); ev.push({ type: 'enters', id, ch: c, from: null }, { type: 'tokenMade', id, player: you, ch: c }); for (const [k, v] of Object.entries(this.obj(id).counters)) ev.push({ type: 'countersPut', id, kind: k, amount: v, player: you, ch: c }); for (let k = 1; k <= (c.counters.lore || 0); k++) ev.push({ type: 'chapter', id, chapter: k, ch: c }); }
    this.fire(ev, before); return out;
  },

  // ---------- continuous effects that last ----------
  addFx(you, source, ids, mods, until, held) { this.s.fx.push({ id: this.s.nextId++, ts: this.s.ts++, you, source, ids, mods, until, held }); this.dirty(); },

  // ---------- what a reference means ----------
  /** What "it", "that creature" and "they" stand for right now. "Sacrifice this. If you do, return that card": that card is still the earlier one. */
  itOf(r, ctx) { return r?.many && ctx.each && ctx.it === ctx.each.at ? ctx.each.ids : r?.that && ctx.sac && ctx.it === ctx.sac.at ? ctx.sac.ids : r?.that && ctx.it === ctx.own && ctx.prev?.length ? ctx.prev : ctx.it || []; },
  objsOf(r, ctx) {
    if (!r) return [];
    const follow = id => { let k = id, g = 0; while (ctx.map && ctx.map[k] != null && !this.obj(k) && g++ < 9) k = ctx.map[k]; return k; };
    switch (r.ref) {
      case 'self': return [follow(ctx.self)].filter(k => this.obj(k));
      case 'it': return this.itOf(r, ctx).map(follow).filter(k => this.obj(k));
      case 'target': return (ctx.targets?.[r.i] || []).filter(k => !isPlayer(k)).map(follow).filter(k => this.obj(k));
      case 'attacked': return ctx.attacked != null && !isPlayer(ctx.attacked) && this.obj(ctx.attacked) ? [ctx.attacked] : [];
      case 'attached': { const k = this.obj(ctx.self)?.attachedTo ?? ctx.src?.attachedTo; return this.obj(k) ? [k] : []; }
      case 'each': return r.zone === 'stack' ? this.s.zones.stack.filter(i => i !== ctx.stackId && this.obj(i).kind === 'card' && matches(r.filter, this.ch(i), this.fctx(ctx))) : this.permanents(r.filter, ctx).map(c => c.id);
      case 'chosen': return r.ids.filter(k => this.obj(k));
      default: return [];
    }
  },
  playersOf(r, ctx) {
    switch (r?.ref) {
      case 'you': return [ctx.you];
      case 'players': return this.order();
      case 'opponents': return this.opponents(ctx.you);
      case 'it': return r.many && ctx.that != null && !this.player(ctx.that).lost ? [ctx.that] : []; // "they lose 2 life"
      case 'thatPlayer': return ctx.that != null && !this.player(ctx.that).lost ? [ctx.that] : [];
      case 'attacked': return isPlayer(ctx.attacked) ? [num(ctx.attacked)] : [];
      case 'defending': return ctx.defending != null ? [ctx.defending] : [];
      case 'target': return (ctx.targets?.[r.i] || []).filter(isPlayer).map(num);
      case 'controllerOf': case 'ownerOf': { const id = this.itOf(r.of, ctx)[0]; if (id == null) return []; const c = this.ch(id) || this.s.lki[id]; return c ? [r.ref === 'ownerOf' ? c.owner : c.controller] : []; }
      default: return [];
    }
  },

  // ---------- resolving (608) ----------
  *resolveTop() {
    const s = this.s, id = s.zones.stack.at(-1), o = this.obj(id), c = this.ch(id);
    const effect = o.effect || o.ability?.effect || o.def?.abilities.find(a => a.kind === 'spell')?.effect;
    const ctx = { map: {}, it: [], ...o.ctx, you: o.controller, self: o.kind === 'ability' ? o.ctx?.self ?? o.source : id, x: o.x ?? o.ctx?.x, targets: o.targets, division: o.division, kicked: o.kicked, stackId: id };
    if (o.kind === 'ability') ctx.src = (this.obj(o.source)?.zone === 'battlefield' && this.ch(o.source)) || this.s.lki[o.source] || o.ctx?.src; else ctx.src = c;
    if (o.kind === 'ability' && !ctx.it?.length) { const on = /\b(?:enchanted|equipped) /i.test(o.ability.text || '') ? this.obj(ctx.self)?.attachedTo ?? ctx.src?.attachedTo : null; ctx.it = [on ?? ctx.self]; } // with nothing else mentioned, "it" is the source, or what the source is attached to
    // 608.2b: targets are checked again
    if (o.targets?.length && o.targets.flat().length) {
      const legal = this.stillLegal(o, effect, ctx);
      if (!legal.flat().length && o.def?.bestowBase) { o.def = o.def.bestowBase; o.targets = null; this.dirty(); this.log(`${o.def.name}'s target is gone, so it resolves as a creature.`, { rule: '702.103e' }); yield* this.moveAll([{ id, to: 'battlefield', controller: o.controller }]); return; }
      if (!legal.flat().length) { this.log(`${c.name} doesn't resolve: its target${o.targets.flat().length > 1 ? 's are' : ' is'} no longer legal.`, { rule: '608.2b' }); if (o.kind === 'ability' || o.isCopy) this.offStack(id); else yield* this.moveAll([{ id, to: 'graveyard' }]); return; }
      ctx.targets = legal;
    }
    if (o.kind === 'ability') {
      if (o.ability.cond && !this.cond(o.ability.cond, ctx)) { this.log(`${o.name}: the "if" is no longer true, so nothing happens.`, { rule: '603.4' }); this.offStack(id); return; }
      this.log(`${o.name}'s ability resolves.`, { resolves: id });
      yield* this.carryOut(o.ability, effect, ctx, o.name); this.offStack(id);
      return;
    }
    const def = o.faceDown ? downDef(o.down) : o.def, permanent = def.types.some(t => PERMANENT.includes(t));
    this.log(`${o.faceDown ? 'The face-down creature' : def.name} resolves.`, { resolves: id });
    if (permanent) {
      const attachTo = def.subtypes.includes('Aura') ? ctx.targets[0][0] : null;
      if (o.isCopy) { this.offStackCopyToToken(id); }
      yield* this.moveAll([{ id, to: 'battlefield', controller: o.controller, attachTo, faceDown: o.faceDown, down: o.down }]);
      return;
    }
    const spell = def.abilities.find(a => a.kind === 'spell');
    yield* this.carryOut(spell || { text: '' }, spell ? effect : { targets: [], steps: [] }, ctx, def.name);
    if (this.obj(id)?.zone === 'stack') { if (o.isCopy) this.offStack(id); else yield* this.moveAll([{ id, to: o.adventure ? 'exile' : 'graveyard', back: !!o.kicked && def.abilities.some(a => a.kind === 'kicker' && a.name === 'buyback') }]); }
    if (o.adventure) { const n = this.s.moved[id]; if (this.obj(n)?.zone === 'exile') this.obj(n).onAdventure = true; }
  },
  offStackCopyToToken(id) { const o = this.obj(id); o.token = true; },
  *carryOut(ability, effect, ctx, name) {
    if (!effect) { // the table does this one by hand
      yield* this.ask({ kind: 'byHand', player: ctx.you, title: `Do this by hand: ${name}`, text: ability.effectText || ability.text, source: ctx.self, targets: ctx.targets, cards: ctx.it });
      return;
    }
    yield* this.steps(effect.steps, ctx);
  },
  *steps(list, ctx) { for (const st of list) { if (this.s.over) return; yield* this.doStep(st, ctx); } },

  *doStep(st, ctx) {
    if (st.what?.ref === 'choose') { // chosen now, not targeted
      const w = st.what, l = this.permanents(w.filter, ctx), r = l.length ? yield* this.choose(ctx.you, 'pick', `Choose ${w.text}`, l.map(c => this.opt(c.id)), { min: w.min, max: w.max }) : []; ctx.it = [...r]; ctx.did = r.length > 0; st = { ...st, what: { ref: 'chosen', ids: r } };
    }
    const s = this.s, you = ctx.you, n = a => Math.max(0, this.num(a, ctx)), signed = a => this.num(a, ctx);
    const objs = () => { const k = this.objsOf(st.what, ctx); if (st.what?.ref === 'target' || st.what?.ref === 'self') { const own = st.what.ref === 'self'; if (own && ctx.it !== ctx.own) ctx.prev = ctx.it; ctx.it = own ? [ctx.self] : ctx.targets[st.what.i] || []; if (own) ctx.own = ctx.it; } else if (st.what?.ref === 'each') ctx.each = { ids: k, at: ctx.it }; return k; };
    const field = () => objs().filter(k => this.obj(k).zone === 'battlefield');
    const players = r => { const p = this.playersOf(r, ctx); if (r?.ref === 'target' && p.length) ctx.that = p[0]; return p; };
    const gone = m => { ctx.tally = { ...ctx.tally, gone: Object.keys(m).map(k => s.lki[k]).filter(Boolean) }; };
    switch (st.do) {
      case 'damage': {
        if (st.source.ref === 'each') { const hits = []; for (const k of this.objsOf(st.source, ctx)) { ctx.it = [k]; const a = n(st.amount); for (const r of st.to) { for (const p of players(r)) hits.push({ source: this.ch(k), to: pk(p), n: a }); if (!['you', 'thatPlayer', 'players', 'opponents', 'defending', 'controllerOf', 'ownerOf'].includes(r.ref)) for (const o of this.objsOf(r, ctx)) hits.push({ source: this.ch(k), to: o, n: a }); } } return yield* this.damage(hits); } // every one of them is a source, all at once
        const src = st.source.ref === 'self' ? ctx.src || this.ch(ctx.self) : this.ch(this.objsOf(st.source, ctx)[0] ?? ctx.it?.[0]); if (!src) return;
        const source = st.source.ref === 'self' && this.obj(ctx.self) && this.ch(ctx.self) || src, hits = [], amt = n(st.amount);
        const go = (to, a) => { for (const r of to) { if (r.ref === 'target') ctx.it = (ctx.targets?.[r.i] || []).filter(k => !isPlayer(k)); const many = r.many && this.objsOf(r, ctx).some(k => this.obj(k).zone === 'battlefield'); if (!many) for (const p of players(r)) hits.push({ source, to: pk(p), n: a }); if (r.ref === 'thatPlayer' || !['you', 'players', 'opponents', 'defending', 'controllerOf', 'ownerOf'].includes(r.ref)) for (const k of this.objsOf(r, ctx)) hits.push({ source, to: k, n: a }); } };
        go(st.to, amt); if (st.also) go(st.also.to, n(st.also.amount));
        const dealt = yield* this.damage(hits); ctx.tally = { ...ctx.tally, dealt }; return;
      }
      case 'damageDivided': return yield* this.damage((ctx.targets[st.i] || []).map(k => ({ source: ctx.src, to: k, n: ctx.division?.[k] || 0 })));
      case 'draw': for (const p of players(st.who)) yield* this.draw(p, n(st.amount)); return;
      case 'gainLife': for (const p of players(st.who)) yield* this.gainLife(p, n(st.amount)); return;
      case 'loseLife': { const sum = () => s.players.reduce((k, p) => k + p.life, 0), was = sum(); yield* this.loseLife(players(st.who).map(p => ({ player: p, n: Math.max(0, this.num(st.amount, { ...ctx, who: p })) }))); ctx.tally = { ...ctx.tally, lost: Math.max(0, was - sum()) }; return; }
      case 'discard': {
        const picks = [];
        for (const p of players(st.who)) { const h = this.player(p).hand; if (st.amount === 'all') { picks.push([p, [...h]]); continue; } const k = Math.min(n(st.amount), h.length); if (!k) continue; if (st.random) { const c = [...h]; this.shuffleList(c); picks.push([p, c.slice(0, k)]); } else picks.push([p, yield* this.choose(p, 'discard', `Discard ${k}`, h.map(i => this.opt(i)), { min: k, max: k })]); }
        const all = picks.flatMap(x => x[1]); for (const [p, ids] of picks) if (ids.length) this.log(`${this.player(p).name} discards ${ids.map(k => this.name(k)).join(', ')}.`);
        ctx.did = all.length > 0; ctx.tally = { ...ctx.tally, discarded: all.length }; if (all.length) yield* this.moveAll(all.map(id => ({ id, to: 'graveyard', cause: 'discard', silent: true })), ctx); return;
      }
      case 'mill': for (const p of players(st.who)) { const m = yield* this.mill(p, n(st.amount)); ctx.it = Object.values(m); } return;
      case 'scry': case 'surveil': return yield* this.lookTop(you, n(st.amount), st.do);
      case 'token': { const def = this.sized(st.token.def, st.x !== undefined ? n(st.x) : ctx.x ?? 0); for (const p of st.who ? players(st.who) : [you]) ctx.it = yield* this.makeTokens(p, def, n(st.amount), { tapped: st.token.tapped, attacking: st.token.attacking ? this.obj(ctx.self)?.attacking ?? this.anyAttack(p) : null }); return; }
      case 'tokenCopy': { const k = this.objsOf(st.of, ctx)[0], d = (this.obj(k)?.zone === 'battlefield' ? this.copyDef(k) : this.lkiDef(ctx, st.of) || this.obj(k)?.def); if (!d) return; for (const p of players(st.who)) ctx.it = yield* this.makeTokens(p, exceptDef(d, st.except), n(st.amount), { tapped: st.tapped, kw: st.kw }); return; }
      case 'proliferate': { const o = [...this.s.players.filter(p => !p.lost && (p.poison || p.energy)).map(p => this.opt(pk(p.i))), ...[...this.field().values()].filter(c => Object.values(c.counters).some(v => v > 0)).map(c => this.opt(c.id))]; const r = yield* this.choose(you, 'proliferate', 'Proliferate: choose any number', o, { min: 0, max: o.length }); for (const k of r) if (isPlayer(k)) { const p = this.player(num(k)); if (p.poison) p.poison++; if (p.energy) p.energy++; } yield* this.addCounters(r.filter(k => !isPlayer(k)).flatMap(k => Object.entries(this.obj(k).counters).filter(e => e[1] > 0).map(e => ({ to: k, kind: e[0], n: 1 }))), { by: you }); this.fire([{ type: 'proliferate', player: you }]); return; }
      case 'destroy': { const m = yield* this.destroy(field(), st.noRegen); Object.assign(ctx.map, m); gone(m); return; }
      case 'exile': { const m = yield* this.moveAll(objs().map(id => ({ id, to: 'exile' })), ctx); gone(m); if (ctx.self != null) { const k = Object.values(m).filter(i => this.obj(i)?.zone === 'exile'); if (k.length) (s.linked[ctx.self] ||= []).push(...k); } return; } // "the exiled card" later means these (607.2a)
      case 'special': return yield* this.special(st, ctx);
      case 'exileUntil': { // 610.3: if the source is already gone, nothing happens
        if (this.obj(ctx.self)?.zone !== 'battlefield') return; const m = yield* this.moveAll(field().map(id => ({ id, to: 'exile' })), ctx); if (Object.keys(m).length) s.until.push({ source: ctx.self, cards: Object.values(m) }); return;
      }
      case 'exileTop': for (const p of players(st.who)) { const m = yield* this.moveAll(this.player(p).library.slice(0, n(st.amount)).map(id => ({ id, to: 'exile' })), ctx); ctx.it = Object.values(m); } return;
      case 'exileGraveyard': yield* this.moveAll(players(st.who).flatMap(p => this.player(p).graveyard).map(id => ({ id, to: 'exile' })), ctx); return;
      case 'putOnto': yield* this.moveAll(objs().filter(k => !this.obj(k).token || this.obj(k).zone === 'battlefield').map(id => ({ id, to: 'battlefield', controller: st.under === 'you' ? you : this.obj(id).owner, tapped: st.tapped, counters: st.counters })), ctx); return;
      case 'toHand': yield* this.moveAll(objs().map(id => ({ id, to: 'hand' })), ctx); return;
      case 'toLibrary': yield* this.moveAll(objs().map(id => ({ id, to: 'library', where: st.where })), ctx); return;
      case 'tap': this.tapAll(field()); return;
      case 'untap': this.untapAll(field()); return;
      case 'tapOrUntap': for (const id of field()) { const r = yield* this.choose(you, 'may', `${this.name(id)}: tap or untap?`, [{ key: 'tap', label: 'Tap' }, { key: 'untap', label: 'Untap' }]); r[0] === 'tap' ? this.tapAll([id]) : this.untapAll([id]); } return;
      case 'removeFromCombat': for (const id of field()) this.removeFromCombat(id); return;
      case 'stun': for (const id of field()) this.obj(id).stunned = true; return;
      case 'pump': { const ids = field(); const p = signed(st.p), t = signed(st.t), mods = []; if (p || t) mods.push({ layer: '7c', p, t }); for (const k of st.kw || []) mods.push({ layer: 6, add: keyword(k) }); if (ids.length && mods.length) this.addFx(you, ctx.self, ids, mods, 'eot'); return; }
      case 'rule': { const ids = field(); if (ids.length) this.addFx(you, ctx.self, ids, [{ layer: 6, rule: st.rule }], 'eot'); return; }
      case 'become': {
        const ids = field(), mods = [];
        if (st.types) mods.push({ layer: 4, addTypes: st.types, creatureSubs: st.subs }); if (st.addTypes) mods.push({ layer: 4, addTypes: st.addTypes, addSubs: st.addSubs });
        if (st.colors?.length || st.noColor && !st.keepColor && st.types) mods.push({ layer: 5, colors: st.colors || [] });
        if (st.loseAll) mods.push({ layer: 6, loseAll: true }); for (const k of st.kw || []) mods.push({ layer: 6, add: keyword(k) });
        if (st.pt) mods.push({ layer: '7b', p: st.pt[0], t: st.pt[1] });
        if (ids.length) this.addFx(you, ctx.self, ids, mods, st.eot ? 'eot' : null); return;
      }
      case 'amass': { // (701.47) an Army grows; without one, a 0/0 arrives first
        const mine = () => [...this.field().values()].filter(c => c.controller === you && c.types.includes('creature') && c.subtypes.includes('Army')).map(c => c.id);
        if (!mine().length) yield* this.makeTokens(you, tokenDef({ colors: ['B'], types: ['creature'], subtypes: [st.sub, 'Army'], power: 0, toughness: 0 }), 1, {});
        const l = mine(); if (!l.length) return; const id = l.length === 1 ? l[0] : (yield* this.choose(you, 'army', 'Which Army grows?', l.map(i => this.opt(i))))[0]; if (id === undefined) return;
        yield* this.addCounters([{ to: id, kind: '+1/+1', n: n(st.amount) }], { by: you }); if (!this.ch(id)?.subtypes.includes(st.sub)) this.addFx(you, ctx.self, [id], [{ layer: 4, addTypes: [], addSubs: [st.sub] }], null); ctx.it = [id]; return;
      }
      case 'counters': yield* this.addCounters(field().map(k => ({ to: k, kind: st.kind, n: st.what.ref === 'each' && st.amount?.of?.ref === 'it' ? Math.max(0, this.num(st.amount, { ...ctx, it: [k] })) : n(st.amount) })), { by: you }); return;
      case 'doubleCounters': yield* this.addCounters(field().map(k => ({ to: k, kind: st.kind, n: this.obj(k).counters[st.kind] || 0 })), { by: you }); return;
      case 'removeCounters': for (const k of field()) { const c = this.obj(k).counters; c[st.kind] = st.amount === 'all' ? 0 : Math.max(0, (c[st.kind] || 0) - n(st.amount)); } this.dirty(); return;
      case 'counter': for (const id of objs()) { const o = this.obj(id); if (o?.zone !== 'stack') continue; if (st.unless && (yield* this.mayPayMana(o.controller, st.unless, `Pay ${st.unless} so that ${this.name(id)} isn't countered?`))) continue; yield* this.counterIt(id); } return;
      case 'sacrificeIt': { const k = field(); for (const p of new Set(k.map(i => this.ch(i).controller))) if (p === you) yield* this.sacrificeThese(p, k.filter(i => this.ch(i).controller === p)); return; }
      case 'sacrifice': {
        const all = []; ctx.did = false;
        for (const p of players(st.who)) { const o = this.permanents({ ...st.filter, ctrl: undefined }, { you: p, self: ctx.self }).filter(c => c.controller === p); const k = Math.min(o.length, n(st.amount)); if (k) all.push([p, yield* this.choose(p, 'sacrifice', `Sacrifice ${k}`, o.map(c => this.opt(c.id)), { min: k, max: k })]); }
        const ids = all.flatMap(x => x[1]); if (ids.length) { ctx.did = true; ctx.sacrificed = this.ch(ids[0]); ctx.sac = { ids, at: ctx.it }; for (const [p, k] of all) this.log(`${this.player(p).name} sacrifices ${k.map(i => this.name(i)).join(', ')}.`); gone(yield* this.moveAll(ids.map(id => ({ id, to: 'graveyard', cause: 'sacrifice' })))); } return;
      }
      case 'fight': { const a = this.objsOf(st.a, ctx)[0], b = this.objsOf(st.b, ctx)[0]; if (!a || !b || a === b || ![a, b].every(k => this.field().get(k)?.types.includes('creature'))) return; const x = this.ch(a), y = this.ch(b); return yield* this.damage([{ source: x, to: b, n: x.power }, { source: y, to: a, n: y.power }]); }
      case 'mana': for (const p of st.who ? players(st.who) : [you]) yield* this.addMana(p, st, ctx); return;
      case 'search': return yield* this.search(you, st, ctx);
      case 'shuffle': this.shuffleLibrary(you); return;
      case 'fromHands': { const put = []; for (const p of this.order()) { const o = this.player(p).hand.filter(i => matches({ ...st.filter, card: undefined }, this.ch(i), { you: p, self: ctx.self })); if (!o.length) continue; const r = yield* this.choose(p, 'fromHand', 'Put a card from your hand onto the battlefield?', o.map(i => this.opt(i)), { min: 0, max: 1 }); put.push(...r.map(id => ({ id, to: 'battlefield', controller: p }))); } if (put.length) ctx.it = Object.values(yield* this.moveAll(put)); return; } // chosen in turn order, put down together (101.4)
      case 'fromHand': { const o = this.player(you).hand.filter(i => matches({ ...st.filter, card: undefined }, this.ch(i), { you, self: ctx.self })); const r = yield* this.choose(you, 'fromHand', 'Put a card from your hand onto the battlefield?', o.map(i => this.opt(i)), { min: 0, max: 1 }); if (r.length) { const m = yield* this.moveAll(r.map(id => ({ id, to: 'battlefield', controller: you, tapped: st.tapped }))); ctx.it = Object.values(m); } return; }
      case 'control': { const ids = field(); if (ids.length) { this.addFx(you, ctx.self, ids, [{ layer: 2, control: you }], st.eot ? 'eot' : st.whileSource ? 'source' : null, st.held); this.field(); for (const i of ids) this.log(`${this.player(you).name} gains control of ${this.name(i)}.`); } return; }
      case 'attach': { const t = this.objsOf(st.to, ctx)[0]; if (t && this.obj(ctx.self)?.zone === 'battlefield') { const o = this.obj(ctx.self); if (o.attachedTo !== t) { o.attachedTo = t; o.ts = s.ts++; this.dirty(); this.log(`${this.name(ctx.self)} is attached to ${this.name(t)}.`); } } return; }
      case 'manifest': { const out = []; for (const p of players(st.who)) out.push(...(yield* this.manifestTop(p, n(st.amount), st.how, st.dread))); ctx.it = out; return; }
      case 'turnUp': for (const id of field()) yield* this.turnUp(id); return;
      case 'turnDown': for (const id of field()) this.turnDown(id); return;
      case 'controlTurn': if (st.extra) { const t = s.turnControl.at(-1); if (t?.by === you) t.extra = true; } else for (const p of players(st.who)) { s.turnControl.push({ player: p, by: you }); this.log(`${this.player(you).name} will control ${this.player(p).name}'s next turn.`); } return;
      case 'transform': for (const id of field()) { const o = this.obj(id); if (!o.faceDown && o.defs?.length > 1 && /transform|meld/.test(o.def.layout || '')) { o.def = o.defs[o.def.face ? 0 : 1]; this.dirty(); this.log(`It transforms into ${o.def.name}.`); this.fire([{ type: 'transforms', id, ch: this.ch(id) }]); } } return;
      case 'regenerate': for (const id of field()) this.obj(id).regen = (this.obj(id).regen || 0) + 1; return;
      case 'fog': s.fog = true; this.log('Combat damage is prevented this turn.'); return;
      case 'copySpell': { const k = { self: ctx.self, it: ctx.it?.[0] }[st.what.ref] ?? this.objsOf(st.what, ctx)[0] ?? ctx.stackSpell; if (this.spellOf(k)) for (let i = 0, m = n(st.amount); i < Math.min(m, 100); i++) yield* this.copySpell(k, you); return; }
      case 'cascade': return yield* this.cascade(you, ctx);
      case 'mark': { const o = this.obj(ctx.self); if (o) (o.marks ||= {})[st.mark] = true; return; }
      case 'lose': for (const p of players(st.who)) this.lose(p, 'an effect says so'); return;
      case 'win': this.win(you); return;
      case 'extraTurn': s.extraTurns.push(you); this.log(`${this.player(you).name} will take an extra turn.`); return;
      case 'extraLand': this.player(you).extraLands++; return;
      case 'extraCombat': if (st.needMain && !/^main/.test(s.step)) return; s.extraPhases.push(st.main ? ['combat', 'main2'] : ['combat']); return;
      case 'explore': for (const id of field()) yield* this.explore(id); return;
      case 'monarch': this.becomeMonarch(you); return;
      case 'poison': for (const p of players(st.who)) this.playerCounters(p, 'poison', n(st.amount), you); return;
      case 'energy': this.playerCounters(you, 'energy', st.amount); return;
      case 'emblem': { const def = { name: `${ctx.src?.name || 'Planeswalker'} emblem`, cost: '', colors: [], supertypes: [], types: ['emblem'], subtypes: [], text: st.text }; def.abilities = parseText(cap(st.text), def); this.make({ cardId: s.nextCard++, def, owner: you, controller: you, emblem: true }, 'command'); this.log(`${this.player(you).name} gets an emblem: ${st.text}`); return; }
      case 'delay': s.delayed.push({ at: st.at, your: st.your, made: `${s.turn}/${s.step}`, controller: you, source: ctx.self, name: ctx.src?.name || this.name(ctx.self), ch: ctx.src, ability: { text: `At the beginning of the next ${st.at === 'end' ? 'end step' : 'upkeep'}, ${st.text}`, effect: { targets: [], steps: st.steps } }, ctx: { ...ctx, targets: ctx.targets } }); return;
      case 'if': if (this.cond(st.cond, ctx)) yield* this.steps(st.steps, ctx); return;
      case 'may': {
        if (yield* this.yes(you, st.text + '?', { source: ctx.self, cards: ctx.it, step: st, ctx })) { ctx.did = undefined; yield* this.steps(st.steps, ctx); if (ctx.did !== false) yield* this.steps(st.then, ctx); } else if (st.otherwise) yield* this.steps(st.otherwise, ctx); return;
      }
      case 'mayPay': if (yield* this.mayPayMana(you, st.cost, `Pay ${st.cost}?`, ctx, st)) yield* this.steps(st.then, ctx); else if (st.otherwise) yield* this.steps(st.otherwise, ctx); return;
      default: throw new Error('No code for step ' + st.do);
    }
  },
  sized(def, x) { return def.power === 'X' || def.toughness === 'X' ? { ...def, power: def.power === 'X' ? x : def.power, toughness: def.toughness === 'X' ? x : def.toughness } : def; },
  anyAttack(p) { const a = [...this.field().values()].find(c => c.controller === p && c.attacking); return a ? this.obj(a.id).attacking : null; },
  /** What it could be copied as when it left the battlefield (608.2h): a token that's gone, or a Clone that was something else. */
  lkiDef(ctx, r) { const id = r.ref === 'self' ? ctx.self : r.ref === 'target' ? ctx.targets?.[r.i]?.[0] : r.ref === 'it' ? this.itOf(r, ctx)[0] : null; return this.s.lki[id]?.copied || null; },
  *mayPayMana(p, cost, title, ctx, step) {
    if (!this.canPay(p, readCost(cost, ctx?.x ?? 0))) return false;
    if (!(yield* this.yes(p, title, step ? { step, ctx } : {}))) return false;
    return yield* this.payMana(p, readCost(cost, ctx?.x ?? 0), title);
  },
  *counterIt(id) {
    const o = this.obj(id), name = this.name(id); if (o.kind === 'ability') { this.log(`${o.name}'s ability is countered.`); this.offStack(id); return; }
    if (o.noCounter || !o.faceDown && o.def.abilities.some(a => a.kind === 'cantCounter' || a.kind === 'static' && a.mods?.some(m => m.rule === "can't be countered"))) { this.log(`${cap(name)} can't be countered.`); return; }
    for (const [c, r] of this.ruleAbilities('noCounter')) if (c.controller === o.controller && matches({ ...r.filter, spell: undefined }, this.ch(id), { you: c.controller, self: c.id, chosenType: this.obj(c.id)?.chosen?.type })) { this.log(`${cap(name)} can't be countered (${c.name}).`); return; }
    this.log(`${cap(name)} is countered.`); if (o.isCopy) this.offStack(id); else yield* this.moveAll([{ id, to: 'graveyard' }]);
  },
  *lookTop(you, n, how) {
    const lib = this.player(you).library, top = lib.slice(0, n); if (!top.length) return;
    const other = how === 'scry' ? 'the bottom' : 'your graveyard';
    const away = yield* this.choose(you, how, `${cap(how)} ${n}: put which on ${how === 'scry' ? 'the bottom' : 'into your graveyard'}? The rest stay on top.`, top.map(i => this.opt(i)), { min: 0, max: top.length, ordered: how === 'scry' });
    let keep = top.filter(i => !away.includes(i)); if (keep.length > 1) keep = yield* this.choose(you, 'orderTop', 'Choose the order. The first you pick is on top.', keep.map(i => this.opt(i)), { min: keep.length, max: keep.length, ordered: true });
    const p = this.player(you); p.library = [...keep, ...p.library.filter(i => !top.includes(i)), ...(how === 'scry' ? away : [])]; this.dirty();
    if (how === 'surveil' && away.length) { p.library = [...keep, ...away, ...p.library.filter(i => !top.includes(i))]; yield* this.moveAll(away.map(id => ({ id, to: 'graveyard' }))); }
    this.log(`${p.name} ${how === 'scry' ? 'scries' : 'surveils'} ${n}: ${away.length} to ${other}.`); this.fire([{ type: how, player: you, amount: n }]);
  },
  *explore(id) {
    const c = this.ch(id), you = c.controller, top = this.player(you).library[0]; if (top == null) { yield* this.addCounters([{ to: id, kind: '+1/+1', n: 1 }]); }
    else { const t = this.ch(top); this.log(`${c.name} explores and reveals ${t.name}.`); if (t.types.includes('land')) yield* this.moveAll([{ id: top, to: 'hand' }]); else { yield* this.addCounters([{ to: id, kind: '+1/+1', n: 1 }]); if (yield* this.yes(you, `Put ${t.name} into your graveyard?`, { cards: [top] })) yield* this.moveAll([{ id: top, to: 'graveyard' }]); } }
    this.fire([{ type: 'explores', id, ch: c }]);
  },
  shuffleLibrary(you) { this.shuffleList(this.player(you).library); this.dirty(); this.log(`${this.player(you).name} shuffles.`); this.fire([{ type: 'shuffle', player: you }]); },

  /** Searching a library (701.23). While it goes on, some cards may be cast from it. */
  *search(you, st, ctx) {
    const s = this.s, p = this.player(you);
    if (this.playerRule('noSearch', you)) { this.log(`${p.name} can't search.`); this.shuffleLibrary(you); return; }
    const outer = s.searching; s.searching = you; let found = [];
    this.fire([{ type: 'search', player: you }]);
    for (;;) {
      const ok = p.library.filter(i => st.any || matches({ ...st.filter, card: undefined }, this.ch(i), { you, self: ctx.self, x: ctx.x }));
      const wurms = p.library.filter(i => this.obj(i).def.abilities.some(a => a.q === 'castWhileSearching') && this.canCast(you, i));
      const max = Math.max(0, this.num(st.amount, ctx));
      const a = yield* this.ask({ kind: 'choose', what: 'search', player: you, title: `Search ${st.say || 'your library'}${max > 1 ? ` (up to ${max})` : ''}`, options: [...ok.map(i => this.opt(i)), ...wurms.map(i => ({ key: 'cast:' + i, id: i, label: `Cast ${this.name(i)} now`, cast: true }))], min: st.any && ok.length ? Math.min(1, max) : 0, max: Math.max(max, wurms.length ? 1 : 0), library: [...p.library], check: k => k.some(x => String(x).startsWith('cast:')) && k.length > 1 ? 'Cast first, then keep searching.' : k.length > max && !k.some(x => String(x).startsWith('cast:')) ? `Pick at most ${max}.` : null });
      const cast = a.pick.find(k => String(k).startsWith('cast:'));
      if (cast) { yield* this.cast(you, +String(cast).slice(5), {}); continue; } // stays on the stack; the search goes on
      found = a.pick.map(Number); break;
    }
    s.searching = outer;
    if (st.to === 'top') { this.shuffleList(p.library); for (const f of found) { p.library.splice(p.library.indexOf(f), 1); p.library.unshift(f); } this.dirty(); this.log(`${p.name} puts a card on top.`); this.fire([{ type: 'shuffle', player: you }]); return; }
    if (found.length) { if (st.reveal || st.to === 'battlefield') this.log(`${p.name} finds ${found.map(i => this.name(i)).join(', ')}.`); else this.log(`${p.name} finds ${found.length} card${found.length > 1 ? 's' : ''}.`); const down = st.split && found.length > 1 ? yield* this.choose(you, 'split', 'Put which one onto the battlefield? The other goes to your hand.', found.map(i => this.opt(i))) : found; const m = yield* this.moveAll(found.map(id => ({ id, to: down.includes(id) ? st.to : 'hand', controller: you, tapped: st.tapped })), ctx); ctx.it = Object.values(m); } else this.log(`${p.name} finds nothing.`);
    this.shuffleLibrary(you);
  },
  *cascade(you, ctx) {
    const mv = this.ch(ctx.self)?.mv ?? ctx.src?.mv ?? 0, p = this.player(you), seen = []; let hit = null;
    while (p.library.length) { const m = yield* this.moveAll([{ id: p.library[0], to: 'exile' }]); const n = Object.values(m)[0]; if (n == null) break; seen.push(n); const c = this.ch(n); if (!c.types.includes('land') && c.mv < mv) { hit = n; break; } }
    if (hit && (yield* this.yes(you, `Cascade: cast ${this.name(hit)} without paying its mana cost?`, { cards: [hit] }))) yield* this.cast(you, hit, { free: true });
    const rest = seen.filter(i => this.obj(i)?.zone === 'exile'); this.shuffleList(rest); for (const i of rest) this.relocate(i, 'library');
  },
  /** The spell on the stack, or as it last was there: "copy it" works even when it has been countered (608.2h). */
  spellOf(id) { const o = this.obj(id); return o?.zone === 'stack' ? o : this.s.gone[id]; },
  *copySpell(id, you) {
    const o = this.spellOf(id), nid = this.s.nextId++; this.s.objs[nid] = { ...o, id: nid, controller: you, owner: you, isCopy: true, commander: false, targets: o.targets?.map(t => [...t]), ts: this.s.ts++, counters: {}, cardId: this.s.nextCard++, noCounter: false, ...(o.faceDown ? { def: downDef(o.down), defs: undefined } : {}) };
    this.s.zones.stack.push(nid); this.dirty(); this.log(`${this.player(you).name} copies ${this.name(id)}.`);
    const eff = o.effect || o.def.abilities.find(a => a.kind === 'spell')?.effect;
    if (o.targets?.flat().length && eff?.targets.length && (yield* this.yes(you, `Choose new targets for the copy of ${this.name(id)}?`))) { const t = yield* this.pickTargets(you, eff, this.s.objs[nid], {}); if (t) this.s.objs[nid].targets = t.targets; }
    this.targetedEvents(this.s.objs[nid]); this.fire([{ type: 'copied', id: nid, player: you, ch: this.ch(nid) }]); return nid;
  },
};
