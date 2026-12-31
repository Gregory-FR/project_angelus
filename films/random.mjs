// A piece of a random game as a film, to test the chain on something nobody chose: node films/random.mjs SEED out.json [moments=34]
// The computer plays for everyone. The film starts once the board has something on it. Only cards that the engine reads in full are used.
import { writeFileSync } from 'node:fs';
import { loadAll } from '../playtest/tools/cards.mjs';
import { makeDefs } from '../playtest/engine/oracle.js';
import { Game } from '../playtest/engine/game.js';
import { smartAnswer } from '../playtest/engine/smart.js';
import { rng } from '../playtest/tools/rng.mjs';
import { snap, key } from './snap.mjs';
const seed = +process.argv[2], out = process.argv[3], most = +process.argv[4] || 34, r = rng(seed), n = 2 + seed % 3, all = loadAll(), BASIC = { W: 'plains', U: 'island', B: 'swamp', R: 'mountain', G: 'forest' };
const pool = [...new Set(all.values())].filter(c => c.cmd === 'legal' && !c.n.includes(' // ') && (d => !d.types.includes('land') && d.cost && d.cost.length < 13 && d.abilities.every(a => !a.unknown))(makeDefs(c)[0])), lively = pool.filter(c => makeDefs(c)[0].abilities.some(a => a.kind === 'triggered'));
const players = ['Ana', 'Ben', 'Cal', 'Dee'].slice(0, n).map(name => { const cols = ['W', 'U', 'B', 'R', 'G'].sort(() => r() - .5).slice(0, 2), deck = []; while (deck.length < 24) { const l = r() < .6 ? lively : pool, c = l[Math.floor(r() * l.length)]; if ([...c.i].every(x => cols.includes(x))) deck.push(c); } for (let k = 0; k < 16; k++) deck.push(all.get(BASIC[cols[k % 2]])); return { name, deck }; });
const g = new Game({ players, seed }), frames = []; let on = false, last = '', mark = 0, guard = 0;
while (g.decision && !g.s.over && guard++ < 6000 && frames.length < most) {
  if (!on && g.s.turn >= 5 + n && g.decision.kind === 'priority' && !g.s.zones.stack.length) { on = true; mark = g.s.log.length; }
  if (on && ['priority', 'attack', 'block'].includes(g.decision.kind)) { const f = snap(g), k = key(f); if (k !== last) { last = k; frames.push(f); } }
  g.answer(smartAnswer(g, r));
}
let t = 0; for (const f of frames) { f.t = +t.toFixed(2); f.line = 0; t += f.stack.length ? 1.5 : 2; }
writeFileSync(out, JSON.stringify({ title: `Random game ${seed}`, players: players.map(p => p.name), lines: [], frames, log: g.s.log.slice(mark).map(l => l.text) }));
const what = {}; for (const l of g.s.log.slice(mark)) if (l.trigger) { const m = l.text.split(' triggers: ')[0]; what[m] = (what[m] || 0) + 1; }
console.log(`seed ${seed}: ${n} players, ${frames.length} moments, ${t.toFixed(0)} s, triggers`, JSON.stringify(what));
