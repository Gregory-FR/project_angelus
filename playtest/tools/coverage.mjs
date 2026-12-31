// How much of the real card pool does the reader understand? Prints totals and what is missing most.
//   node tools/coverage.mjs [--top 40] [--kind triggers|effects|statics|activated|spells]
import { loadAll } from './cards.mjs';
import { makeDefs } from '../engine/oracle.js';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
export function coverage(only) {
  const r = { cards: 0, fullCards: 0, abilities: 0, full: 0, triggers: 0, trigCond: 0, trigFull: 0, missing: {} };
  const miss = (k, t) => { const m = r.missing[k] ||= new Map(); t = t.replace(/\{[^}]+\}/g, '{_}').replace(/\b\d+\b/g, 'N').slice(0, 110); m.set(t, (m.get(t) || 0) + 1); };
  for (const c of new Set(loadAll().values())) {
    if (c.cmd !== 'legal') continue; r.cards++; let ok = true;
    for (const d of makeDefs(c)) for (const a of d.abilities) {
      r.abilities++; if (a.unknown) ok = false; else r.full++;
      if (a.kind === 'triggered') { r.triggers++; if (!a.unknownTrigger) r.trigCond++; else miss('triggers', a.text.split(',')[0]); if (!a.unknown) r.trigFull++; else if (!a.unknownTrigger) miss('effects', a.effectText || a.text); }
      else if (a.unknown) miss({ static: 'statics', activated: 'activated', spell: 'spells' }[a.kind] || 'other', a.kind === 'activated' ? a.effectText : a.text);
    }
    if (ok) r.fullCards++;
  }
  return r;
}
if (process.argv[1].endsWith('coverage.mjs')) {
  const r = coverage(), p = (a, b) => `${a} of ${b} (${(100 * a / b).toFixed(1)}%)`;
  console.log(`cards fully understood      ${p(r.fullCards, r.cards)}\nabilities understood        ${p(r.full, r.abilities)}\ntrigger conditions noticed  ${p(r.trigCond, r.triggers)}\ntriggers fully automatic    ${p(r.trigFull, r.triggers)}`);
  const kind = arg('kind'); if (kind) for (const [t, n] of [...r.missing[kind]].sort((a, b) => b[1] - a[1]).slice(0, +arg('top', 40))) console.log(String(n).padStart(5), t.replace(/\n/g, ' / '));
}
