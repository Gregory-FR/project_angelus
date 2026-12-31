// Paying mana: which lands to tap so that a cost can be met.
import { symbols } from './oracle.js';

/** "{1}{G/W}{G}" -> {pips: [[..acceptable colours]], generic, phyrexian, twobrid} */
export function readCost(cost, x = 0) {
  const r = { pips: [], generic: 0, phyrexian: [] };
  for (const y of symbols(cost)) {
    if (/^\d+$/.test(y)) r.generic += +y;
    else if (/^[XYZ]$/.test(y)) r.generic += x;
    else if (/P$/.test(y)) r.phyrexian.push(y.split('/').filter(c => c !== 'P'));
    else if (/^2\//.test(y)) r.pips.push([y[2], '2']);
    else if (y === 'S') r.pips.push(['S']);
    else r.pips.push(y.split('/'));
  }
  return r;
}
export const showCost = r => (r.generic || !r.pips.length ? `{${r.generic}}` : '') + r.pips.map(p => `{${p.join('/')}}`).join('');

/** Which units of the pool pay this cost? Returns indexes, or null. Colourless is spent on generic first. */
export function payFrom(pool, need, first = 0) { // the first ones have strings attached: use those where they fit
  const used = new Set();
  const pips = [...need.pips].sort((a, b) => a.length - b.length);
  let generic = need.generic;
  const go = i => {
    if (i === pips.length) {
      const free = pool.map((c, k) => k).filter(k => !used.has(k)).sort((a, b) => (a < first || pool[a] === 'C' ? 0 : 1) - (b < first || pool[b] === 'C' ? 0 : 1));
      if (free.length < generic) return false;
      free.slice(0, generic).forEach(k => used.add(k)); return true;
    }
    const tried = new Set();
    for (let k = 0; k < pool.length; k++) if (!used.has(k) && pips[i].includes(pool[k]) && !tried.has(pool[k])) {
      tried.add(pool[k]); used.add(k); if (go(i + 1)) return true; used.delete(k);
    }
    if (pips[i].includes('2')) { generic += 2; if (go(i + 1)) return true; generic -= 2; }
    return false;
  };
  return go(0) ? [...used] : null;
}

/**
 * sources: [{key, options: [[colours]], last}] ; `last` marks ones to keep if possible (Treasures, creatures).
 * Returns [{key, option}] to activate, or null when the cost can't be met.
 */
export function plan(pool, need, sources) {
  if (payFrom(pool, need)) return [];
  const order = [...sources].sort((a, b) => (a.last || 0) - (b.last || 0) || a.options.length - b.options.length);
  const total = pool.length + order.reduce((n, s) => n + Math.max(0, ...s.options.map(o => o.length)), 0);
  if (total < need.pips.length + need.generic) return null;
  const rare = p => order.filter(s => s.options.some(o => o.some(c => p.includes(c)))).length + pool.filter(c => p.includes(c)).length;
  const pips = [...need.pips].sort((a, b) => rare(a) - rare(b));
  let steps = 0;
  const go = (i, floating, chosen, generic) => {
    if (++steps > 20000) return null;
    if (i === pips.length) {
      let have = floating.length; const out = [...chosen], used = new Set(chosen.map(c => c.key));
      if (have >= generic) return out;
      for (const s of order) { if (used.has(s.key)) continue; let best = 0; s.options.forEach((o, k) => { if (o.length > s.options[best].length) best = k; }); if (!s.options[best]?.length) continue; out.push({ key: s.key, option: best }); have += s.options[best].length; if (have >= generic) return out; }
      return null;
    }
    const p = pips[i];
    const tried = new Set();
    for (let k = 0; k < floating.length; k++) if (p.includes(floating[k]) && !tried.has(floating[k])) { tried.add(floating[k]); const r = go(i + 1, floating.filter((_, j) => j !== k), chosen, generic); if (r) return r; }
    const used = new Set(chosen.map(c => c.key)), sameKind = new Set();
    for (const s of order) {
      if (used.has(s.key)) continue;
      const kind = JSON.stringify(s.options) + (s.last || 0); if (sameKind.has(kind)) continue; sameKind.add(kind);
      for (let k = 0; k < s.options.length; k++) {
        const o = s.options[k], j = o.findIndex(c => p.includes(c)); if (j < 0) continue;
        const r = go(i + 1, [...floating, ...o.filter((_, q) => q !== j)], [...chosen, { key: s.key, option: k }], generic); if (r) return r;
      }
    }
    if (p.includes('2')) return go(i + 1, floating, chosen, generic + 2);
    return null;
  };
  return go(0, pool, [], need.generic);
}
