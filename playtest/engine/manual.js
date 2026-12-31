// Doing things by hand. Every one of these works at any moment, whoever's turn it is.
// quiet: just move the cardboard. Otherwise the rules react: things trigger, replacement effects apply.
import { parseText, tokenDef, parseEffect, cap, parseTypeLine } from './oracle.js';
const isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), num = k => +k.slice(1);
const fail = m => { const e = new Error(m); e.rule = true; throw e; };
export const ZONES = ['battlefield', 'hand', 'library', 'graveyard', 'exile', 'command', 'stack'];

export const manualMethods = {
  *manualOp(m, q) {
    const by = this.player(m.by ?? q.player)?.name || 'Someone', say = t => this.log(`By hand: ${t}`, { manual: true });
    const need = id => this.obj(+id) || fail('That card isn\'t there any more.');
    const onField = id => { const o = need(id); if (o.zone !== 'battlefield') fail('It isn\'t on the battlefield.'); return o; };
    switch (m.op) {
      case 'place': { const o = need(m.id); o.pos = m.x == null ? null : { x: +m.x, y: +m.y }; return; }
      case 'move': {
        const ids = [].concat(m.id).map(Number); ids.forEach(need); if (!ZONES.includes(m.to)) fail('There is no such zone.');
        const names = ids.map(i => this.name(i)).join(', ');
        if (ids.some(i => this.obj(i).kind === 'ability')) { for (const i of ids) this.offStack(i); say(`${by} takes ${names} off the stack.`); return; }
        if (m.to === 'stack') { for (const i of ids) { const n = this.relocate(i, 'stack', { controller: m.by ?? q.player }); this.obj(n).effect = this.castEffect(this.obj(n).def); } say(`${by} puts ${names} on the stack.`); return; }
        const where = m.where || (m.to === 'library' ? 'top' : 'bottom'), hidden = m.faceDown && m.to !== 'graveyard' || m.to === 'library' || m.to === 'hand' && ids.every(i => this.obj(i).zone === 'library');
        say(`${by} moves ${hidden && (m.faceDown || ids.every(i => ['library', 'hand'].includes(this.obj(i).zone))) ? `${ids.length} card${ids.length > 1 ? 's' : ''}` : names} to ${m.to === 'battlefield' ? 'the battlefield' : `the ${m.to}${m.to === 'library' ? ` (${where})` : ''}`}.`);
        const place = n => { if (m.x !== undefined && this.obj(n)) this.obj(n).pos = { x: +m.x, y: +m.y }; };
        const goes = m.attachTo == null || m.to !== 'battlefield' ? undefined : isPlayer(m.attachTo) ? m.attachTo : onField(m.attachTo).id; // what an Aura goes on
        if (m.quiet) for (const i of ids) { const o = this.obj(i); if (o.zone === m.to && m.to === 'battlefield') { place(i); continue; } const n = this.relocate(i, m.to, { where, controller: m.to === 'battlefield' ? m.controller ?? o.controller : undefined, faceDown: m.faceDown }); if (m.to === 'battlefield' && !m.faceDown) { const x = this.obj(n); if (x.def.loyalty !== undefined) x.counters.loyalty = +x.def.loyalty || 0; if (x.def.defense !== undefined) x.counters.defense = +x.def.defense || 0; } if (goes != null) { this.obj(n).attachedTo = goes; this.obj(n).ts = this.s.ts++; } if (m.tapped) this.obj(n).tapped = true; place(n); if (where === 'shuffle') this.shuffleList(this.player(o.owner).library); }
        else { const map = yield* this.moveAll(ids.map(id => ({ id, to: m.to, where, controller: m.controller ?? (m.to === 'battlefield' ? this.obj(id).controller : undefined), tapped: m.tapped, faceDown: m.faceDown, attachTo: goes, silent: true }))); Object.values(map).forEach(place); }
        this.dirty(); return;
      }
      case 'ready': { const ids = [].concat(m.id).map(Number); ids.forEach(onField); ids.forEach(i => { this.obj(i).since = -1; }); this.dirty(); if (!m.quiet) say(`${ids.map(i => this.name(i)).join(', ')} counts as here since last turn.`); return; }
      case 'tap': case 'untap': { const ids = [].concat(m.id).map(Number); ids.forEach(onField); if (m.quiet) { ids.forEach(i => { this.obj(i).tapped = m.op === 'tap'; }); this.dirty(); } else m.op === 'tap' ? this.tapAll(ids) : this.untapAll(ids); say(`${by} ${m.op}s ${ids.map(i => this.name(i)).join(', ')}.`); return; }
      case 'counters': {
        const n = Math.trunc(+m.n) || 0, kind = String(m.kind || '+1/+1').toLowerCase().slice(0, 30);
        if (isPlayer(m.id)) { const p = this.player(num(m.id)) || fail('No such player.'); if (kind === 'poison' || kind === 'energy') p[kind] = Math.max(0, p[kind] + n); else fail('Players can have poison or energy here.'); say(`${p.name} now has ${p[kind]} ${kind}.`); this.dirty(); return; }
        const o = need(m.id); if (n > 0 && !m.quiet && o.zone === 'battlefield') yield* this.addCounters([{ to: o.id, kind, n }], { by: m.by ?? q.player }); else { o.counters[kind] = Math.max(0, (o.counters[kind] || 0) + n); this.dirty(); } say(`${this.name(o.id)} now has ${o.counters[kind]} ${kind} counters.`); return;
      }
      case 'life': { const p = this.player(+m.player) || fail('No such player.'), n = Math.trunc(+m.n) || 0; if (m.quiet || m.set) { p.life = m.set ? n : p.life + n; this.dirty(); } else if (n > 0) yield* this.gainLife(p.i, n); else yield* this.loseLife([{ player: p.i, n: -n }]); say(`${p.name} is at ${p.life} life.`); return; }
      case 'damage': { const src = m.source ? this.ch(+m.source) : { id: null, name: 'Something', colors: [], types: [], keywords: new Set(), controller: m.by ?? q.player }; yield* this.damage([{ source: src, to: isPlayer(m.to) ? m.to : +m.to, n: Math.trunc(+m.n) || 0, combat: !!m.combat }]); return; }
      case 'draw': say(`${this.player(+m.player).name} draws ${m.n || 1}.`); yield* this.draw(+m.player, Math.min(200, +m.n || 1)); return;
      case 'mill': yield* this.mill(+m.player, Math.min(200, +m.n || 1)); return;
      case 'shuffle': this.shuffleList(this.player(+m.player).library); this.dirty(); say(`${this.player(+m.player).name} shuffles.`); return;
      case 'mana': { const p = this.player(+m.player ?? q.player); p.mana.push(...String(m.mana || '').toUpperCase().replace(/[^WUBRGC]/g, '')); this.dirty(); say(`${p.name} adds ${m.mana}.`); return; }
      case 'payByHand': this.player(+m.player).payByHand = !!m.on; return;
      case 'token': {
        const t = parseTypeLine(m.types || 'Token Creature'), [pw, to] = String(m.pt || '').split('/');
        const def = tokenDef({ name: m.name || undefined, types: t.types.length ? t.types : ['creature'], subtypes: t.subtypes, supertypes: t.supertypes.filter(x => x !== 'Token'), colors: String(m.colors || '').toUpperCase().replace(/[^WUBRG]/g, '').split(''), text: m.text || '', power: pw === '' ? undefined : +pw, toughness: to === undefined ? undefined : +to });
        const ids = yield* this.makeTokens(+(m.player ?? q.player), def, Math.min(100, Math.max(1, +m.n || 1)), { tapped: m.tapped }); if (m.x !== undefined) ids.forEach((i, k) => { this.obj(i).pos = { x: +m.x + k * 2, y: +m.y }; }); return;
      }
      case 'copy': { const o = onField(m.id); yield* this.makeTokens(+(m.player ?? q.player), this.copyDef(o.id), 1, {}); return; }
      case 'attach': { const o = onField(m.id); if (m.to == null) o.attachedTo = null; else { if (!isPlayer(m.to)) onField(m.to); o.attachedTo = isPlayer(m.to) ? m.to : +m.to; o.ts = this.s.ts++; } this.dirty(); say(`${this.name(o.id)} is ${m.to == null ? 'detached' : `attached to ${this.name(o.attachedTo)}`}.`); return; }
      case 'control': { const o = onField(m.id); o.controller = +m.player; delete o.pos; this.dirty(); this.field(); say(`${this.player(+m.player).name} now controls ${this.name(o.id)}.`); return; }
      case 'flip': { const o = need(m.id); if (o.faceDown) { o.faceDown = false; o.down = null; } else if (o.defs?.length > 1) o.def = o.defs[(o.def.face + 1) % o.defs.length]; else o.faceDown = true; this.dirty(); say(`${by} turns ${this.name(o.id)} over.`); return; }
      case 'pt': { const o = onField(m.id); this.addFx(m.by ?? q.player, o.id, [o.id], [{ layer: '7c', p: Math.trunc(+m.p) || 0, t: Math.trunc(+m.t) || 0 }], m.forever ? null : 'eot'); say(`${this.name(o.id)} gets ${m.p}/${m.t}${m.forever ? '' : ' until end of turn'}.`); return; }
      case 'ability': { // put any text on the stack; if the reader understands it, it resolves by itself
        const you = m.by ?? q.player, src = m.source != null ? this.obj(+m.source) : null, c = src && this.ch(src.id), text = String(m.text || '').slice(0, 600) || 'An ability';
        const def = { name: c?.name, types: ['creature'], subtypes: [], supertypes: [] }, parsed = parseText(text, def).find(a => a.kind === 'triggered'), effect = parsed?.effect || parseEffect(cap(text.replace(/\bthis (?:creature|permanent|land|artifact|enchantment|card)\b/gi, '~')));
        yield* this.putTrigger({ controller: you, source: src?.id, name: c?.name || m.name || 'By hand', ch: c || undefined, ability: { text, effect: effect?.modes || effect ? effect : null }, ctx: { you, self: src?.id, src: c, it: [], map: {} }, cause: 'put there by hand' }); return;
      }
      case 'stackOrder': { const k = this.s.zones.stack, want = m.order.map(Number); if (want.length !== k.length || want.some(i => !k.includes(i))) fail('That isn\'t the same stack.'); this.s.zones.stack = want; this.dirty(); say(`${by} reorders the stack.`); return; }
      case 'counterSpell': yield* this.counterIt(need(m.id).id); return;
      case 'reveal': say(`${by} reveals ${[].concat(m.id).map(i => this.name(need(i).id)).join(', ')}.`); return;
      case 'run': if (typeof m.run !== 'function') fail('Only the trigger spotter can do that.'); yield* m.run(this); return;
      case 'step': case 'note': say(String(m.text || '').slice(0, 300)); return;
      default: fail('I don\'t know that action.');
    }
  },
};
