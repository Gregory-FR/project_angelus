// Players that play themselves. `autoAnswer` thinks (smart.js); `randomAnswer` is the old careless one, still the best at finding bugs.
import { smartAnswer } from './smart.js';
/** A sensible answer. It always answers: if the thinking fails or gives something illegal, chance decides. */
export function autoAnswer(g, rand = Math.random) {
  if (!g.decision) return null; let a = null; try { a = smartAnswer(g); } catch (e) { autoAnswer.trouble?.(e, g); }
  if (a && !g.checkAnswer(g.decision, a)) return a; if (a) autoAnswer.trouble?.(new Error('not allowed: ' + JSON.stringify(a)), g);
  if (g.decision.kind === 'priority') return { do: 'pass' }; return randomAnswer(g, rand);
}
// Not clever: it plays what it can, attacks when that looks safe, and always gives a legal answer. Used for thousands of test games.
export function randomAnswer(g, rand = Math.random, wild = false) {
  const q = g.decision, pick = a => a[Math.floor(rand() * a.length)], shuffled = a => a.map(x => [rand(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  if (!q) return null;
  switch (q.kind) {
    case 'priority': {
      const a = q.actions.filter(x => !['pass', 'concede', ...(wild ? [] : ['mana'])].includes(x.type)), land = a.find(x => x.type === 'play'); if (land) return { do: land.key };
      const spells = a.filter(x => x.type === 'cast'); if (spells.length && rand() < 0.75) return { do: pick(spells).key };
      if (a.length && rand() < (wild ? 0.4 : 0.25)) return { do: pick(a).key };
      return { do: 'pass' };
    }
    case 'pay': return q.auto ? { auto: true } : q.actions.some(x => x.key === 'pay') ? { do: 'pay' } : q.cancel && rand() < 0.3 ? { cancel: true } : { do: pick(q.actions).key };
    case 'choose': {
      if (q.what === 'band') return { pick: [] };
      if (q.what === 'opening') return { pick: q.options.map(o => o.key) };
      if (q.what === 'mulligan') return { pick: ['keep'] };
      if (q.what === 'may') return { pick: [q.options[rand() < 0.85 ? 0 : 1].key] };
      let list = shuffled(q.options); const n = q.min + Math.floor(rand() * (q.max - q.min + 1));
      if (q.what === 'target' && !wild) { const mine = o => (o.player ?? g.ch(o.id)?.controller) === q.player; const good = /hexproof|\+\d\/\+\d|\+1\/\+1|untap/i.test(g.obj(q.source)?.ability?.text || g.obj(q.source)?.def?.text || ''); list.sort((a, b) => (mine(a) === good ? 0 : 1) - (mine(b) === good ? 0 : 1)); }
      if (q.apart) { const l = [...g.byOwner(list.map(o => o.key)).values()].map(x => x[0]); return { pick: l.slice(0, Math.max(n, q.min)) }; }
      const k = list.slice(0, q.what === 'search' ? 1 : Math.max(n, q.min)).map(o => o.key); return { pick: q.check?.(k) ? q.options.map(o => o.key).slice(0, q.max) : k };
    }
    case 'name': return { name: q.suggest.length ? pick(q.suggest) : 'Island' };
    case 'number': return { n: q.what === 'x' ? Math.min(q.max, q.max > 50 ? 3 : q.max) : q.min + Math.floor(rand() * (q.max - q.min + 1)) };
    case 'split': { if (q.suggest) return { split: q.suggest }; const s = {}; q.options.forEach(o => { s[o.key] = 0; }); let left = q.total; for (const o of q.options) if (left > 0) { s[o.key]++; left--; } s[q.options[0].key] += left; return { split: s }; }
    case 'attack': { const at = {}; for (const o of q.attackers) { const c = g.ch(o.id), foes = g.permanents().filter(x => x.controller !== q.player && x.types.includes('creature') && !x.tapped); if (o.must || rand() < (foes.every(f => (f.toughness || 0) < c.power || f.power < c.toughness) ? 0.85 : 0.3)) at[o.id] = o.only ? pick(o.only) : o.mustAt || pick(q.defenders).key; } if (g.checkAttack(q, at)) { const one = (q.attackers.find(o => o.must) || {}).id ?? Object.keys(at)[0]; const solo = one ? { [one]: at[one] } : {}; return { attacks: g.checkAttack(q, solo) ? {} : solo }; } return { attacks: at }; }
    case 'block': { const bl = {}; for (const b of shuffled(q.blockers)) if (rand() < 0.5) bl[b.id] = [pick(b.can)]; const count = {}; Object.values(bl).flat().forEach(a => { count[a] = (count[a] || 0) + 1; }); for (const b in bl) { const A = g.ch(bl[b][0]); if (count[bl[b][0]] < 2 && (A.keywords.has('menace') || A.rules.some(r => r.except === 'two')) || count[bl[b][0]] > 1 && A.rules.some(r => r.by === 'one')) delete bl[b]; } for (const o of q.attackers) if (g.ch(o.id).rules.some(r => r.rule === 'must be blocked if able') && !Object.values(bl).flat().includes(o.id)) { const f = q.blockers.find(b => b.can.includes(o.id) && !bl[b.id]); if (f) bl[f.id] = [o.id]; } return g.checkBlock(q, bl) ? { blocks: {} } : { blocks: bl }; }
    case 'byHand': return { done: true };
  }
  return { cancel: true };
}
