// Whole games of Commander with the page's four ready decks, everybody thinking: does it end, who wins, how long does it take?
//   node tools/pod.mjs [games] [first seed] [--log]
import { Game } from '../engine/game.js';
import { autoAnswer } from '../engine/auto.js';
import { DECKS, readDeck } from '../web/decks.js';
import { card } from './cards.mjs';
import { rng } from './rng.mjs';
export const POD = Object.keys(DECKS).filter(k => DECKS[k].commander).slice(0, 4);
export function pod(seed, most = 30000) {
  const r = rng(seed * 7919), seats = POD.map((_, i) => POD[(i + seed) % 4]), g = new Game({ seed, first: seed % 4, format: 'commander', players: seats.map(k => ({ name: k.split(' ')[0], deck: readDeck(DECKS[k].list).main.map(card), commanders: [card(DECKS[k].commander)] })) });
  let n = 0; while (g.decision && n++ < most) g.answer(autoAnswer(g, r)); return { g, n };
}
if (process.argv[1]?.endsWith('pod.mjs')) {
  const nums = process.argv.filter(x => /^\d+$/.test(x)).map(Number), trouble = {}; autoAnswer.trouble = (e, g) => { const k = `${e.message.slice(0, 100)} | ${g.decision?.what || g.decision?.kind}`; trouble[k] = (trouble[k] || 0) + 1; };
  for (let s = nums[1] || 1; s < (nums[1] || 1) + (nums[0] || 4); s++) { const t = Date.now(), { g, n } = pod(s); console.log(`game ${s}: ${g.s.over ? g.s.over.text : 'not finished'}  turn ${g.s.turn}, ${n} answers, ${((Date.now() - t) / 1000).toFixed(1)} s; life ${g.s.players.map(p => `${p.name} ${p.life}${p.lost ? ' out' : ''}`).join(', ')}`); if (process.argv.includes('--log')) console.log(g.s.log.map(l => l.text).join('\n')); }
  for (const k in trouble) console.log(trouble[k] + 'x ' + k);
}
