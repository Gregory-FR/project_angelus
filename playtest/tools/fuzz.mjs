// Thousands of random games with random real cards, watching for crashes and broken bookkeeping.
//   node tools/fuzz.mjs [games] [first seed] [--any] [--smart] [--players 6]     --any: also use cards that need a hand; --smart: the thinking player plays
import { loadAll } from './cards.mjs';
import { makeDefs } from '../engine/oracle.js';
import { Game } from '../engine/game.js';
import { autoAnswer, randomAnswer } from '../engine/auto.js';
import { rng } from './rng.mjs';
const games = +process.argv[2] || 100, from = +process.argv[3] || 1, any = process.argv.includes('--any'), smart = process.argv.includes('--smart'), trouble = new Map(), many = process.argv.includes('--players') ? +process.argv[process.argv.indexOf('--players') + 1] : 0;
if (smart) autoAnswer.trouble = (e, g) => { const k = `${e.message.slice(0, 80)} | ${g.decision?.what || g.decision?.kind} | ${(e.stack.split('\n')[1] || '').replace(/.*engine\//, '')}`; trouble.set(k, (trouble.get(k) || 0) + 1); };
const pool = [...new Set(loadAll().values())].filter(c => c.cmd === 'legal' && !makeDefs(c)[0].types.includes('land') && (any || makeDefs(c).every(d => d.abilities.every(a => !a.unknown))));
// --hard: half of every deck comes from this list of names, one a line
const hardAt = process.argv.indexOf('--hard'), hard = hardAt < 0 ? [] : (await import('node:fs')).readFileSync(process.argv[hardAt + 1], 'utf8').split('\n').map(n => loadAll().get(n.trim().toLowerCase())).filter(c => c && !makeDefs(c)[0].types.includes('land'));
const BASIC = { W: 'plains', U: 'island', B: 'swamp', R: 'mountain', G: 'forest' };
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
  const r = rng(seed), n = many || [2, 2, 3, 4][seed % 4]; let g;
  const players = Array.from({ length: n }, (_, i) => {
    const cols = ['W', 'U', 'B', 'R', 'G'].sort(() => r() - 0.5).slice(0, 2), deck = [];
    while (deck.length < 24) { const from = hard.length && r() < .5 ? hard : pool, c = from[Math.floor(r() * from.length)]; if ([...c.i].every(x => cols.includes(x)) && makeDefs(c)[0].cost && makeDefs(c)[0].cost.length < 19) deck.push(c); }
    for (let k = 0; k < 16; k++) deck.push(loadAll().get(BASIC[cols[k % 2]])); return { name: 'P' + i, deck };
  });
  const t0 = Date.now();
  try {
    g = new Game({ players, seed }); let k = 0;
    while (g.decision && k++ < (n > 4 ? 9000 : 2500) && Date.now() - t0 < (n > 4 ? 60000 : 15000)) { const a = smart ? autoAnswer(g, r) : randomAnswer(g, r, seed % 3 === 0); g.answer(a); answers++; if (k % 7 === 0) check(g, 40); }
    if (g.decision) unfinished++; else done++; turns += g.s.turn;
  } catch (e) {
    const where = (e.stack.split('\n').find(l => /engine\//.test(l)) || '').trim().replace(/file:.*engine\//, ''), key = `${e.message.replace(/\d+/g, 'N').slice(0, 90)} | ${where}`;
    if (!bad.has(key)) bad.set(key, { n: 0, seed, q: g?.decision?.title, log: g?.s.log.slice(-3).map(l => l.text) }); bad.get(key).n++;
  }
}
console.log(`${games} games from seed ${from}: ${done} finished, ${unfinished} too long, ${[...bad.values()].reduce((n, b) => n + b.n, 0)} broken; ${answers} answers, ${turns} turns`);
for (const [k, b] of [...bad].sort((a, b) => b[1].n - a[1].n).slice(0, 15)) console.log(`${b.n}x ${k}\n     seed ${b.seed}; asked: ${b.q}\n     ${b.log?.join(' / ')}`);
for (const [k, n] of [...trouble].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`the player's own trouble, ${n}x: ${k}`);
process.exitCode = bad.size ? 1 : 0;
