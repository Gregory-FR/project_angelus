/** What the table looks like now, for a film. */
export function snap(g, note = {}) {
  const cards = [];
  for (const c of g.field().values()) { const o = g.obj(c.id); cards.push({ id: c.id, name: c.name, who: c.controller, tapped: !!o.tapped, token: !!o.token, land: c.types.includes('land'), creature: c.types.includes('creature'), pt: c.types.includes('creature') ? `${c.power}/${c.toughness}` : '', counters: { ...o.counters }, on: o.attachedTo ?? null, attacking: o.attacking ?? null }); }
  const stack = g.s.zones.stack.map(i => { const o = g.obj(i); return { id: i, name: g.name(i), who: o.controller, card: o.kind === 'card' }; });
  return { cards, stack, life: g.s.players.map(p => p.life), graves: g.s.players.map(p => p.graveyard.map(i => ({ id: i, name: g.obj(i).def.name }))), hands: g.s.players.map(p => p.hand.length), lost: g.s.players.map(p => !!p.lost), ...note };
}
export const key = f => JSON.stringify([f.cards, f.stack, f.life, f.graves, f.lost]);
