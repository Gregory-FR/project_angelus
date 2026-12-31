// Rare instructions that only a few cards have. The reader matches the wording, never a card's name, so a reprint or a
// new card with the same words works too. Each one is a step carried out by the method with the same name.
import { matches, parseFilter } from './filter.js';
import { readCost } from './mana.js';
import { downDef } from './down.js';
import { roomDef, keyword } from './oracle.js';
const C = parseFilter('creature');
const T = (text, extra = {}) => ({ min: 1, max: 1, zone: 'battlefield', text, ...extra });
const sp = (fn, more = {}) => [{ do: 'special', fn, ...more }];

/** Whole effect text -> steps. `~` stands for the card itself. */
export const SPECIALS = [
  [/^do the (fading|vanishing|myriad) procedure\.?$/i, m => ({ steps: [{ do: 'special', fn: m[1].toLowerCase() }] })],
  [/^do the cumulative upkeep procedure for (.+?)\.?$/i, m => ({ steps: [{ do: 'special', fn: 'cumulative', ...(/life/.test(m[1]) ? { life: parseInt(m[1], 10) } : { cost: m[1] }) }] })],
  [/^Reveal the top card of your library and put that card into your hand\. You lose life equal to its mana value\. You may repeat this process any number of times\.$/, () => ({ steps: sp('adNauseam') })],
  [/^Choose a card name\. Exile the top six cards of your library, then reveal cards from the top of your library until you reveal a card with the chosen name\. Put that card into your hand and exile all other cards revealed this way\.$/, () => ({ steps: sp('consultation') })],
  [/^Exile the top card of your library\. You may put that card into your hand unless it has the same name as another card exiled this way\. Repeat this process until/, () => ({ steps: sp('taintedPact') })],
  [/^look at the top X cards of your library, where X is your devotion to blue\. Put up to one of them on top of your library and the rest on the bottom of your library in a random order\. If X is greater than or equal to the number of cards in your library, you win the game\.$/i, () => ({ steps: sp('oracleWin') })],
  [/^You can't lose the game this turn and your opponents can't win the game this turn\. Until end of turn, damage that would reduce your life total to less than 1 reduces it to 1 instead\.$/, () => ({ steps: sp('rulesFor', { rules: [{ q: 'cantLose', who: 'you' }, { q: 'cantWin', who: 'opp' }, { q: 'floor1', who: 'you' }], until: 'eot' }) })],
  [/^Until your next turn, your life total can't change and you gain protection from everything\. All permanents you control phase out\.\nExile ~\.$/, () => ({ steps: [...sp('rulesFor', { rules: [{ q: 'lifeLocked', who: 'you' }, { q: 'playerProtected', who: 'you' }], until: 'yourTurn' }), ...sp('phaseOut', { all: true }), { do: 'exile', what: { ref: 'self' } }] })],
  [/^Until end of turn, you may play lands and cast spells from your graveyard\.\nIf a card would be put into your graveyard from anywhere this turn, exile that card instead\.$/, () => ({ steps: sp('rulesFor', { rules: [{ q: 'playFromGrave', who: 'you' }, { q: 'landsFromGrave', who: 'you' }, { q: 'exileMyGrave', who: 'you' }], until: 'eot' }) })],
  [/^sacrifice it unless you sacrifice any number of creatures with total power (\d+) or greater\.$/i, m => ({ steps: sp('sacPower', { n: +m[1] }) })],
  [/^Counter target spell\. Choose 1, 2, or 3 at random\. Its controller mills that many cards, then exiles cards from the top of their library until/, () => ({ targets: [{ min: 1, max: 1, zone: 'stack', filter: parseFilter('spell'), text: 'target spell' }], steps: sp('trickery') })],
  [/^each other player copies that spell\. Each of those players may choose new targets for their copy\.$/i, () => ({ steps: sp('hiveMind') })],
  [/^Each player exiles all creature cards from their graveyard, then sacrifices all creatures they control, then puts all cards they exiled this way onto the battlefield\.$/, () => ({ steps: sp('livingEnd') })],
  [/^Exile target creature and put two time counters on it\. If it doesn't have suspend, it gains suspend\.$/, () => ({ targets: [T('target creature', { filter: C })], steps: sp('suspendIt') })],
  [/^Each player gains control of all creatures they own\.$/, () => ({ steps: sp('homeward') })],
  [/^(?:target instant or sorcery card in your graveyard gains flashback until end of turn|Each instant and sorcery card in your graveyard gains flashback until end of turn)\. The flashback cost is equal to its mana cost\.$/i, m => /^target/i.test(m[0]) ? { targets: [{ min: 1, max: 1, zone: 'graveyard', whose: 'you', filter: parseFilter('instant or sorcery card'), text: 'target instant or sorcery card in your graveyard' }], steps: sp('giveFlashback') } : { steps: sp('giveFlashback', { all: true }) }],
  [/^Each other creature becomes a copy of target nonlegendary creature until end of turn\.$/, () => ({ targets: [T('target nonlegendary creature', { filter: parseFilter('nonlegendary creature') })], steps: sp('mirror') })],
  [/^Choose a nonlegendary creature on the battlefield\. Target creature becomes a copy of that creature until end of turn\.$/, () => ({ targets: [T('target creature', { filter: C })], steps: sp('cytoshape') })],
  [/^Copy target instant or sorcery spell, except that the copy is red\. You may choose new targets for the copy\.$/, () => ({ targets: [{ min: 1, max: 1, zone: 'stack', filter: parseFilter('instant or sorcery spell'), text: 'target instant or sorcery spell' }], steps: sp('fork') })],
  [/^Choose any number of target creatures you control\. For each of them, create a token that's a copy of that creature, except it has haste\. Exile those tokens at the beginning of the next end step\.$/, () => ({ targets: [T('any number of target creatures you control', { min: 0, max: 99, filter: parseFilter('creature you control') })], steps: sp('twinflame') })],
  [/^if it's on the battlefield, it loses "enchant creature card in a graveyard" and gains "enchant creature put onto the battlefield with ~\." Return enchanted creature card to the battlefield under your control and attach ~ to it\. When ~ leaves the battlefield, that creature's controller sacrifices it\.$/i, () => ({ steps: sp('animate') })],
  [/^you may draw two additional cards\. If you do, choose two cards in your hand drawn this turn\. For each of those cards, pay 4 life or put the card on top of your library\.$/i, () => ({ steps: sp('sylvan') })],
  [/^exile that card from your graveyard\.$/i, () => ({ steps: sp('exileThat') })],
  [/^Exile the top card of your library face down\. Put that card into your hand at the beginning of your next end step\.$/, () => ({ steps: sp('necro') })],
  [/^Counter target spell\. At the beginning of your next main phase, add an amount of \{C\} equal to that spell's mana value\.$/, () => ({ targets: [{ min: 1, max: 1, zone: 'stack', filter: parseFilter('spell'), text: 'target spell' }], steps: sp('drain') })],
  [/^Choose a nonland card name\. Target player reveals their hand and discards all cards with that name\.$/, () => ({ targets: [{ min: 1, max: 1, player: 'any', text: 'target player' }], steps: sp('therapy') })],
  [/^sacrifice that many nontoken permanents\. If you can't, you lose the game\.$/i, () => ({ steps: sp('lichPay') })],
  [/^return to your hand target artifact card in your graveyard with lesser mana value\.$/i, () => ({ targets: [{ min: 1, max: 1, zone: 'graveyard', whose: 'you', filter: parseFilter('artifact card'), lesser: true, text: 'target artifact card in your graveyard with lesser mana value' }], steps: [{ do: 'toHand', what: { ref: 'target', i: 0 } }] })],
  [/^that player's life total becomes (\d+)\. ~ assigns no combat damage this combat\.$/i, m => ({ steps: [...sp('lifeBecomes', { n: +m[1] }), { do: 'rule', what: { ref: 'self' }, rule: 'assigns no combat damage' }] })],
  [/^Untap target attacking creature\. Prevent all combat damage that would be dealt to and dealt by that creature this turn\.$/, () => ({ targets: [T('target attacking creature', { filter: parseFilter('attacking creature') })], steps: [{ do: 'untap', what: { ref: 'target', i: 0 } }, { do: 'rule', what: { ref: 'target', i: 0 }, rule: 'no combat damage' }] })],
  [/^change the target of target spell or ability with a single target\.$/i, () => ({ targets: [{ min: 1, max: 1, ability: true, filter: parseFilter('spell'), zone: 'stack', single: true, text: 'target spell or ability with a single target' }], steps: sp('retarget') })],
  [/^it becomes an Aura with enchant creature\. Manifest the top card of your library and attach ~ to it\.$/i, () => ({ steps: sp('formAura') })],
  [/^Search your library for an artifact card with mana cost \{0\} or \{1\}, put it onto the battlefield, then shuffle\.$/, () => ({ steps: [{ do: 'search', say: 'for an artifact card with mana cost {0} or {1}', filter: { ...parseFilter('artifact card'), costs: ['{0}', '{1}'] }, amount: 1, to: 'battlefield' }] })],
];

export const specialMethods = {
  /** A card name, typed or picked. Nobody sees hidden cards through the suggestions: only what this player knows. */
  *nameCard(p, title) {
    const known = new Set(); for (const o of Object.values(this.s.objs)) if (o.def && o.kind === 'card' && !o.token && (o.owner === p || !['library', 'hand'].includes(o.zone) && !o.faceDown)) known.add(o.defs?.[0].name || o.def.name), o.def.layout === 'split' && known.add(o.defs[1].name);
    const a = yield* this.ask({ kind: 'name', player: p, title, suggest: [...known].sort() });
    this.log(`${this.player(p).name} names ${a.name}.`); return a.name;
  },
  copyDef(id) { // copiable values: what's printed, plus copy effects (707.2)
    const o = this.obj(id); if (!o) return null; if (o.faceDown) return downDef(o.down); if (o.doors) return { ...roomDef(o.roomDefs || o.defs, [false, false]), roomDefs: o.roomDefs || o.defs };
    const f = this.s.fx.filter(f => f.ids.includes(id) && f.mods.some(m => m.copy)).at(-1); return f ? f.mods.find(m => m.copy).copy : o.def.bestowBase || o.def;
  },
  phaseOut(ids) { // 702.26: treated as though it doesn't exist; what's attached goes along
    const f = this.field(), go = new Map();
    for (const id of ids) if (f.has(id)) go.set(id, null);
    for (let more = true; more;) { more = false; for (const c of f.values()) { const h = this.obj(c.id).attachedTo; if (h != null && go.has(h) && !go.has(c.id)) { go.set(c.id, h); more = true; } } }
    for (const [id, host] of go) { this.s.lki[id] = f.get(id); const o = this.obj(id); o.phased = true; o.phasedWith = ids.includes(id) ? null : host; o.phasedBy = f.get(id).controller; o.attacking = null; o.blocking = null; o.band = null; }
    this.dirty(); if (go.size) this.log(`${[...go.keys()].map(i => this.s.lki[i].name).join(', ')} phase${go.size > 1 ? '' : 's'} out.`, { rule: '702.26b' });
  },
  /** At the start of the untap step, everything at once: the phased-out come back, those with phasing leave (502.1). */
  phasingStep(me) {
    const s = this.s, back = s.zones.battlefield.filter(id => { const o = this.obj(id); return o.phased && o.phasedWith == null && o.phasedBy === me; });
    const away = [...this.field().values()].filter(c => c.controller === me && c.keywords.has('phasing')).map(c => c.id);
    for (let list = back; list.length;) { for (const id of list) { const o = this.obj(id); o.phased = false; o.phasedWith = null; } list = s.zones.battlefield.filter(id => { const o = this.obj(id); return o.phased && o.phasedWith != null && !this.obj(o.phasedWith)?.phased; }); if (list.some(id => this.obj(id).phasedWith == null)) break; }
    this.dirty(); if (back.length) this.log(`${back.map(i => this.name(i)).join(', ')} phase${back.length > 1 ? '' : 's'} in.`, { rule: '702.26c' });
    if (away.length) this.phaseOut(away);
  },
  /** Exiled with suspend: at its owner's upkeep a time counter goes; after the last one it's cast for free (702.62). */
  *suspendTick(st, ctx) {
    const o = this.obj(ctx.self); if (o?.zone !== 'exile' || !(o.counters.time > 0)) return;
    o.counters.time--; this.dirty(); this.log(`${o.def.name}: a time counter is removed (${o.counters.time} left).`);
    if (o.counters.time) return;
    const p = o.owner; if (o.def.types.includes('land') || this.whyNotCast(p, o.id, 0, { free: true })) { this.log(`${o.def.name} can't be cast, so it stays in exile.`); return; }
    const before = this.s.zones.stack.length, id = o.id; if (yield* this.cast(p, id, { free: true })) { const n = this.obj(this.s.moved[id]); if (n && this.s.zones.stack.length > before && n.def.types.includes('creature')) n.suspendHaste = true; this.dirty(); }
  },
  *setLife(p, n) { const d = n - this.player(p).life; if (d > 0) yield* this.gainLife(p, d); else if (d < 0) yield* this.loseLife([{ player: p, n: -d }]); }, // 119.5

  *special(st, ctx) {
    const s = this.s, you = ctx.you, me = this.player(you), top = () => me.library[0];
    switch (st.fn) {
      case 'formAura': { // it stays one for as long as it's there
        if (this.obj(ctx.self)?.zone === 'battlefield') this.addFx(you, ctx.self, [ctx.self], [{ layer: 4, addSubs: ['Aura'] }, { layer: 6, add: { kind: 'enchant', filter: C, text: 'Enchant creature' } }], null);
        const r = yield* this.manifestTop(you, 1, 'manifest'), o = this.obj(ctx.self); if (r[0] != null && o?.zone === 'battlefield') { o.attachedTo = r[0]; o.ts = s.ts++; this.dirty(); } return;
      }
      case 'retarget': { // 115.7a: another legal target, or it stays as it is
        const id = ctx.targets[0][0], o = this.obj(id), e = o?.effect || o?.ability?.effect || o?.def?.abilities.find(a => a.kind === 'spell')?.effect; if (o?.zone !== 'stack' || !e) return; const i = o.targets.findIndex(l => l.length), was = o.targets[i][0];
        const l = this.candidates(o.controller, e.targets[i], o).filter(k => k !== was); if (!l.length) { this.log('There is no other legal target, so nothing changes.', { rule: '115.7a' }); return; }
        const r = yield* this.choose(you, 'target', `New target for ${this.name(id)}`, l.map(k => this.opt(k)), { always: true, source: id }); o.targets[i] = r; if (o.division) o.division = { [r[0]]: o.division[was] }; this.dirty(); this.log(`${this.name(id)} now targets ${this.name(r[0])}.`); this.targetedEvents(o); return;
      }
      case 'unearth': { // 702.84a
        if (this.obj(ctx.self)?.zone !== 'graveyard') return; const m = yield* this.moveAll([{ id: ctx.self, to: 'battlefield', controller: you, exileOnLeave: true }], ctx), n = m[ctx.self]; if (n == null) return; this.addFx(you, ctx.self, [n], [{ layer: 6, add: keyword('haste') }], null);
        s.delayed.push({ at: 'end', made: `${s.turn}/${s.step}`, controller: you, source: n, name: this.name(n), ch: this.ch(n), ability: { text: 'At the beginning of the next end step, exile it (unearth).', effect: { targets: [], steps: [{ do: 'exile', what: { ref: 'it' } }] } }, ctx: { you, self: n, it: [n], map: {} } }); return;
      }
      case 'embalm': { const d = this.obj(ctx.stackId)?.srcDef; if (!d) return; const e = st.how === 'eternalize'; yield* this.makeTokens(you, { ...d, cost: '', colors: [e ? 'B' : 'W'], subtypes: [...new Set([...d.subtypes, 'Zombie'])], ...(e ? { power: 4, toughness: 4, abilities: d.abilities.filter(a => !(a.cda && a.mods?.some(m => m.layer === '7a'))) } : {}) }, 1, {}); return; } // 702.128, 702.129
      case 'encore': { // 702.141a: one for each opponent, and it must attack that opponent
        const d = this.obj(ctx.stackId)?.srcDef, made = []; if (!d) return; for (const p of this.opponents(you)) for (const id of yield* this.makeTokens(you, d, 1, {})) { made.push(id); this.obj(id).mustAttack = { player: p, turn: s.turn }; }
        if (!made.length) return; this.addFx(you, ctx.self, made, [{ layer: 6, add: keyword('haste') }], null);
        s.delayed.push({ at: 'end', made: `${s.turn}/${s.step}`, controller: you, source: ctx.self, name: d.name, ch: ctx.src, ability: { text: 'At the beginning of the next end step, sacrifice those tokens.', effect: { targets: [], steps: [{ do: 'sacrificeIt', what: { ref: 'it' } }] } }, ctx: { you, self: ctx.self, it: made, map: {} } }); return;
      }
      case 'suspendTick': return yield* this.suspendTick(st, ctx);
      case 'rulesFor': for (const r of st.rules) s.rulesFor.push({ ...r, you, source: ctx.self, name: ctx.src?.name || 'An effect', until: st.until }); this.dirty(); return;
      case 'adNauseam': while (top() != null) {
        const c = this.ch(top()); this.log(`${me.name} reveals ${c.name}.`); yield* this.moveAll([{ id: top(), to: 'hand' }]); yield* this.loseLife([{ player: you, n: c.mv }]);
        if (top() == null || !(yield* this.yes(you, `Reveal another card? You're at ${me.life} life.`))) return;
      } return;
      case 'consultation': {
        const name = yield* this.nameCard(you, 'Choose a card name'); const six = me.library.slice(0, 6); if (six.length) yield* this.moveAll(six.map(id => ({ id, to: 'exile' })));
        while (top() != null) { const id = top(), n = this.name(id); this.log(`${me.name} reveals ${n}.`); if (this.named(id, name)) { yield* this.moveAll([{ id, to: 'hand' }]); return; } yield* this.moveAll([{ id, to: 'exile', silent: true }]); }
        this.log(`${me.name}'s library is empty: every card is exiled.`); return;
      }
      case 'taintedPact': { const seen = new Set(); while (top() != null) { const n = this.name(top()), same = seen.has(n); seen.add(n); const m = yield* this.moveAll([{ id: top(), to: 'exile' }]), id = Object.values(m)[0]; if (same) { this.log(`A second ${n}: the process stops.`); return; } if (id != null && (yield* this.yes(you, `Put ${n} into your hand?`, { cards: [id] }))) { yield* this.moveAll([{ id, to: 'hand' }]); return; } } return; }
      case 'oracleWin': {
        const x = this.num({ devotion: 'U' }, ctx), look = me.library.slice(0, x), before = me.library.length;
        if (look.length) { const r = yield* this.choose(you, 'top', `Put up to one of these on top of your library. The rest go on the bottom at random.`, look.map(i => this.opt(i)), { min: 0, max: 1, always: true }); const rest = look.filter(i => !r.includes(i)); this.shuffleList(rest); me.library = [...r, ...me.library.filter(i => !look.includes(i)), ...rest]; this.dirty(); }
        this.log(`Devotion to blue is ${x}; the library has ${before} card${before === 1 ? '' : 's'}.`); if (x >= me.library.length) this.win(you); return;
      }
      case 'phaseOut': this.phaseOut(st.all ? this.permanents(null, ctx).filter(c => c.controller === you).map(c => c.id) : this.objsOf(st.what, ctx)); return;
      case 'sacPower': {
        const me0 = this.obj(ctx.self), list = this.permanents(C, ctx).filter(c => c.controller === you), total = ks => ks.reduce((n, k) => n + Math.max(0, this.ch(+k)?.power ?? 0), 0);
        if (list.length && total(list.map(c => c.id)) >= st.n) { const r = yield* this.choose(you, 'sacrifice', `Sacrifice creatures with total power ${st.n} or more, or none and lose ${this.name(ctx.self)}`, list.map(c => this.opt(c.id)), { min: 0, max: list.length, always: true, check: ks => !ks.length || total(ks) >= st.n ? null : `That's only ${total(ks)} power.` }); if (r.length) { yield* this.sacrificeThese(you, r); return; } }
        if (me0?.zone === 'battlefield') yield* this.sacrificeThese(you, [ctx.self]); return;
      }
      case 'trickery': {
        const id = ctx.targets[0][0], o = this.obj(id); if (!o) return; const who = o.controller, name = this.name(id), p = this.player(who); yield* this.counterIt(id);
        const n = 1 + Math.floor(this.random() * 3); this.log(`The random number is ${n}.`); yield* this.mill(who, n); const seen = []; let hit = null;
        while (p.library.length) { const m = yield* this.moveAll([{ id: p.library[0], to: 'exile' }]), k = Object.values(m)[0]; if (k == null) break; seen.push(k); const c = this.ch(k); if (!c.types.includes('land') && c.name !== name) { hit = k; break; } }
        if (hit && !this.whyNotCast(who, hit, 0, { free: true }) && (yield* this.yes(who, `Cast ${this.name(hit)} without paying its mana cost?`, { cards: [hit] }))) yield* this.cast(who, hit, { free: true });
        const rest = seen.filter(i => this.obj(i)?.zone === 'exile'); this.shuffleList(rest); for (const i of rest) this.relocate(i, 'library'); return;
      }
      case 'hiveMind': { const id = ctx.it?.[0]; if (!this.spellOf(id)) return; const caster = ctx.that; for (const p of this.order()) if (p !== caster) yield* this.copySpell(id, p); return; }
      case 'livingEnd': {
        const all = this.order().flatMap(p => this.player(p).graveyard.filter(i => this.ch(i).types.includes('creature')).map(id => ({ id, p }))); const m = all.length ? yield* this.moveAll(all.map(x => ({ id: x.id, to: 'exile' }))) : {};
        const die = this.permanents(C, ctx); if (die.length) yield* this.moveAll(die.map(c => ({ id: c.id, to: 'graveyard', cause: 'sacrifice' })));
        const back = all.filter(x => this.obj(m[x.id])?.zone === 'exile'); if (back.length) yield* this.moveAll(back.map(x => ({ id: m[x.id], to: 'battlefield', controller: x.p }))); return;
      }
      case 'suspendIt': { const m = yield* this.moveAll((ctx.targets[0] || []).map(id => ({ id, to: 'exile' }))); for (const k of Object.values(m)) { const o = this.obj(k); if (o?.zone === 'exile') { o.suspended = true; o.counters.time = (o.counters.time || 0) + 2; } } this.dirty(); return; }
      case 'homeward': for (const p of this.order()) { const ids = this.permanents(C, ctx).filter(c => c.owner === p && c.controller !== p).map(c => c.id); if (ids.length) { this.addFx(p, ctx.self, ids, [{ layer: 2, control: p }], null); this.log(`${this.player(p).name} gets back ${ids.map(i => this.name(i)).join(', ')}.`); } } return;
      case 'giveFlashback': { const f = parseFilter('instant or sorcery'), ids = st.all ? me.graveyard.filter(i => matches(f, this.ch(i), {})) : ctx.targets[0]; for (const id of ids) if (this.obj(id)) this.addFx(you, ctx.self, [id], [{ layer: 6, add: { kind: 'flashback', cost: this.obj(id).def.cost, none: !this.obj(id).def.cost, text: `Flashback ${this.obj(id).def.cost}` } }], 'eot'); return; }
      case 'mirror': { const k = ctx.targets[0][0], d = this.copyDef(k); if (d) { const ids = this.permanents(C, ctx).filter(c => c.id !== k).map(c => c.id); if (ids.length) this.addFx(you, ctx.self, ids, [{ layer: 1, copy: d }], 'eot'); this.log(`Every other creature becomes a copy of ${d.name}.`); } return; }
      case 'cytoshape': { const l = this.permanents(parseFilter('nonlegendary creature'), ctx); if (!l.length) return; const r = yield* this.choose(you, 'copy', 'Choose a nonlegendary creature to copy', l.map(c => this.opt(c.id))), t = ctx.targets[0].filter(i => this.field().has(i)); if (t.length) { this.addFx(you, ctx.self, t, [{ layer: 1, copy: this.copyDef(r[0]) }], 'eot'); this.log(`${this.ch(t[0]).name} is now a copy.`); } return; }
      case 'fork': { const k = ctx.targets[0][0]; if (this.obj(k)?.zone !== 'stack') return; const n = yield* this.copySpell(k, you); const o = this.obj(n); if (o) { o.def = { ...o.def, colors: ['R'] }; this.dirty(); } return; }
      case 'twinflame': {
        const made = []; for (const k of ctx.targets[0] || []) { const d = this.copyDef(k); if (d) made.push(...(yield* this.makeTokens(you, d, 1, { kw: ['haste'] }))); }
        if (made.length) s.delayed.push({ at: 'end', made: `${s.turn}/${s.step}`, controller: you, source: ctx.self, name: ctx.src?.name || 'Twinflame', ch: ctx.src, ability: { text: 'At the beginning of the next end step, exile those tokens.', effect: { targets: [], steps: [{ do: 'exile', what: { ref: 'it' } }] } }, ctx: { you, self: ctx.self, it: made, map: {} } }); return;
      }
      case 'animate': {
        const aura = this.obj(ctx.self), card = aura?.attachedTo; if (aura?.zone !== 'battlefield' || this.obj(card)?.zone !== 'graveyard') return;
        aura.animates = -1; const m = yield* this.moveAll([{ id: card, to: 'battlefield', controller: you }], ctx), n = m[card]; const a = this.obj(ctx.self); if (!a) return;
        if (n != null && this.obj(n)?.zone === 'battlefield') { a.animates = n; a.attachedTo = n; a.ts = s.ts++; } else a.attachedTo = null; this.dirty();
        if (n != null) s.delayed.push({ when: { type: 'leaves', id: ctx.self }, controller: you, source: ctx.self, name: ctx.src?.name || a.def.name, ch: ctx.src, ability: { text: `When it leaves the battlefield, that creature's controller sacrifices it.`, effect: { targets: [], steps: [{ do: 'special', fn: 'sacByController' }] } }, ctx: { you, self: ctx.self, it: [n], map: {} } }); return;
      }
      case 'sacByController': for (const k of ctx.it) { const c = this.field().get(k); if (c) yield* this.sacrificeThese(c.controller, [k]); } return;
      case 'sylvan': {
        if (!(yield* this.yes(you, 'Draw two additional cards?'))) return; yield* this.draw(you, 2);
        for (let k = 0; k < 2; k++) { const l = me.hand.filter(i => this.obj(i).drawnTurn === s.turn && !this.obj(i).sylvan); if (!l.length) return; const r = yield* this.choose(you, 'sylvan', `Choose a card drawn this turn (${k + 1} of 2)`, l.map(i => this.opt(i))), id = r[0]; this.obj(id).sylvan = true;
          if (me.life >= 4 && (yield* this.yes(you, `Pay 4 life to keep ${this.name(id)}? If not, it goes on top of your library.`, { cards: [id] }))) yield* this.loseLife([{ player: you, n: 4 }]); else yield* this.moveAll([{ id, to: 'library', where: 'top', silent: true }]); } return;
      }
      case 'exileThat': yield* this.moveAll(this.objsOf({ ref: 'it' }, ctx).filter(i => this.obj(i).zone === 'graveyard').map(id => ({ id, to: 'exile' }))); return;
      case 'necro': { if (top() == null) return; const m = yield* this.moveAll([{ id: top(), to: 'exile', faceDown: true, silent: true }]), n = Object.values(m)[0]; this.log(`${me.name} exiles the top card face down.`); s.delayed.push({ at: 'end', your: true, made: `${s.turn}/${s.step}`, controller: you, source: ctx.self, name: ctx.src?.name || '', ch: ctx.src, ability: { text: 'Put that card into your hand.', effect: { targets: [], steps: [{ do: 'toHand', what: { ref: 'it' } }] } }, ctx: { you, self: ctx.self, it: [n], map: {} } }); return; }
      case 'drain': { const id = ctx.targets[0][0], n = this.ch(id)?.mv ?? 0; yield* this.counterIt(id); s.delayed.push({ at: 'main', your: true, made: `${s.turn}/${s.step}`, controller: you, source: ctx.self, name: ctx.src?.name || '', ch: ctx.src, ability: { text: `Add {C} equal to that spell's mana value (${n}).`, effect: { targets: [], steps: [{ do: 'mana', each: 'C', amount: n }] } }, ctx: { you, self: ctx.self, it: [], map: {} } }); return; }
      case 'therapy': { const name = yield* this.nameCard(you, 'Choose a nonland card name'), p = +String(ctx.targets[0][0]).slice(1), h = this.player(p).hand; this.log(`${this.player(p).name} reveals ${h.map(i => this.name(i)).join(', ') || 'an empty hand'}.`); yield* this.discard(p, h.filter(i => this.named(i, name))); return; }
      case 'lichPay': { const n = ctx.n || 0, l = this.permanents(null, ctx).filter(c => c.controller === you && !c.token); if (l.length < n) { this.lose(you, `can't sacrifice ${n} nontoken permanents`); return; } if (n) yield* this.sacrificeThese(you, yield* this.choose(you, 'sacrifice', `Sacrifice ${n} nontoken permanent${n > 1 ? 's' : ''}`, l.map(c => this.opt(c.id)), { min: n, max: n })); return; }
      case 'lifeBecomes': if (ctx.that != null) yield* this.setLife(ctx.that, st.n); return;
      case 'returnLinked': { const ids = (s.linked[ctx.self] || []).filter(i => this.obj(i)?.zone === 'exile'); delete s.linked[ctx.self]; if (ids.length) yield* this.moveAll(ids.map(id => ({ id, to: st.to || 'battlefield', controller: st.under === 'you' ? you : this.obj(id).owner, tapped: st.tapped })), ctx); return; }
      case 'gainAbility': { const ids = this.objsOf(st.what, ctx).filter(i => this.obj(i).zone === 'battlefield'); if (ids.length) this.addFx(you, ctx.self, ids, st.mods, st.eot ? 'eot' : null); return; }
      case 'unlessPay': {
        const c = st.cost, need = c.mana ? readCost(c.mana, 0) : null, can = (!need || this.canPay(you, need)) && !this.whyNotPayOther(you, ctx.self, c) && (typeof c.life !== 'number' || me.life >= c.life);
        if (can && (yield* this.yes(you, `${st.text}?`, { source: ctx.self, step: st, ctx }))) { if ((!need || (yield* this.payMana(you, need, st.text))) && (yield* this.payOther(you, ctx.self, c, {}))) return; }
        return yield* this.steps(st.steps, ctx);
      }
    }
    if (this[st.fn]) return yield* this[st.fn](st, ctx);
    throw new Error('No code for ' + st.fn);
  },
};
