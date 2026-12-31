// How good is the trigger spotter? Plays random games full of triggers, photographs the table at every quiet moment,
// and lets the spotter explain each pair of pictures. The game's own log is the truth.
//   node spot/measure.mjs [games] [seed] [--camera] [--show n]    --camera: only cards, tapped or not, and life totals
import { loadAll } from '../tools/cards.mjs';
import { makeDefs } from '../engine/oracle.js';
import { Game } from '../engine/game.js';
import { autoAnswer } from '../engine/auto.js';
import { rng } from '../tools/rng.mjs';
import { Spotter, look } from './spot.js';
const arg = n => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
const games = +process.argv[2] || 20, from = +process.argv[3] || 1, camera = process.argv.includes('--camera'), show = +arg('--show') || 0;
const all = loadAll(), byName = new Map(); for (const c of all.values()) for (const n of [c.n, ...c.n.split(' // ')]) byName.set(n, c); const find = n => byName.get(n) || null;
const pool = [...new Set(all.values())].filter(c => c.cmd === 'legal' && !c.n.includes(' // ') && (d => !d.types.includes('land') && d.cost && d.cost.length < 13 && d.abilities.every(a => !a.unknown))(makeDefs(c)[0])), lively = pool.filter(c => makeDefs(c)[0].abilities.some(a => a.kind === 'triggered'));
const BASIC = { W: 'plains', U: 'island', B: 'swamp', R: 'mountain', G: 'forest' }, see = camera ? {} : undefined;
let old = { r: new Map(), s: new Map() }, late = { r: new Map(), s: new Map() }, truth = 0, found = 0, claimed = 0, right = 0, pairs = 0, quiet = 0, fake = 0, ms = 0, tries = 0; const missed = new Map(), shown = [];
const bag = l => { const m = new Map(); for (const [k, n] of l) m.set(k, (m.get(k) || 0) + n); return m; }, tick = (m, k) => m.set(k, (m.get(k) || 0) + 1);
for (let seed = from; seed < from + games; seed++) {
  const r = rng(seed), n = 2 + seed % 3, players = Array.from({ length: n }, (_, i) => { const cols = ['W', 'U', 'B', 'R', 'G'].sort(() => r() - 0.5).slice(0, 2), deck = []; while (deck.length < 24) { const l = r() < .6 ? lively : pool, c = l[Math.floor(r() * l.length)]; if ([...c.i].every(x => cols.includes(x))) deck.push(c); } for (let k = 0; k < 16; k++) deck.push(all.get(BASIC[cols[k % 2]])); return { name: 'P' + i, deck }; });
  let g; try { g = new Game({ players, seed }); const eye = new Spotter(find); let k = 0, last = null, mark = 0, words = '';
    while (g.decision && k++ < 700 && g.s.turn < 26) {
      if (g.decision.kind === 'priority' && !g.s.zones.stack.length) {
        const now = look(g, see), w = JSON.stringify(now);
        if (!last) eye.next(now);
        if (last && w !== words) {
          const real = bag(g.s.log.slice(mark).filter(l => l.trigger).map(l => [`${l.text.slice(0, l.text.indexOf(' triggers: '))}|${l.player}`, 1])), t0 = Date.now(), res = eye.next(now); ms += Date.now() - t0; tries += res.tries; pairs++;
          const said = bag(res.triggers.filter(t => !t.mana).map(t => [`${t.name}|${t.who}`, t.times])); let bad = false; if (!real.size) { quiet++; if (said.size) fake++; }
          for (const [k, n] of real) { const h = Math.min(n, said.get(k) || 0); truth += n; found += h; if (h < n) { bad = true; tick(missed, (g.s.log.slice(mark).find(l => l.trigger && l.text.startsWith(k.split('|')[0]))?.cause || '?').replace(/^[A-Z].*? (enter|die|attack|deal|is |was |leave|left|gain|draw|cast|lose|block|became|become)/, '… $1').replace(/\d+/g, 'N')); } }
          for (const [k, n] of real) late.r.set(k, n - Math.min(n, said.get(k) || 0)); // one picture too early or too late is fine
          for (const [k, n] of said) { const x = n - Math.min(n, real.get(k) || 0), y = Math.min(x, old.r.get(k) || 0); if (y) { found += y; right += y; } late.s.set(k, x - y); } for (const [k, n] of late.r) { const y = Math.min(n, old.s.get(k) || 0); if (y) { found += y; right += y; } late.r.set(k, n - y); } old = late; late = { r: new Map(), s: new Map() };
          for (const [k, n] of said) { claimed += n; right += Math.min(n, real.get(k) || 0); if (n > (real.get(k) || 0)) bad = true; }
          if (bad && shown.length < show) shown.push({ seed, turn: g.s.turn, real: [...real], said: [...said], story: JSON.stringify(res.story).slice(0, 500), left: res.left, log: g.s.log.slice(mark).map(l => l.text).slice(0, 14) });
        } else if (last) { const t = g.s.log.slice(mark).filter(l => l.trigger).length; truth += t; if (t) tick(missed, 'nothing visible changed'); }
        last = now; words = w; mark = g.s.log.length;
      }
      g.answer(autoAnswer(g, r, false));
    } } catch (e) { console.log('seed', seed, e.message, e.stack.split('\n')[1]); }
}
const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '-';
console.log(`${camera ? 'camera only' : 'everything visible'}: ${pairs} pairs of pictures, ${truth} triggers happened; found ${pc(found, truth)}; of what it says ${pc(right, claimed)} is right; ${fake} of ${quiet} quiet pairs got a false trigger; ${Math.round(ms / pairs)} ms and ${Math.round(tries / pairs)} stories a pair`);
console.log('missed most: ' + [...missed].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => `${n}x ${k}`).join('; ')); for (const s of shown) console.log(JSON.stringify(s, null, 1));
