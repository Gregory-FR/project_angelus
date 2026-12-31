// The thinking player against the old careless one, in many games with the same decks and seeds, seats swapped.
//   node tools/arena.mjs [games] [first seed] [--four] [--decks] [--show]     --four: 4 players, one of them thinks; --decks: also the page's own decks; --show: every lost game
import { Game } from '../engine/game.js';
import { autoAnswer, randomAnswer } from '../engine/auto.js';
import { DECKS, readDeck } from '../web/decks.js';
import { card } from './cards.mjs';
import { rng } from './rng.mjs';
export const LISTS = {
  'White weenies': '4 Savannah Lions\n4 Elite Vanguard\n4 White Knight\n4 Attended Knight\n4 Leonin Skyhunter\n3 Glorious Anthem\n3 Serra Angel\n4 Swords to Plowshares\n3 Pacifism\n4 Veteran Armorer\n23 Plains',
  'Red burn': '4 Goblin Guide\n4 Raging Goblin\n4 Goblin Piker\n4 Hill Giant\n4 Flametongue Kavu\n2 Shivan Dragon\n4 Lightning Bolt\n4 Shock\n3 Lightning Strike\n4 Prodigal Pyromancer\n23 Mountain',
  'Green stompy': '4 Llanowar Elves\n4 Grizzly Bears\n4 Centaur Courser\n4 Giant Spider\n4 Garruk\'s Companion\n3 Colossal Dreadmaw\n4 Giant Growth\n3 Prey Upon\n3 Rancor\n3 Rampant Growth\n24 Forest',
  'Blue skies': '4 Wind Drake\n4 Cloudkin Seer\n4 Air Elemental\n4 Man-o\'-War\n3 Mulldrifter\n4 Counterspell\n3 Cancel\n4 Unsummon\n3 Divination\n3 Opt\n24 Island',
  'Black removal': '4 Typhoid Rats\n4 Vampire Nighthawk\n4 Walking Corpse\n4 Gravedigger\n3 Sengir Vampire\n4 Doom Blade\n4 Murder\n3 Mind Rot\n3 Sign in Blood\n3 Child of Night\n24 Swamp',
  'Red and white': '4 Savannah Lions\n4 Goblin Piker\n4 Attended Knight\n3 Serra Angel\n4 Lightning Helix\n4 Lightning Bolt\n3 Pacifism\n3 Bonesplitter\n4 Boggart Brute\n3 Hill Giant\n4 Evolving Wilds\n10 Plains\n10 Mountain',
  'Blue and black': '4 Typhoid Rats\n4 Wind Drake\n4 Vampire Nighthawk\n4 Man-o\'-War\n3 Air Elemental\n4 Counterspell\n4 Doom Blade\n3 Murder\n3 Divination\n3 Gravedigger\n4 Evolving Wilds\n10 Island\n10 Swamp',
};
const argv = process.argv.slice(2), nums = argv.filter(x => /^\d+$/.test(x)).map(Number), games = nums[0] || 100, from = nums[1] || 1, four = argv.includes('--four'), show = argv.includes('--show');
const decks = { ...LISTS }; if (argv.includes('--decks')) for (const [k, d] of Object.entries(DECKS)) if (!d.commander) decks[k] = d.list;
const names = Object.keys(decks), built = {}; for (const k of names) { const d = readDeck(decks[k]); if (d.bad.length) throw new Error(`${k}: ${d.bad}`); built[k] = d.main.map(card); }
const n = four ? 4 : 2, times = [], byDeck = {}, trouble = new Map(); let won = 0, drawn = 0, long = 0, broken = 0, turns = 0;
autoAnswer.trouble = (e, g) => { const k = `${e.message.slice(0, 90)} | ${g.decision?.what || g.decision?.kind} | ${(e.stack.split('\n')[1] || '').replace(/.*engine\//, '')}`; trouble.set(k, (trouble.get(k) || 0) + 1); };
let slow = { ms: 0 };
for (let i = 0; i < games; i++) {
  const seed = from + (four ? i : i >> 1), r = rng(seed * 7919), smart = four ? i % 4 : i % 2, pick = Array.from({ length: n }, () => names[Math.floor(r() * names.length)]), players = pick.map((d, k) => ({ name: (k === smart ? 'Smart ' : 'Old ') + k, deck: built[d] }));
  const mine = byDeck[pick[smart]] ||= [0, 0]; mine[1]++;
  try {
    const g = new Game({ players, seed, first: seed % n }); let k = 0;
    while (g.decision && k++ < 12000) { if (g.decision.player === smart) { const kind = g.decision.what || g.decision.kind, t = performance.now(), a = autoAnswer(g, r); const ms = performance.now() - t; times.push(ms); if (ms > slow.ms) slow = { ms, seed, i, kind, turn: g.s.turn }; g.answer(a); } else g.answer(randomAnswer(g, r)); }
    turns += g.s.turn; if (g.decision) long++; else if (g.s.over?.winner === smart) { won++; mine[0]++; } else { if (g.s.over?.winner === undefined) drawn++; if (show) console.log(`lost: game ${i}, seed ${seed}, seat ${smart}, ${pick.join(' - ')}, turn ${g.s.turn}`); }
  } catch (e) { broken++; console.log(`seed ${seed} broke: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
}
times.sort((a, b) => a - b); const at = f => times[Math.min(times.length - 1, Math.floor(times.length * f))].toFixed(1);
console.log(`${games} games, ${n} players${four ? ', one of them thinks' : ''}: the thinking player won ${won} (${(100 * won / games).toFixed(1)}%), ${drawn} drawn, ${long} too long, ${broken} broken; ${(turns / games).toFixed(1)} turns a game`);
console.log(`time per decision: ${(times.reduce((a, b) => a + b, 0) / times.length).toFixed(2)} ms on average, half under ${at(.5)}, 99% under ${at(.99)}, slowest ${at(1)} (${slow.kind}, turn ${slow.turn}, seed ${slow.seed}); ${times.length} decisions`);
console.log(Object.entries(byDeck).map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', '));
for (const [k, c] of [...trouble].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`its own trouble, ${c}x: ${k}`);
