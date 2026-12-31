// Thousands of random games with random real cards, watching for crashes and broken bookkeeping.
//   node tools/fuzz.mjs [games] [first seed] [--any]     --any: also use cards that need a hand
import { loadAll } from './cards.mjs';
import { makeDefs } from '../engine/oracle.js';
import { Game } from '../engine/game.js';
import { autoAnswer } from '../engine/auto.js';
const games = +process.argv[2] || 100, from = +process.argv[3] || 1, any = process.argv.includes('--any');
const pool = [...new Set(loadAll().values())].filter(c => c.cmd === 'legal' && !makeDefs(c)[0].types.includes('land') && (any || makeDefs(c).every(d => d.abilities.every(a => !a.unknown))));
const BASIC = { W: 'plains', U: 'island', B: 'swamp', R: 'mountain', G: 'forest' };
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function check(g, total) {
  const s = g.s, seen = new Set();
  for (const p of s.players) for (const z of ['library', 'hand', 'graveyard']) for (const i of p[z]) { if (seen.has(i)) throw new Error(`card ${i} is in two places`); seen.add(i); const o = s.objs[i]; if (!o || o.zone !== z || o.owner !== p.i) throw new Error(`card ${i} is lost from ${z}`); }
  for (const z of ['battlefield', 'exile', 'stack', 'command']) for (const i of s.zones[z]) { if (seen.has(i)) throw new Error(`card ${i} is in two places`); seen.add(i); if (s.objs[i]?.zone !== z) throw new Error(`object ${i} is lost from ${z}`); }
  for (const o of Object.values(s.objs)) if (!seen.has(o.id)) throw new Error(`object ${o.id} ${o.def?.name || o.name} (${o.zone}) is nowhere`);
  const cards = Object.values(s.objs).filter(o => o.kind === 'card' && !o.token && !o.isCopy && !o.emblem && !s.players[o.owner].lost).length;
  const want = s.players.filter(p => !p.lost).length * total; if (cards !== want) throw new Error(`${cards} cards instead of ${want}`);
  for (const p of s.players) if (!Number.isFinite(p.life)) throw new Error('life is ' + p.life);
  for (const c of g.field().values()) if (c.types.includes('creature') && (!Number.isFinite(c.power) || !Number.isFinite(c.toughness))) throw new Error(`${c.name} is ${c.power}/${c.toughness}`);
}
const bad = new Map(); let done = 0, answers = 0, unfinished = 0, turns = 0;
for (let seed = from; seed < from + games; seed++) {
  const r = rng(seed), n = [2, 2, 3, 4][seed % 4]; let g;
  const players = Array.from({ length: n }, (_, i) => {
    const cols = ['W', 'U', 'B', 'R', 'G'].sort(() => r() - 0.5).slice(0, 2), deck = [];
    while (deck.length < 24) { const c = pool[Math.floor(r() * pool.length)]; if ([...c.i].every(x => cols.includes(x)) && makeDefs(c)[0].cost && makeDefs(c)[0].cost.length < 19) deck.push(c); }
    for (let k = 0; k < 16; k++) deck.push(loadAll().get(BASIC[cols[k % 2]])); return { name: 'P' + i, deck };
  });
  const t0 = Date.now();
  try {
    g = new Game({ players, seed }); let k = 0;
    while (g.decision && k++ < 2500 && Date.now() - t0 < 15000) { const a = autoAnswer(g, r, seed % 3 === 0); g.answer(a); answers++; if (k % 7 === 0) check(g, 40); }
    if (g.decision) unfinished++; else done++; turns += g.s.turn;
  } catch (e) {
    const where = (e.stack.split('\n').find(l => /engine\//.test(l)) || '').trim().replace(/file:.*engine\//, ''), key = `${e.message.replace(/\d+/g, 'N').slice(0, 90)} | ${where}`;
    if (!bad.has(key)) bad.set(key, { n: 0, seed, q: g?.decision?.title, log: g?.s.log.slice(-3).map(l => l.text) }); bad.get(key).n++;
  }
}
console.log(`${games} games from seed ${from}: ${done} finished, ${unfinished} too long, ${[...bad.values()].reduce((n, b) => n + b.n, 0)} broken; ${answers} answers, ${turns} turns`);
for (const [k, b] of [...bad].sort((a, b) => b[1].n - a[1].n).slice(0, 15)) console.log(`${b.n}x ${k}\n     seed ${b.seed}; asked: ${b.q}\n     ${b.log?.join(' / ')}`);
process.exitCode = bad.size ? 1 : 0;
