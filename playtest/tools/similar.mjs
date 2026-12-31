// Cards with the same result, whatever the words. "A Blood Artist effect" is: something dies -> they lose a little.
//   node tools/similar.mjs "Blood Artist"
// The texts come from Scryfall's own full data file (.cache/cards.json.gz), so nobody's server is asked for every step. tools/look.mjs asks for today's text and the rulings.
import { card } from './cards.mjs';
import { popular } from './popular.mjs';
import { makeDefs } from '../engine/oracle.js';
const them = w => w && ['opponents', 'players', 'target', 'thatPlayer', 'each'].includes(w.ref), WHEN = { dies: 'dies', leaves: 'dies', enters: 'enters', tokenMade: 'enters', gainLife: 'life', loseLife: 'loss', draw: 'draw', discard: 'discard', cast: 'cast', attacks: 'attack', damage: 'hits', tapped: 'tap', countersPut: 'counter', sacrifice: 'dies' };
/** The result of a step, in one word. */
function result(s) {
  const f = s.do === 'special' ? s.fn : s.do; switch (f) {
    case 'may': case 'mayPay': case 'if': return [...(s.steps || []), ...(s.then || [])].flatMap(x => result(x)); case 'loseLife': return them(s.who) ? ['hurts'] : []; case 'damage': return ['hurts']; case 'gainLife': return ['life']; case 'draw': return ['cards']; case 'token': return s.token?.def?.types.includes('creature') ? ['bodies'] : ['treasure']; case 'tokenCopy': return ['copies'];
    case 'mana': return ['mana']; case 'untap': return ['untaps']; case 'putOnto': return ['returns']; case 'toHand': return ['to hand']; case 'counters': return ['counters']; case 'sacrifice': return ['sacrifices']; case 'extraCombat': return ['combat']; case 'copySpell': return ['copies spells']; case 'exile': return []; default: return [f]; } }
/** What a card is for: {"dies>hurts", "sac>mana", ...}. */
export function jobs(c) {
  const out = new Set(), add = (w, e) => { const l = (e?.steps || []).flatMap(s => [s, ...(s.steps || []), ...(s.then || [])]).map(s => s.do); if (l.includes('exile') && l.includes('putOnto')) { out.add(w + '>blinks'); return; } for (const s of e?.steps || []) for (const r of result(s)) out.add(w + '>' + r); };
  const read = a => { if (a.unknown) return; if (a.kind === 'triggered') for (const on of a.trig?.on || []) add((a.trig.s?.self && on === 'enters' ? 'arrives' : WHEN[on] || on), a.effect); if (a.kind === 'activated') { const k = a.cost || {}; const w = k.sac ? 'sac' : k.sacSelf ? 'sac itself' : k.tap ? 'tap' : k.removeCounters ? 'counter off' : k.discard ? 'discarding' : k.untap ? 'untap' : 'pay'; add(w, a.effect); if (k.untap) out.add('pay>untaps'); if (k.sac && !k.mana && !k.tap) out.add('free sacrifice'); } if (a.kind === 'spell') add('spell', a.effect); if (a.kind === 'keyword' && ['undying', 'persist'].includes(a.k)) out.add('comes back'); if (a.kind === 'playerRule' && a.q === 'castFromGrave') out.add('comes back'); if (a.kind === 'replacement') out.add('instead: ' + a.r + (a.counter || '')); if (a.kind === 'static') for (const m of a.mods || []) if (m.add) { read(m.add); } };
  for (const d of makeDefs(c)) for (const a of d.abilities) read(a); return out;
}
let all; /** Up to n cards that share the most telling job with this one, most played first. */
export async function similar(name, n = 25) {
  all ||= (await popular(6000)).map(c => ({ n: c.f[0].n, j: jobs(c) })); const count = {}; for (const c of all) for (const j of c.j) count[j] = (count[j] || 0) + 1;
  const mine = [...jobs(card(name))].sort((a, b) => (count[a] || 0) - (count[b] || 0)), out = []; for (const j of mine.slice(0, 3)) out.push(...all.filter(c => c.n !== name && c.j.has(j)).slice(0, n).map(c => c.n)); return [...new Set(out)];
}
if (process.argv[1]?.endsWith('similar.mjs')) { const n = process.argv[2]; console.log([...jobs(card(n))].join(' | '), '\n->', (await similar(n)).join('; ')); }
