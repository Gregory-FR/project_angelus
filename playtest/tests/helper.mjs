// A small language for writing rules situations with real cards.
import { Game } from '../engine/game.js';
import { card } from '../tools/cards.mjs';
/**
 * table([{name, field:[names], hand, graveyard, library, life, commanders}], {step, active})
 * Cards on the field are put there before the game starts, so they aren't summoning sick for the first player.
 * 'Pacifism > Grizzly Bears' on a field puts the Aura or Equipment on that creature.
 */
export function table(players, { active = 0, step = 'main1', format, seed = 7, sick = false, order } = {}) {
  const g = new Game({
    players: players.map((p, i) => ({ name: p.name || ['Ana', 'Ben', 'Cal', 'Dee'][i], deck: [], commanders: (p.commanders || []).map(card), life: p.life })), seed, first: active, mulligans: false, shuffle: false, format, startStep: step,
    setup(g) {
      players.forEach((p, i) => {
        for (const n of p.library || Array(10).fill('Wastes')) g.newCard(card(n), i, 'library');
        for (const n of p.hand || []) g.newCard(card(n), i, 'hand');
        for (const n of p.graveyard || []) g.newCard(card(n), i, 'graveyard');
      });
      const on = [];
      for (const [i, whole] of order || players.flatMap((p, i) => (p.field || []).map(n => [i, n]))) {
        const [n, host] = whole.split(' > '), id = g.newCard(card(n), i, 'battlefield'), o = g.obj(id); o.since = sick ? 1e6 : -2;
        if (o.def.loyalty) o.counters.loyalty = o.def.loyalty; if (host) on.push([o, host]);
      }
      for (const [o, host] of on) o.attachedTo = g.s.zones.battlefield.find(i => g.obj(i).def.name === host);
    },
  });
  /** With a single legal target and no answer given, that's the one. */
  const one = ans => { while (!ans.length && g.decision?.what === 'target' && g.decision.options.length === 1 && g.decision.min === 1) g.answer({ pick: [g.decision.options[0].key] }); return t; };
  const t = {
    g,
    /** the id of a card by name: on the field first, then anywhere */
    id(name, who) { const all = Object.values(g.s.objs).filter(o => (o.def?.name || o.name) === name && (who === undefined || o.controller === who || o.owner === who)); const rank = z => ['battlefield', 'stack', 'hand', 'graveyard', 'exile', 'library', 'command'].indexOf(z); all.sort((a, b) => rank(a.zone) - rank(b.zone) || a.id - b.id); return all[0]?.id; },
    ids(name) { return Object.values(g.s.objs).filter(o => o.def?.name === name && o.zone === 'battlefield').map(o => o.id); },
    ch(name) { return g.ch(typeof name === 'number' ? name : t.id(name)); },
    pt(name) { const c = t.ch(name); return `${c.power}/${c.toughness}`; },
    get q() { return g.decision; },
    act(a) { g.answer(a); return t; },
    can(key) { return g.decision.actions.some(a => a.key === key); },
    /** cast "Name", answering the questions that follow in turn: names, 'p1', numbers, 'yes', or whole answers */
    cast(name, ...ans) { const o = g.obj(t.id(name)); const face = o ? 0 : 0; g.answer({ do: `cast:${idIn(name, ['hand', 'command', 'graveyard', 'exile'])}${face ? ':' + face : ''}` }); return one(ans).say(...ans); },
    /** cast it another way: 'facedown', 'fuse', 'escape' ... ; and special actions: 'up', 'door', 'plot', 'foretell' */
    castAs(name, alt, ...ans) { g.answer({ do: `cast:${idIn(name, ['hand', 'command', 'graveyard', 'exile'])}${ans[0]?.face || alt ? ':' + (ans[0]?.face ?? 0) : ''}${alt ? ':' + alt : ''}` }); if (ans[0]?.face !== undefined) ans.shift(); return one(ans).say(...ans); },
    special(kind, name, k, ...ans) { g.answer({ do: `${kind}:${typeof name === 'number' ? name : t.id(name)}${k !== undefined ? ':' + k : ''}` }); return t.say(...ans); },
    play(name) { g.answer({ do: `play:${idIn(name, ['hand'])}` }); return t; },
    use(name, i = 0, ...ans) { const id = typeof name === 'number' ? name : t.id(name), c = g.ch(id), list = c.abilities.map((a, k) => [a, k]).filter(x => x[0].kind === 'activated'); g.answer({ do: `act:${id}:${list[i][1]}` }); return one(ans).say(...ans); },
    say(...ans) {
      for (const a of ans) {
        const q = g.decision;
        if (a !== null && typeof a === 'object' && !Array.isArray(a)) { g.answer(a); continue; }
        if (q.kind === 'number') { g.answer({ n: a }); continue; }
        const pick = [].concat(a).map(x => { const o = q.options.find(o => o.key === x) || q.options.find(o => o.label === x) || q.options.find(o => String(o.text || '').includes(x) || String(o.label).includes(x)); if (!o) throw new Error(`"${x}" isn't an option of: ${q.title} [${q.options.map(o => o.label).join(' | ')}]`); return o.key; });
        g.answer({ pick });
      }
      return t;
    },
    pass(n = 1) { for (let i = 0; i < n; i++) g.answer({ do: 'pass' }); return t; },
    /** everybody passes until the stack is empty, or something other than priority is asked */
    resolve(limit = 200) { while (g.s.zones.stack.length && g.decision?.kind === 'priority' && limit--) g.answer({ do: 'pass' }); return t; },
    /** passes until a step (or a question that isn't priority) comes up */
    until(step, limit = 200) { while (!(g.s.step === step && g.decision?.kind === 'priority') && limit--) { const q = g.decision; if (!q) return t; if (q.kind === 'priority') g.answer({ do: 'pass' }); else if (q.kind === 'attack' && step !== 'attackers') g.answer({ attacks: {} }); else if (q.kind === 'block') g.answer({ blocks: {} }); else return t; } return t; },
    attack(map) { while (g.decision.kind !== 'attack') { if (g.decision.kind !== 'priority') throw new Error('Unexpected question: ' + g.decision.title); g.answer({ do: 'pass' }); } g.answer({ attacks: Object.fromEntries(Object.entries(map).map(([k, v]) => [/^\d+$/.test(k) ? k : t.id(k), /^p\d$/.test(v) ? v : typeof v === 'number' ? v : t.id(v)])) }); return t; },
    block(map) { while (g.decision.kind !== 'block') { if (g.decision.kind !== 'priority') throw new Error('Unexpected question: ' + g.decision.title); g.answer({ do: 'pass' }); } g.answer({ blocks: Object.fromEntries(Object.entries(map).map(([k, v]) => [/^\d+$/.test(k) ? k : t.id(k), [].concat(v).map(x => typeof x === 'number' ? x : t.id(x))])) }); return t; },
    life(i) { return g.s.players[i].life; },
    where(name) { const o = Object.values(g.s.objs).filter(o => o.def?.name === name); return o.map(x => x.zone).sort().join(','); },
    stack() { return g.s.zones.stack.map(i => g.name(i)); },
    has(name, k) { return t.ch(name).keywords.has(k); },
    log() { return g.s.log.map(l => l.text).join('\n'); },
    hand(m) { g.answer({ manual: m }); return t; },
  };
  const idIn = (name, zones) => { if (typeof name === 'number') return name; const who = g.decision.player; const o = Object.values(g.s.objs).filter(o => (o.defs || [o.def]).some(d => d?.name === name) && zones.includes(o.zone) && (o.owner === who || o.mayPlay)).sort((a, b) => zones.indexOf(a.zone) - zones.indexOf(b.zone))[0]; if (!o) throw new Error(`${name} isn't there to cast`); return o.id; };
  return t;
}
export const lands = (n, name = 'Forest') => Array(n).fill(name);
export { card, Game };
