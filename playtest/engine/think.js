// How a sensible player judges things: what a card is worth, what an effect does for somebody, and how a combat would go.
// Only looks at what everybody at the table can see, plus the player's own hand. Nothing here changes the game.
import { matches } from './filter.js';
import { symbols, manaValue } from './oracle.js';
const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), num = k => +k.slice(1), pk = i => 'p' + i;
const KW = { flying: 1.6, 'first strike': .8, 'double strike': 2.2, deathtouch: 1.4, haste: .3, hexproof: .7, indestructible: 2.5, lifelink: 1.2, menace: .8, reach: .4, trample: .5, vigilance: .5, defender: -.5, shadow: 1.5, infect: 1.5, ward: .5, shroud: .4 };
const PERM = ['artifact', 'battle', 'creature', 'enchantment', 'land', 'planeswalker'];
const sum = a => a.reduce((x, y) => x + y, 0);
export const permanent = def => def.types.some(t => PERM.includes(t));
/** How much losing n life hurts: more and more as less is left. */
export const hurt = (life, n) => n <= 0 ? 0 : n >= life ? 150 + Math.min(100, n - life) : n * (.22 + 5 / life) + (life - n <= 4 ? 2 : 0);

export class Mind {
  constructor(g, me) { this.g = g; this.me = me; this.ops = 0; this.blockable = new Map(); }

  // ---------- what a card is worth ----------
  creatureWorth(c) {
    const p = Math.max(0, c.power || 0), t = Math.max(0, c.toughness || 0), k = c.keywords; let v = 1.25 * p * (k.has('defender') ? .3 : 1) + .7 * t;
    for (const w of k) v += w === 'flying' ? .8 + .4 * p : KW[w] ?? (/^protection|^ward|walk$/.test(w) ? .6 : 0);
    for (const a of c.abilities) if (a.mana) v += 1.2; else if (a.kind === 'triggered' && a.trig?.on?.includes('enters') && a.trig.s?.self && !a.trig.s.filter) v += .3; else if (['triggered', 'activated', 'playerRule', 'static', 'replacement'].includes(a.kind) && !a.crew) v += a.kind === 'static' && a.affects === 'self' ? .2 : .9;
    if (c.rules?.some(r => r.rule === "can't attack or block")) v *= .15; else if (c.rules?.some(r => r.rule === "can't attack")) v *= .5;
    return Math.max(.3, v);
  }
  /** c: current characteristics of something on the battlefield (or a card's own values made with `asIf`). */
  worth(c) {
    if (!c) return 0; const n = c.counters || {}, other = () => c.abilities.filter(a => !['keyword', 'enchant'].includes(a.kind) && !a.mana && !a.unknown).length;
    if (c.types.includes('creature')) return this.creatureWorth(c) * (c.token ? .9 : 1) + (c.types.includes('land') ? 2 : 0);
    if (c.types.includes('planeswalker')) return 4 + .6 * (n.loyalty || 3);
    if (c.types.includes('land')) return 2.6 + (c.supertypes.includes('Basic') ? 0 : .5);
    if (c.types.includes('battle')) return 2;
    return c.token ? .8 : 1 + .8 * Math.min(6, c.mv ?? 0) + .1 * other();
  }
  /** A card that isn't on the battlefield, looked at as if it were. */
  asIf(def, who, x = 0) {
    const kw = new Set(def.abilities.filter(a => a.kind === 'keyword').map(a => a.k)), fix = v => typeof v === 'number' ? v : v === 'X' ? x : def.types.includes('creature') ? 2 : undefined;
    let power = fix(def.power), toughness = fix(def.toughness); for (const a of def.abilities) if (a.kind === 'replacement' && a.r === 'enters' && a.self && a.counters?.kind === '+1/+1') { const n = a.counters.amount?.x ? x : typeof a.counters.amount === 'number' ? a.counters.amount : 1; power += n; toughness += n; }
    return { ...def, id: null, controller: who, owner: who, keywords: kw, rules: def.abilities.filter(a => a.kind === 'rule'), counters: { loyalty: def.loyalty }, mv: manaValue(def.cost) + x, power, toughness };
  }
  cardWorth(def, x) { return def.types.includes('land') ? 2.6 : permanent(def) ? this.worth(this.asIf(def, this.me, x)) : 1.5 + .8 * Math.min(6, manaValue(def.cost)); }

