// "If nobody responds": plays a copy of the game forward until the stack is empty, and says what changed. The real game isn't touched.
// It never looks at anything a player couldn't know: it stops where a card is drawn, searched for or revealed, or where somebody has a real choice.
const HIDDEN = /\b(draws?|search(es)?|reveals?|mills?|scries|surveils|shuffles?|manifests?|cloaks?|face[ -]?up|explores?|discards?|cascade|look at)\b/i;
const field = g => new Map([...g.field().values()].map(c => { const o = g.obj(c.id); return [c.id, { name: g.name(c.id), who: c.controller, pt: c.types.includes('creature') ? `${c.power}/${c.toughness}` : null, counters: { ...o.counters }, tapped: !!o.tapped, token: !!o.token }]; }));
const list = l => l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`;

/** copy: a function that gives a fresh game in the same state. Returns {steps: [{name, who, times, text}], life: [[before, after]], cards: [{id, name, who, from, to}], gone, made, lost, stopped} */
export function forecast(copy, most = 400) {
  const g = copy(), s = g.s, before = { life: s.players.map(p => p.life), poison: s.players.map(p => p.poison), field: field(g) }; const steps = []; let stopped = null, asked = false, n = 0;
  while (g.decision && !s.over && (s.zones.stack.length || n && g.decision.kind !== 'priority')) {
    if (n++ > most) { stopped = 'It goes on and on. It may never end.'; break; }
    const q = g.decision, who = s.players[q.player]?.name;
    if (q.kind === 'priority') {
      const top = g.obj(s.zones.stack.at(-1)), last = s.passes >= s.players.filter(p => !p.lost).length - 1, words = top.ability?.text || !top.faceDown && top.def?.text || '';
      if (last) {
        if (HIDDEN.test(words)) { stopped = `Then ${g.name(top.id)} resolves. What comes of it isn't known yet.`; break; }
        const name = g.name(top.id), same = steps.find((x, i) => x.name === name && x.who === top.controller && x.text === words && i > steps.length - 6); same ? same.times++ : steps.push({ name, who: top.controller, id: top.source ?? top.id, text: words, times: 1 });
      }
      g.answer({ do: 'pass' });
    } else if (q.kind === 'choose' && q.what === 'may') { asked = true; g.answer({ pick: [q.options[0].key] }); }
    else if (q.kind === 'choose' && q.what === 'orderTriggers') { asked = true; g.answer({ pick: q.options.map(o => o.key) }); }
    else { stopped = `Then ${who === 'You' ? 'you have' : who + ' has'} a choice to make: ${q.title}`; break; }
  }
  const now = field(g), cards = [], gone = [], made = [];
  for (const [id, a] of before.field) { const b = now.get(id); if (!b) gone.push(a); else if (a.pt !== b.pt || a.who !== b.who || JSON.stringify(a.counters) !== JSON.stringify(b.counters)) cards.push({ id, name: a.name, who: b.who, from: a.pt, to: b.pt, counters: b.counters }); }
  for (const [id, b] of now) if (!before.field.has(id)) made.push(b);
  return { steps, count: steps.reduce((a, x) => a + x.times, 0), life: s.players.map((p, i) => [before.life[i], p.life]), poison: s.players.map((p, i) => [before.poison[i], p.poison]), cards, gone, made, lost: s.players.filter(p => p.lost).map(p => p.i), over: s.over?.text || null, stopped, asked, names: s.players.map(p => p.name) };
}
/** The same, in a few short lines. */
export function tell(f) {
  const out = [], P = f.names, piles = l => { const m = new Map(); for (const c of l) m.set(c.name, (m.get(c.name) || 0) + 1); return list([...m].map(([n, k]) => k > 1 ? `${k} ${n}` : n)); };
  f.life.forEach(([a, b], i) => { if (a !== b) out.push({ player: i, text: `${P[i]}: ${a} → ${b} life` }); }); f.poison.forEach(([a, b], i) => { if (a !== b) out.push({ player: i, text: `${P[i]}: ${b} poison` }); });
  const same = new Map(); for (const c of f.cards) { if (!c.to) { out.push({ id: c.id, player: c.who, text: `${c.name} changes` }); continue; } const k = `${c.name}|${c.from}|${c.to}|${c.who}`; same.has(k) ? same.get(k).n++ : same.set(k, { ...c, n: 1 }); }
  for (const c of same.values()) out.push({ id: c.id, player: c.who, text: `${c.n > 1 ? c.n + ' ' : ''}${c.name}: ${c.from} → ${c.to}` });
  if (f.gone.length) out.push({ text: `Leaves the battlefield: ${piles(f.gone)}` }); if (f.made.length) out.push({ text: `Arrives: ${piles(f.made)}` });
  if (f.over) out.push({ text: f.over }); else for (const i of f.lost) out.push({ player: i, text: `${P[i]} loses the game` });
  if (f.stopped) out.push({ stop: true, text: f.stopped }); return out;
}
