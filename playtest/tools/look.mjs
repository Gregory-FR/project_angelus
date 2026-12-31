// The first step, always: what does the card really say today? Scryfall has the current Oracle text (with errata) and the rulings.
//   node tools/look.mjs "Blood Artist|Zulaport Cutthroat" [--rulings]
// One request for up to 75 cards, and one second between requests. It also says when our own copy is out of date.
import { execFileSync } from 'node:child_process';
import { card } from './cards.mjs';
let last = 0; const rest = () => { const w = 1100 - (Date.now() - last); if (w > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, w); last = Date.now(); };
const get = (url, body) => { rest(); const j = JSON.parse(execFileSync('curl', ['-sS', '-m', '30', '-H', 'User-Agent: playtest-tool/1.0', '-H', 'Accept: application/json', ...(body ? ['-H', 'Content-Type: application/json', '--data', JSON.stringify(body)] : []), url], { maxBuffer: 1 << 28 }).toString()); if (j.object === 'error') throw new Error('Scryfall: ' + j.details); return j; };
export const text = c => (c.card_faces?.[0].oracle_text !== undefined ? c.card_faces : [c]).map(f => `${f.name} ${f.mana_cost || ''}\n${f.type_line}${f.power != null ? ` ${f.power}/${f.toughness}` : ''}\n${f.oracle_text || ''}`).join('\n//\n');
export const same = c => { try { const o = card(c.name.split(' // ')[0]), clean = x => (x || '').replace(/\s+/g, ' ').trim(); return clean(o.f.map(f => f.x).join(' ')) === clean((c.card_faces?.[0].oracle_text !== undefined ? c.card_faces : [c]).map(f => f.oracle_text).join(' ')); } catch { return null; } };
export function look(names, rulings = false) {
  const out = []; for (let i = 0; i < names.length; i += 75) { const j = get('https://api.scryfall.com/cards/collection', { identifiers: names.slice(i, i + 75).map(n => ({ name: n.split(' // ')[0] })) }); out.push(...j.data); for (const n of j.not_found) out.push({ name: n.name, missing: true }); }
  if (rulings) for (const c of out) if (c.rulings_uri) c.rulings = get(c.rulings_uri).data.map(r => `${r.published_at}: ${r.comment}`); return out;
}
if (process.argv[1]?.endsWith('look.mjs')) for (const c of look(process.argv[2].split('|').map(s => s.trim()), process.argv.includes('--rulings'))) console.log(c.missing ? `NOT FOUND: ${c.name}\n` : `${text(c)}\n${(c.rulings || []).map(r => '  - ' + r).join('\n')}${same(c) === false ? '\n  !! our own copy says something else: refresh .cache/cards.json.gz' : ''}\n`);