  // ---------- what an effect does, seen by `eye` (good: above 0) ----------
  /** ctx: {you, self, src, targets, x, it, eye}. Unknown amounts count as nothing. */
  score(steps, ctx) { ctx = { it: [], map: {}, eye: this.me, ...ctx }; let v = 0; for (const st of steps || []) { try { v += this.step(st, ctx) || 0; } catch { /* something this can't judge counts for nothing */ } } return v; }
  side(who, ctx) { return who === ctx.eye ? 1 : -1; }
  loseLife(p, n, ctx) { return -this.side(p, ctx) * hurt(this.g.player(p).life, n) * (n >= this.g.player(p).life && p === ctx.eye ? 5 : 1); }
  /** Damage or shrinking: is it dead, and what is that worth? */
  harm(id, n, ctx, src, { shrink } = {}) {
    const c = this.g.ch(id), o = this.g.obj(id); if (!c || !o || n <= 0) return 0; const s = -this.side(c.controller, ctx);
    if (c.types.includes('planeswalker') && !shrink) return s * (n >= (o.counters.loyalty || 0) ? this.worth(c) : n * .8);
    if (!c.types.includes('creature')) return 0; if (!shrink && src && this.g.protectedFrom(c, src)) return 0;
    const left = c.toughness - (o.damage || 0) - (ctx.dealt?.[id] || 0), dead = n >= left || !shrink && src?.keywords?.has('deathtouch'); (ctx.dealt ||= {})[id] = (ctx.dealt[id] || 0) + n;
    return dead && (shrink || !c.keywords.has('indestructible')) ? s * this.worth(c) : s * .12 * n;
  }
  step(st, ctx) {
    const g = this.g, you = ctx.you, objs = r => { if (r?.ref === 'target') ctx.it = (ctx.targets?.[r.i] || []).filter(k => !isPlayer(k)); return r?.ref === 'it' && !ctx.it.length ? [] : g.objsOf(r, ctx); }, n = a => Math.max(0, g.num(a, ctx)), side = p => this.side(p, ctx), players = r => { const p = r ? g.playersOf(r, ctx) : [you]; if (r?.ref === 'target' && p.length) ctx.that = p[0]; return p; };
    const on = () => objs(st.what).filter(k => g.obj(k).zone === 'battlefield'), each = (l, f) => sum(l.map(k => { const c = g.ch(k); return c ? side(c.controller) * f(c, g.obj(k)) : 0; }));
    switch (st.do) {
      case 'damage': {
        const src = st.source.ref === 'self' ? ctx.src || g.ch(ctx.self) : g.ch(objs(st.source)[0] ?? ctx.it[0] ?? ctx.self); if (st.source.ref === 'target') ctx.it = objs(st.source); let v = 0;
        const go = (to, a) => { for (const r of to) { if (r.ref !== 'target' || (ctx.targets?.[r.i] || []).some(isPlayer)) for (const p of players(r)) v += this.loseLife(p, a, ctx); if (!['you', 'players', 'opponents', 'defending', 'controllerOf', 'ownerOf'].includes(r.ref)) for (const k of objs(r)) v += this.harm(k, a, ctx, src); } };
        go(st.to, n(st.amount)); if (st.also) go(st.also.to, n(st.also.amount)); return v;
      }
      case 'damageDivided': { const l = ctx.targets?.[st.i] || [], d = ctx.division || this.divide(l, ctx.total ?? ctx.x ?? l.length, ctx); return sum(l.map(k => isPlayer(k) ? this.loseLife(num(k), d[k], ctx) : this.harm(k, d[k], ctx, ctx.src))); }
      case 'draw': return sum(players(st.who).map(p => { const k = n(st.amount), l = g.player(p).library.length; return side(p) * (k > l ? -60 : 2.3 * k - (l - k < 5 ? k : 0)); }));
      case 'gainLife': return sum(players(st.who).map(p => side(p) * n(st.amount) * (.12 + 2.2 / Math.max(2, g.player(p).life))));
      case 'loseLife': return sum(players(st.who).map(p => this.loseLife(p, Math.max(0, g.num(st.amount, { ...ctx, who: p })), ctx)));
      case 'discard': return sum(players(st.who).map(p => { const h = g.player(p).hand.length; return -side(p) * (p === this.me ? 1.5 : 1.9) * (st.amount === 'all' ? h : Math.min(h, n(st.amount))); }));
      case 'mill': return sum(players(st.who).map(p => -side(p) * (n(st.amount) >= g.player(p).library.length ? 20 : .04 * n(st.amount))));
      case 'scry': case 'surveil': return side(you) * .6 * Math.min(3, n(st.amount));
      case 'token': { const d = g.sized(st.token.def, st.x !== undefined ? n(st.x) : ctx.x ?? 0); return sum(players(st.who).map(p => side(p) * n(st.amount) * this.worth({ ...this.asIf(d, p, 0), token: true }))); }
      case 'tokenCopy': { const c = g.ch(objs(st.of)[0]); return c ? sum(players(st.who).map(p => side(p) * n(st.amount) * this.worth(c))) : 0; }
      case 'proliferate': return side(you) * .8;
      case 'destroy': return -each(on(), c => c.keywords.has('indestructible') ? 0 : this.worth(c));
      case 'exile': case 'exileUntil': { const v = -sum(objs(st.what).map(k => { const c = g.ch(k), o = g.obj(k); return side(c.controller ?? c.owner) * (o.zone === 'battlefield' ? this.worth(c) * 1.05 : o.zone === 'graveyard' ? .3 + (c.types.includes('creature') ? .2 : 0) : o.zone === 'stack' ? this.worth(c) : 0); })); return v; }
      case 'exileGraveyard': return -sum(players(st.who).map(p => side(p) * .08 * g.player(p).graveyard.length));
      case 'exileTop': return 0;
      case 'putOnto': return sum(objs(st.what).map(k => { const c = g.ch(k), o = g.obj(k), v = this.worth(o.zone === 'battlefield' ? c : this.asIf(o.def, you)); return o.token && o.zone !== 'battlefield' ? 0 : side(st.under === 'you' ? you : c.owner) * v; }));
      case 'toHand': case 'toLibrary': return sum(objs(st.what).map(k => { const c = g.ch(k), o = g.obj(k), lib = st.do === 'toLibrary', w = this.worth(c); if (o.zone === 'battlefield') return -side(c.controller) * (o.token ? w : (lib ? .85 : .45) * w) - (c.owner !== c.controller ? -side(c.owner) * 1.5 : 0); if (o.zone === 'graveyard') return side(c.owner) * (lib ? .5 : 1.4 + .35 * w); return o.zone === 'stack' ? -side(c.controller) * w * .5 : 0; }));
      case 'tap': case 'stun': return -each(on(), (c, o) => c.types.includes('creature') && (st.do === 'stun' || !o.tapped) ? .22 * this.worth(c) : 0);
      case 'untap': return each(on(), (c, o) => o.tapped ? .2 * this.worth(c) : 0);
      case 'tapOrUntap': return on().length ? .4 : 0;
      case 'pump': { const p = g.num(st.p, ctx), t = g.num(st.t, ctx), l = on(); if (l.some(k => (ctx.mods ||= {})[k])) return 0; let v = 0; const mods = {}; for (const k of l) { const c = g.ch(k), o = g.obj(k); if (!c.types.includes('creature')) continue; if (c.toughness - (o.damage || 0) + t <= 0) { v -= side(c.controller) * this.worth(c); continue; } mods[k] = { p, t, kw: st.kw || [] }; v += side(c.controller) * .02 * (p + t + (st.kw || []).length); } return v + (Object.keys(mods).length ? this.changeInCombat(mods, ctx) : 0); }
      case 'rule': return each(on(), (c, o) => /can't (attack|block)/.test(st.rule) ? (o.tapped ? 0 : -.2 * this.worth(c)) : /can't be blocked/.test(st.rule) ? this.canSwing(c) ? .8 * hurt(this.weakest().life, c.power) : 0 : .1);
      case 'become': return each(on(), c => { if (st.addTypes?.includes('creature') && !c.types.includes('creature')) return g.s.step === 'main1' && g.s.active === you && !c.tapped ? .9 * Math.max(0, st.pt?.[0] ?? c.printedPower ?? 1) : 0; const was = this.worth(c), now = this.worth({ ...c, types: [...new Set([...c.types, ...(st.types || []), ...(st.addTypes || [])])], abilities: st.loseAll ? [] : c.abilities, keywords: st.loseAll ? new Set() : c.keywords, power: st.pt ? st.pt[0] : c.power, toughness: st.pt ? st.pt[1] : c.toughness }); return (now - was) * (st.eot ? .15 : 1); });
      case 'counters': { const k = n(st.amount); if (st.kind === '-1/-1') return sum(on().map(i => this.harm(i, k, ctx, null, { shrink: true }) * 1 - this.side(g.ch(i).controller, ctx) * .9 * k)); return each(on(), c => st.kind === '+1/+1' ? c.types.includes('creature') ? k * 1.7 + Math.min(1, .05 * this.worth(c)) : .1 : st.kind === 'stun' ? -.4 * this.worth(c) * Math.min(k, 2) : KW[st.kind] ? KW[st.kind] : .4 * k); }
      case 'doubleCounters': return each(on(), (c, o) => 1.7 * (o.counters[st.kind] || 0) * (st.kind === '-1/-1' ? -1 : 1));
      case 'removeCounters': return each(on(), (c, o) => (st.kind === '-1/-1' ? 1 : -1) * Math.min(o.counters[st.kind] || 0, st.amount === 'all' ? 99 : n(st.amount)));
      case 'counter': return sum(objs(st.what).map(k => { const o = g.obj(k); return o.zone === 'stack' ? this.threat(o, ctx) * (st.unless ? .7 : 1) : 0; }));
      case 'sacrificeIt': return each(on(), c => -this.worth(c));
      case 'sacrifice': return sum(players(st.who).map(p => { const l = g.permanents({ ...st.filter, ctrl: undefined }, { you: p, self: ctx.self }).filter(c => c.controller === p).map(c => this.worth(c)).sort((a, b) => a - b).slice(0, n(st.amount)); return -side(p) * sum(l); }));
      case 'fight': { const a = g.ch(objs(st.a)[0]), b = g.ch(objs(st.b)[0]); return a && b && a.id !== b.id ? this.harm(b.id, a.power, ctx, a) + this.harm(a.id, b.power, ctx, b) : 0; }
      case 'search': { const land = st.filter?.alts?.every(a => a.types.includes('land')); return side(you) * n(st.amount) * (land ? (this.lands(you) < 7 ? 2.4 : 1.2) : st.to === 'battlefield' ? 5 : 2.6); }
      case 'fromHand': { const l = you === this.me ? g.player(you).hand.filter(i => matches({ ...st.filter, card: undefined }, g.ch(i), { you, self: ctx.self })).map(i => this.cardWorth(g.obj(i).def)) : [2]; return side(you) * Math.max(0, ...l) * .8; }
      case 'control': return sum(on().map(k => { const c = g.ch(k); return c.controller === you ? 0 : side(you) * (st.eot ? (c.types.includes('creature') && g.s.active === you && g.s.step === 'main1' ? 1.2 * c.power : 0) : this.worth(c)) - (st.eot ? 0 : side(c.controller) * this.worth(c)); }));
      case 'attach': { const t = objs(st.to)[0], from = g.obj(ctx.self)?.attachedTo; return t == null || t === from ? 0 : this.attached(g.ch(ctx.self), t, ctx) - (from != null ? this.attached(g.ch(ctx.self), from, ctx) + .4 : 0); }
      case 'transform': return side(you) * .5;
      case 'regenerate': return each(on(), (c, o) => this.doomed(c.id) ? this.worth(c) : -.2);
      case 'fog': { const a = this.now(); return a ? -this.combatValue(a) : 0; }
      case 'copySpell': case 'cascade': return side(you) * 3;
      case 'extraTurn': return side(you) * 8; case 'extraLand': return side(you) * .6; case 'extraCombat': return side(you) * 3; case 'explore': return side(you) * 1.6; case 'monarch': return g.s.monarch === you ? 0 : side(you) * 3.5; case 'energy': return side(you) * .3; case 'emblem': return side(you) * 6;
      case 'win': return side(you) * 400; case 'lose': return -sum(players(st.who).map(p => side(p) * 300));
      case 'poison': return -sum(players(st.who).map(p => side(p) * (g.player(p).poison + n(st.amount) >= 10 ? 200 : 1.6 * n(st.amount))));
      case 'delay': return .7 * this.score(st.steps, ctx);
      case 'if': return g.cond(st.cond, ctx) ? this.score(st.steps, ctx) : 0;
      case 'may': { const v = this.may(st, ctx); return you === ctx.eye ? Math.max(0, v) : Math.min(0, v); }
      case 'mayPay': { const v = this.may(st, ctx); return .6 * (you === ctx.eye ? Math.max(0, v) : Math.min(0, v)); }
      case 'mana': case 'shuffle': case 'mark': return 0;
      case 'special': if (st.fn === 'either') return this.score(g.cond(st.cond, ctx) ? st.yes : st.no, ctx); if (st.fn === 'ifVoted') return g.voted(st, ctx.votes) ? this.score(st.steps, ctx) : 0; if (st.fn === 'repeat') return ctx.votes ? n(st.n) * this.score(st.steps, ctx) : g.alive().length / 2 * this.score(st.steps, ctx); if (st.fn === 'eachOther') return sum(g.opponents(you).map(p => this.score(st.steps, { ...ctx, that: p }))); if (st.fn === 'offer') return this.score(st.then, ctx) * g.playersOf(st.who, ctx).length / 2; if (st.fn === 'attackToken') return side(you) * .9 * st.n * this.worth({ ...this.asIf(st.token.def, you, 0), token: true });
        if (st.fn === 'phaseOut') return -each(on(), c => (c.controller === you ? .2 : .3) * this.worth(c)); if (st.fn === 'unlessPay') return .5 * this.score(st.steps, ctx); if (st.fn === 'drain') { const o = g.obj(ctx.targets?.[0]?.[0]); return o ? this.threat(o, ctx) + 1 : 0; } if (st.fn === 'gainAbility') return each(on(), () => .5); if (st.fn === 'therapy') return 2; if (st.fn === 'returnLinked') return (g.s.linked[ctx.self] || []).length ? 2 : 0; if (st.fn === 'twinflame') return sum((ctx.targets?.[0] || []).map(k => side(you) * .5 * this.worth(g.ch(k)))); return .5 * side(you);
    }
    return 0;
  }
  may(st, ctx) { const c = { ...ctx, dealt: { ...ctx.dealt }, it: [...ctx.it] }; return this.score([...(st.steps || []), ...(st.then || [])], c) - this.score(st.otherwise, { ...ctx }); }
  /** What an Aura or Equipment does for the thing it's on. */
  attached(card, to, ctx) {
    if (isPlayer(to)) return -this.side(num(to), ctx) * 2; const c = this.g.ch(to); if (!c) return 0; const s = this.side(c.controller, ctx), w = this.worth(c), idle = c.rules.some(r => r.rule === "can't attack or block"); let v = 0;
    for (const a of card.abilities) {
      if (a.kind === 'static' && a.affects === 'attached') for (const m of a.mods) {
        if (m.p !== undefined || m.t !== undefined) { const val = x => this.g.num(x ?? 0, { you: ctx.you, self: ctx.self ?? card.id }), p = m.layer === '7b' ? val(m.p) - c.power : val(m.p), t = m.layer === '7b' ? val(m.t) - c.toughness : val(m.t); v += c.toughness + t <= 0 ? -w : (p * 1.25 + t * .8) * (c.keywords.has('defender') ? .5 : 1) * (idle ? .1 : 1) + (p > 0 && ['flying', 'trample', 'menace', 'double strike', 'shadow'].some(k => c.keywords.has(k)) ? .5 : 0); }
        if (m.add?.kind === 'keyword') v += c.keywords.has(m.add.k) ? 0 : (KW[m.add.k] ?? .3) + (m.add.k === 'flying' ? .4 * c.power : 0); else if (m.add) v += .8;
        if (/can't attack or block/.test(m.rule || '')) v -= w * .9; else if (/can't (attack|block)/.test(m.rule || '')) v -= w * .4; else if (/no abilities/.test(m.rule || '')) v -= .5; else if (/untap/.test(m.rule || '')) v -= w * .6; else if (/can't be blocked/.test(m.rule || '')) v += c.power;
        if (m.loseAll) v -= Math.max(0, w - 1.25 * c.power - .7 * c.toughness); if (m.control !== undefined) return c.controller === ctx.you ? 0 : 2 * w;
      } else if (a.kind === 'triggered' && !a.unknown || a.kind === 'activated' && a.affects === 'attached') v += .3;
    }
    return s * (v + (v > 0 && c.types.includes('creature') ? .06 * w : 0) + (c.types.includes('land') && v === 0 ? 1.5 : 0));
  }
  /** How bad is this thing on the stack for the one who looks? */
  threat(o, ctx = {}) {
    const g = this.g, eye = ctx.eye ?? this.me, s = o.controller === eye ? -1 : 1; if (o.kind === 'ability') return -this.score(o.effect?.steps || o.ability.effect?.steps, { ...o.ctx, you: o.controller, self: o.source, src: o.ctx?.src, targets: o.targets, division: o.division, x: o.x ?? o.ctx?.x, eye });
    const def = o.def; if (permanent(def)) { const c = this.asIf(def, o.controller, o.x || 0); if (def.subtypes.includes('Aura') && o.targets) return -this.attached({ ...c, id: o.id }, o.targets[0]?.[0], { you: o.controller, self: o.id, eye }) || 1; return s * (this.worth(c) + this.arrival(def, o.id, o.controller, c, o.controller) + (def.types.includes('creature') ? 0 : .5)); }
    const e = o.effect || def.abilities.find(a => a.kind === 'spell')?.effect; return e ? -this.score(e.steps, { you: o.controller, self: o.id, src: g.ch(o.id), targets: o.targets, division: o.division, x: o.x, eye }) : s * (1 + .8 * manaValue(def.cost));
  }
  /** What a permanent's "when this enters" brings, and what it does just by being there. */
  arrival(def, id, you, src, eye = this.me, kicked = 0) {
    let v = 0; const g = this.g, mine = f => g.permanents(f, { you, self: id }).length;
    for (const a of def.abilities) {
      if (a.kind === 'triggered' && a.trig?.on?.includes('enters') && a.trig.s?.self && a.effect && !a.unknown) {
        if (a.cond && (a.cond.c === 'evoked' || a.cond.c === 'kicked' && !kicked)) continue;
        if (a.effect.modes) { v += 2; continue; } const b = this.best(a.effect, { you, self: id, src, eye });
        if (b) v += b.score; else if (a.effect.targets.some(t => t.min > 0 && t.filter && !t.other && !t.filter.other && !t.ctrl && !['opp', 'notyou'].includes(t.filter.ctrl) && t.filter.alts.some(x => x.types.includes('creature'))) && def.types.includes('creature')) { const m = a.effect.steps[0]; v -= m.do === 'damage' && src.toughness > (m.amount || 0) || !['damage', 'destroy', 'exile', 'toHand', 'sacrificeIt'].includes(m.do) ? 0 : this.worth(src) * (m.do === 'toHand' ? .8 : 1.1); }
      }
      if (a.kind === 'static' && a.affects && typeof a.affects === 'object') { const l = g.permanents(a.affects, { you, self: id }); for (const m of a.mods) for (const c of l) if (c.types.includes('creature')) v += (c.controller === you ? 1 : -1) * ((typeof m.p === 'number' ? m.p * 1.1 : 0) + (typeof m.t === 'number' ? (c.toughness + m.t <= 0 ? -this.worth(c) : m.t * .6) : 0) + (m.add ? .4 : 0)); }
    }
    return v;
  }
  lands(p) { return this.g.permanents().filter(c => c.controller === p && c.types.includes('land')).length; }
  weakest() { return this.g.opponents(this.me).map(i => this.g.player(i)).sort((a, b) => a.life - b.life)[0] || { life: 20 }; }
  canSwing(c) { return this.g.s.active === c.controller && ['main1', 'beginCombat'].includes(this.g.s.step) && this.g.canAttack(c); }

  // ---------- choosing targets ----------
  /** The best targets for an effect, given the ones already chosen: {score, targets} or null when there aren't enough. */
  best(effect, ctx, o, sofar = []) {
    const g = this.g, T = effect.targets, you = ctx.you; o ||= { kind: 'ability', source: ctx.self, ch: ctx.src, x: ctx.x, ctx: {} };
    const rate = t => { const d = T.find(x => x.divide); return this.score(effect.steps, { ...ctx, targets: t, it: [...(ctx.it || [])], total: d ? typeof d.divide === 'number' ? d.divide : ctx.x : undefined, dealt: {} }); };
    const go = (i, picked) => {
      if (i === T.length) return { score: rate(picked), targets: picked };
      const t = T[i], x = ctx.x ?? 0, min = t.min === 'x' ? x : t.min === 'each' ? 1 : t.min, max = Math.min(t.max === 'x' ? x : t.max, t.divide ? typeof t.divide === 'number' ? t.divide : x : 99);
      let c = g.candidates(you, t, o); if (i && (t.filter?.other || t.other)) c = c.filter(k => !picked.flat().includes(k)); c = this.thin(c, T.length > 1 ? 9 : 40);
      if (t.apart) { const none = rate([...picked, []]), l = [...g.byOwner(c).values()].map(ks => ks.map(k => [rate([...picked, [k]]), k]).sort((a, b) => b[0] - a[0])[0]).filter(x => t.min || x[0] > none).sort((a, b) => b[0] - a[0]).slice(0, max).map(x => x[1]); return l.length < min ? null : go(i + 1, [...picked, l]); }
      if (c.length < min) return null; if (T.length > 3 && i > 1) return go(i + 1, [...picked, c.slice(0, min)]);
      let top = min === 0 ? go(i + 1, [...picked, []]) : null; const alone = [];
      for (const k of c) { const r = go(i + 1, [...picked, [k]]); if (!r) continue; alone.push([r.score, k]); if (min <= 1 && (!top || r.score > top.score + 1e-9)) top = r; }
      if (max > 1 && c.length > 1) { alone.sort((a, b) => b[0] - a[0]); let l = alone.slice(0, Math.max(1, min)).map(z => z[1]), now = go(i + 1, [...picked, l]); for (const [, k] of alone.slice(l.length)) { if (l.length >= max) break; const r = go(i + 1, [...picked, [...l, k]]); if (r && r.score > now.score + 1e-9) { l = [...l, k]; now = r; } } if (now && l.length >= min && (!top || now.score > top.score)) top = now; }
      return top;
    };
    return go(sofar.length, sofar);
  }
  /** Leaves out copies of the same thing, and keeps the most important ones when there are very many. */
  thin(list, most) {
    const seen = new Set(), out = []; for (const k of list) { const c = isPlayer(k) ? null : this.g.ch(k), o = c && this.g.obj(k), s = c ? `${c.name}/${c.controller}/${c.power}/${c.toughness}/${o.damage}/${o.tapped}/${o.zone}/${o.attacking}/${o.blocking}/${o.attachedTo}` : k, n = [...seen].filter(x => x === s).length; if (n) continue; seen.add(s); out.push(k); }
    if (list.length <= 6) return list; return out.length <= most ? out : out.map(k => [isPlayer(k) ? 99 : this.worth(this.g.ch(k)), k]).sort((a, b) => b[0] - a[0]).slice(0, most).map(x => x[1]);
  }
  /** Splits damage: first what dies from it, dearest first; the rest where it hurts most. */
  divide(l, total, ctx = { eye: this.me }) {
    const d = Object.fromEntries(l.map(k => [k, 1])); let left = total - l.length; const need = k => { if (isPlayer(k)) return this.g.player(num(k)).life; const c = this.g.ch(k), o = this.g.obj(k); return c?.types.includes('creature') ? c.toughness - o.damage : o?.counters.loyalty || 1; }, val = k => isPlayer(k) ? 0 : -this.side(this.g.ch(k).controller, ctx) * this.worth(this.g.ch(k));
    for (const k of [...l].filter(k => !isPlayer(k) || need(k) <= total).sort((a, b) => (isPlayer(b) ? 99 : val(b)) - (isPlayer(a) ? 99 : val(a)))) { const n = need(k) - d[k]; if (n > 0 && n <= left && (isPlayer(k) || val(k) > 0)) { d[k] += n; left -= n; } }
    if (left > 0 && l.length) d[l.find(k => isPlayer(k) && num(k) !== ctx.eye) ?? l[0]] += left; return d;
  }

  // ---------- combat ----------
  /** The few numbers a fight needs. mod: a boost to try out. */
  fighter(c, mod) {
    const o = this.g.obj(c.id), k = mod?.kw?.length ? new Set([...c.keywords, ...mod.kw]) : c.keywords, p = Math.max(0, c.power + (mod?.p || 0)), tox = [...k].reduce((n, w) => n + (/^toxic (\d+)$/.test(w) ? +w.slice(6) : 0), 0);
    return { id: c.id, c, p, t: c.toughness + (mod?.t || 0) - (o?.damage || 0), v: this.worth(c), fs: k.has('first strike'), ds: k.has('double strike'), dt: k.has('deathtouch'), tr: k.has('trample'), ll: k.has('lifelink'), ind: k.has('indestructible') || o?.regen > 0 || c.counters?.shield > 0, two: k.has('menace') || c.rules.some(r => r.except === 'two'), one: c.rules.some(r => r.by === 'one'), prot: c.abilities.some(a => a.prot || a.k?.startsWith?.('protection')), inf: k.has('infect'), tox, sig: `${p}/${c.toughness + (mod?.t || 0) - (o?.damage || 0)}/${[...k].join()}/${c.name}` };
  }
  may_block(b, a) { const k = b.id * 100003 + a.id; let v = this.blockable.get(k); if (v === undefined) { v = !this.g.whyNotBlock(b.id, a.id); this.blockable.set(k, v); } return v; }
  hits(a, b) { return !(b.prot && this.g.protectedFrom(b.c, a.c)); }
  /** One attacker against its blockers. */
  fight(a, bs) {
    this.ops++; if (!bs.length) return { dead: false, lost: [], through: a.p * (a.ds ? 2 : 1), life: 0 };
    const dmg = bs.map(() => 0), alive = bs.map(() => true); let got = 0, through = 0, up = true, killed = false, dealt = 0;
    const quick = a.fs || a.ds || bs.some(b => b.fs || b.ds);
    for (const first of quick ? [true, false] : [false]) {
      const hit = f => first ? f.fs || f.ds : f.ds || !f.fs, back = bs.map((b, i) => alive[i] && hit(b) && this.hits(b, a) ? b : null); const add = bs.map(() => 0);
      if (up && hit(a)) {
        let left = a.p; const order = bs.map((b, i) => i).filter(i => alive[i]).map(i => ({ i, need: Math.max(1, a.dt ? 1 : bs[i].t - dmg[i]) })).sort((x, y) => bs[y.i].v / y.need - bs[x.i].v / x.need);
        for (const { i, need } of order) if (need <= left && !bs[i].ind) { add[i] = need; left -= need; } if (a.tr) for (const { i, need } of order) if (bs[i].ind) { const n = Math.min(left, need); add[i] += n; left -= n; }
        if (left > 0) { if (a.tr && order.every(({ i, need }) => add[i] >= need)) through += left; else if (order.length) add[order.find(z => !add[z.i])?.i ?? order[0].i] += left; }
        dealt += a.p - (order.length || a.tr ? 0 : left);
      }
      for (const b of back) if (b && b.p > 0) { got += b.p; if (b.dt) killed = true; }
      bs.forEach((b, i) => { if (add[i] && this.hits(a, b)) { dmg[i] += add[i]; if (!b.ind && (dmg[i] >= b.t || a.dt)) alive[i] = false; } });
      if (!a.ind && (got >= a.t || killed)) up = false;
    }
    return { dead: !up, lost: bs.filter((b, i) => !alive[i]), through, life: a.ll ? dealt : 0 };
  }
  /** Which blocks are best for the defending player? att: fighters with .at (what they attack). Returns {blocks: Map(blocker id -> attacker id), value, lost, dead, damage}. */
  chooseBlocks(att, blk, life, who) {
    const on = att.map(() => []), res = att.map(a => this.fight(a, [])), face = att.map(a => a.at == null || isPlayer(a.at)), poison = this.g.player(who).poison;
    const worthOf = (i, r) => { const bs = on[i]; let v = (r.dead ? att[i].v : 0) - sum(r.lost.map(b => b.v)); if (bs.length && !r.dead && r.lost.length) v -= 1.2; if (!face[i]) v -= 1.1 * Math.min(r.through, 6); return v; };
    const pain = rs => { let d = 0, p = 0; rs.forEach((r, i) => { if (!face[i]) return; if (att[i].inf) p += r.through; else d += r.through; if (r.through && att[i].tox) p += att[i].tox; }); return hurt(life, d) + (p ? poison + p >= 10 ? 200 : 1.6 * p : 0); };
    let vals = res.map((r, i) => worthOf(i, r)), total = sum(vals) - pain(res), free = [...blk];
    for (let guard = 0; guard < 60 && free.length; guard++) {
      let best = null; const seen = new Set();
      const attempt = (i, bs) => { const was = on[i], r0 = res[i]; on[i] = [...was, ...bs]; const r = this.fight(att[i], on[i]); res[i] = r; const v = worthOf(i, r), t = total - vals[i] + pain0 + v - pain(res) - (bs.length > 1 ? .15 : 0); if (t > total + .05 && (!best || t > best.t)) best = { i, bs, r, v, t, on: on[i] }; on[i] = was; res[i] = r0; }, pain0 = pain(res);
      for (let i = 0; i < att.length; i++) {
        const a = att[i]; if (a.one && on[i].length) continue; const able = free.filter(b => this.may_block(b, a)); const same = `${a.sig}|${a.at}|${on[i].map(b => b.sig)}`;
        if (seen.has(same)) continue; seen.add(same); const tried = new Set();
        for (const b of able) { if (tried.has(b.sig)) continue; tried.add(b.sig); if (!(a.two && !on[i].length)) attempt(i, [b]); if (!a.one && !on[i].length && this.ops < 12000 && able.length < 13) { const t2 = new Set(); for (const c of able) if (c.id > b.id && !t2.has(c.sig)) { t2.add(c.sig); attempt(i, [b, c]); } } }
        if (a.two && !on[i].length && able.length >= 2 && able.length >= 13) attempt(i, able.slice().sort((x, y) => x.v - y.v).slice(0, 2));
      }
      if (!best) break; on[best.i] = best.on; res[best.i] = best.r; vals[best.i] = best.v; free = free.filter(b => !best.bs.includes(b)); total = sum(vals) - pain(res);
    }
    const blocks = new Map(); on.forEach((bs, i) => bs.forEach(b => blocks.set(b.id, att[i].id)));
    return { blocks, value: total, lost: res.flatMap(r => r.lost), dead: att.filter((a, i) => res[i].dead), damage: sum(res.filter((r, i) => face[i]).map(r => r.through)), other: sum(res.filter((r, i) => !face[i]).map(r => r.through)), life: sum(res.map((r, i) => r.life + (att[i].ll && !on[i].length ? r.through : 0))), pain: pain(res) };
  }
  creatures(who) { return this.g.permanents().filter(c => c.types.includes('creature') && c.controller === who); }
  /** What the others could do to `who` on their next turns, when only `stay` can block. */
  danger(stay, gone) {
    const g = this.g, foes = g.opponents(this.me), life = g.player(this.me).life, key = stay.map(f => f.id).join() + '|' + [...gone].join(); if ((this.risk ||= new Map()).has(key)) return this.risk.get(key); let v = 0, worst = 0;
    for (const p of foes) {
      const att = (this.foeAtt ||= {})[p] ||= this.creatures(p).filter(c => c.power > 0 && !(c.keywords.has('defender')) && !c.rules.some(r => r.rule === "can't attack" || r.rule === "can't attack or block")).map(c => this.fighter(c)); const left = att.filter(a => !gone.has(a.id)); if (!left.length) continue;
      // an attacker that would only die for nothing stays home
      const r = this.chooseBlocks(left, stay, life, this.me); let cost = Math.max(0, -r.value); if (r.damage >= life) cost = 120; v += Math.min(cost, 119); worst = Math.max(worst, cost);
    }
    v = foes.length > 1 ? Math.max(worst * (worst >= 120 ? .8 : .5), v / foes.length) : v; v *= .75; this.risk.set(key, v); return v;
  }
  /** Tries attacks and keeps the best: {attacks: {id: key}, value, none}. */
  planAttack({ attackers, defenders, must = [], only = {}, mods = {}, budget = 16000 } = {}) {
    const g = this.g, me = this.me; attackers ||= this.creatures(me).filter(c => g.canAttack(c)).map(c => c.id); defenders ||= g.attackTargets(me); const stop = this.ops + budget; this.risk = null;
    const F = attackers.map(id => this.fighter(g.ch(id), mods[id])).filter(f => f.p > 0 || must.includes(f.id)), all = this.creatures(me), home = all.filter(c => !c.tapped).map(c => this.fighter(c, mods[c.id])), wall = {}, walk = new Map();
    for (const d of defenders) { const p = g.defenderOf(d); wall[p] ||= this.creatures(p).filter(c => !c.tapped).map(c => this.fighter(c)); }
    const spare = g.manaSources(me).length, tax = Object.fromEntries(defenders.map(d => [d, g.attackTax(d)])), extra = f => { let v = 0; for (const a of f.c.abilities) if (a.kind === 'triggered' && !a.unknown && a.trig?.on?.some(x => ['attacks', 'youAttack'].includes(x))) v += .8; else if (a.kind === 'triggered' && !a.unknown && a.trig?.to === 'player') v += .5; return v; };
    const rate = at => {
      let v = 0, paid = 0; const gone = new Set(), lostMine = new Set();
      for (const p of Object.keys(wall)) {
        const l = F.filter(f => at[f.id] !== undefined && g.defenderOf(at[f.id]) === +p).map(f => ({ ...f, at: at[f.id] })); if (!l.length) continue;
        const life = g.player(+p).life, r = this.chooseBlocks(l, wall[p], life, +p); r.lost.forEach(b => gone.add(b.id)); r.dead.forEach(a => lostMine.add(a.id));
        v += sum(r.lost.map(b => b.v)) - 1.05 * sum(r.dead.map(a => a.v)) + (r.pain >= 150 ? g.opponents(me).length > 1 ? 60 : 1000 : r.pain) + r.life * .25 + r.other * 1.1 + sum(l.map(extra)); for (const f of l) paid += tax[f.at] || 0;
        const foe = g.player(+p), tricks = foe.hand.length && this.g.manaSources(+p).length ? .12 : .03; v -= tricks * sum(l.map(f => f.v)) * (wall[p].length ? 1 : .2); if (r.pain >= 150) this.creatures(+p).forEach(c => gone.add(c.id));
      }
      if (paid > spare) return -1e6; v -= paid * .5; if (v >= 900) return v;
      const stay = home.filter(f => !lostMine.has(f.id) && (at[f.id] === undefined || f.c.keywords.has('vigilance'))); return v - this.danger(stay, gone);
    };
    const may = (id, d) => !only[id]?.length || only[id].some(k => String(k) === String(d)), aim = (id, d) => may(id, d) ? d : defenders.find(x => may(id, x)) ?? d;  // a goaded creature has to go for someone else
    const start = {}; for (const id of must) if (defenders.length) start[id] = aim(id, defenders[0]); const none = rate(start); let best = { at: start, v: none };
    const climb = at => {
      let v = rate(at); for (let guard = 0; guard < 40 && this.ops < stop; guard++) {
        let top = null; const seen = new Set(); for (const f of F) { const s = f.sig + '|' + at[f.id]; if (seen.has(s)) continue; seen.add(s); for (const d of [undefined, ...defenders]) { if (d === at[f.id] || d === undefined && must.includes(f.id) || d !== undefined && !may(f.id, d) || this.ops > stop) continue; const n = { ...at }; if (d === undefined) delete n[f.id]; else n[f.id] = d; const x = rate(n); if (x > v + .05 && (!top || x > top.v)) top = { at: n, v: x }; } }
        if (!top) break; at = top.at; v = top.v;
      } if (v > best.v + .1) best = { at, v };
    };
    if (F.length) { for (const d of defenders) climb(Object.fromEntries(F.map(f => [f.id, aim(f.id, d)]))); climb(start); }
    return { attacks: best.at, value: best.v, none };
  }
  /** The combat going on, once blocks are known. */
  now(mods = {}) {
    const g = this.g, s = g.s; if (!s.combat || !['blockers', 'firstDamage'].includes(s.step)) return null; const f = g.field(), out = [];
    for (const c of f.values()) if (c.attacking) { const at = g.obj(c.id).attacking, bs = [...f.values()].filter(b => g.obj(b.id).blocking?.includes(c.id)); out.push({ a: { ...this.fighter(c, mods[c.id]), at }, bs: bs.map(b => this.fighter(b, mods[b.id])), blocked: !!s.combat.blocked[c.id], who: g.defenderOf(at) }); }
    return out.length ? out : null;
  }
  combatValue(list, eye = this.me, dead = null) {
    let v = 0; const dmg = {}; for (const x of list) { const s = x.a.c.controller === eye ? 1 : -1; let r; if (x.blocked && !x.bs.length) r = { dead: false, lost: [], through: x.a.tr ? x.a.p : 0, life: 0 }; else r = this.fight(x.a, x.bs); if (r.dead) { v -= s * x.a.v; dead?.add(x.a.id); } for (const b of r.lost) { v -= (b.c.controller === eye ? 1 : -1) * b.v; dead?.add(b.id); } if (isPlayer(x.a.at)) dmg[x.who] = (dmg[x.who] || 0) + r.through; else v += s * r.through; }
    for (const p in dmg) v -= (+p === eye ? 1 : -1) * hurt(this.g.player(+p).life, dmg[p]); return v;
  }
  changeInCombat(mods, ctx) {
    const s = this.g.s; for (const k in mods) (ctx.mods ||= {})[k] = mods[k]; const a = this.now(); let v = 0;
    if (a) v = this.combatValue(this.now(mods), ctx.eye) - this.combatValue(a, ctx.eye);
    else if (s.active === this.me && ctx.you === this.me && ['main1', 'beginCombat'].includes(s.step) && !this.planning && (this.plans = (this.plans || 0) + 1) < 6) { this.planning = true; try { this.calm ||= this.planAttack({ budget: 4000 }); v = this.planAttack({ mods, budget: 4000 }).value - this.calm.value; } finally { this.planning = false; } if (v > 0 && v < 100) v *= .6; }
    for (const k in mods) if (mods[k].t > 0 && this.shot(+k)) { const c = this.g.ch(+k), o = this.g.obj(+k), h = this.shot(+k); if (h >= c.toughness - o.damage && h < c.toughness - o.damage + mods[k].t) v += this.side(c.controller, ctx) * this.worth(c); }
    return v;
  }
  /** Damage on its way to this creature from the top of the stack. */
  shot(id) { const g = this.g, o = g.obj(g.s.zones.stack.at(-1)); if (!o?.targets?.flat().includes(id)) return 0; let n = 0; for (const st of (o.effect || o.ability?.effect)?.steps || []) if (st.do === 'damage') { try { n += Math.max(0, g.num(st.amount, { ...o.ctx, you: o.controller, self: o.source ?? o.id, x: o.x, it: [] })); } catch { /* not known */ } } else if (st.do === 'damageDivided') n += o.division?.[id] || 0; return n; }
  /** Would it die as things stand? */
  doomed(id) { const a = this.now(); if (a) { this.dying ||= (() => { const d = new Set(); this.combatValue(a, this.me, d); return d; })(); if (this.dying.has(id)) return true; } const c = this.g.ch(id), h = this.shot(id); if (h && h >= c.toughness - this.g.obj(id).damage) return true; const o = this.g.obj(this.g.s.zones.stack.at(-1)); return !!o?.targets?.flat().includes(id) && ((o.effect || o.ability?.effect)?.steps || []).some(st => st.do === 'destroy'); }
}
export { isPlayer, num, pk, sum, symbols, manaValue };
