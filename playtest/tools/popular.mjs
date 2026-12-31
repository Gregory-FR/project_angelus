// The cards people really play: how many are understood, and which sentences are missing most among them.
//   node tools/popular.mjs [--n 3000] [--top 60]          coverage of the n most played Commander cards, and the missing sentences
//   node tools/popular.mjs --text "part of a sentence"    the cards with a missing ability that contains this
//   node tools/popular.mjs --read 40 [--seed 1] [--only names.txt]   prints how random understood cards are read, to compare by eye
//   node tools/popular.mjs --names > .cache/before.txt    the names of all fully understood cards (for --new .cache/before.txt)
import { existsSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { loadAll } from './cards.mjs';
import { rng } from './rng.mjs';
import { makeDefs, parseEffect } from '../engine/oracle.js';
const OUT = new URL('../.cache/', import.meta.url).pathname;
const get = url => execFileSync('curl', ['-sSf', '-H', 'User-Agent: playtest-tool/1.0', '-H', 'Accept: */*', url], { maxBuffer: 1 << 30 });
/** {card name: rank}, 1 = most played. Downloaded once from Scryfall's bulk data. */
export async function ranks() {
  if (!existsSync(OUT + 'ranks.json')) {
    mkdirSync(OUT, { recursive: true });
    const where = JSON.parse(get('https://api.scryfall.com/bulk-data/oracle-cards'));
    const file = where.jsonl_download_uri || where.download_uri; let raw = get(file);
    if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
    const text = raw.toString('utf8'), rows = text[0] === '[' ? JSON.parse(text) : text.split('\n').filter(Boolean).map(l => JSON.parse(l));
    writeFileSync(OUT + 'ranks.json', JSON.stringify(Object.fromEntries(rows.filter(c => c.edhrec_rank && c.legalities.commander === 'legal').map(c => [c.name, c.edhrec_rank]))));
  }
  return JSON.parse(readFileSync(OUT + 'ranks.json', 'utf8'));
}
export async function popular(n) { const r = await ranks(), all = [...new Set(loadAll().values())].filter(c => c.cmd === 'legal' && r[c.n]); return all.sort((a, b) => r[a.n] - r[b.n]).slice(0, n); }
export const understood = c => makeDefs(c).every(d => d.abilities.every(a => !a.unknown));
/** The sentences of an ability that aren't understood by themselves; the whole text when each one is. */
export function missingParts(a) {
  if (a.unknownTrigger) return ['TRIGGER ' + a.text.split(', ')[0]];
  if (a.kind === 'activated' && !a.cost) return ['COST ' + a.text.split(':')[0]];
  if (a.kind === 'static' || !a.effectText) return [(a.kind === 'static' ? 'STATIC ' : '') + a.text];
  const parts = a.effectText.split(/(?<=\.)\s+|\n+/).map(s => s.replace(/^• /, '')).filter(s => { try { return !parseEffect(s[0].toUpperCase() + s.slice(1)); } catch { return true; } });
  return parts.length ? parts : ['TOGETHER ' + a.effectText];
}
const shape = t => t.replace(/\{[^}]+\}/g, '{_}').replace(/\b\d+\b/g, 'N').replace(/\n/g, ' / ').slice(0, 150);
if (process.argv[1].endsWith('popular.mjs')) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; }, has = n => process.argv.includes('--' + n);
  const n = +arg('n', 3000), cards = await popular(n);
  if (has('names')) for (const c of new Set(loadAll().values())) { if (c.cmd === 'legal' && understood(c)) console.log(c.n); }
  else if (has('text')) { for (const c of cards) for (const d of makeDefs(c)) for (const a of d.abilities) if (a.unknown && a.text.toLowerCase().includes(arg('text').toLowerCase())) console.log(`${c.n}: ${a.text}`); }
  else if (has('read')) {
    const old = new Set(has('new') ? readFileSync(arg('new'), 'utf8').split('\n') : []), r = rng(+arg('seed', 1)), pool = (has('all') ? [...new Set(loadAll().values())].filter(c => c.cmd === 'legal') : cards).filter(c => understood(c) && !old.has(c.n));
    const slim = v => JSON.stringify(v, (k, x) => k === 'text' || k === 'def' && x?.abilities ? undefined : x === undefined || x === false || x === null ? undefined : x);
    for (let k = 0; k < +arg('read') && pool.length; k++) { const c = pool.splice(Math.floor(r() * pool.length), 1)[0]; for (const d of makeDefs(c)) { console.log(`\n== ${d.name} | ${d.types.join(' ')}`); for (const a of d.abilities) if (a.kind !== 'keyword') { const { text, effectText, ...rest } = a; console.log(`  "${text}"\n     ${slim(rest)}`); } } }
    console.log(`\n${pool.length} more like these`);
  } else {
    const miss = new Map(); let full = 0, ab = 0, abFull = 0, tr = 0, trFull = 0;
    for (const c of cards) {
      const bad = []; for (const d of makeDefs(c)) for (const a of d.abilities) { ab++; if (a.kind === 'triggered') { tr++; if (!a.unknown) trFull++; } if (a.unknown) bad.push(a); else abFull++; }
      if (!bad.length) { full++; continue; }
      const parts = [...new Set(bad.flatMap(missingParts).map(shape))];
      for (const p of parts) { const m = miss.get(p) || { n: 0, sole: 0, ex: c.n }; m.n++; if (parts.length === 1) m.sole++; miss.set(p, m); }
    }
    const p = (a, b) => `${a} of ${b} (${(100 * a / b).toFixed(1)}%)`;
    console.log(`The ${cards.length} most played Commander cards\ncards fully understood    ${p(full, cards.length)}\nabilities understood      ${p(abFull, ab)}\ntriggers fully automatic  ${p(trFull, tr)}\n\ncards / only thing missing / sentence (example)`);
    for (const [t, m] of [...miss].sort((a, b) => b[1].sole * 2 + b[1].n - a[1].sole * 2 - a[1].n).slice(0, +arg('top', 60))) console.log(`${String(m.n).padStart(4)} ${String(m.sole).padStart(4)}  ${t}   (${m.ex})`);
  }
}
