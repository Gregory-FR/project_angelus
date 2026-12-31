// Spots the triggers in a film's list of pictures:  node spot/film.mjs film.json [--camera]
// Prints one line for each trigger: when, how often, what. With a log of what really happened in the file, it also says how well it did.
import { readFileSync } from 'node:fs';
import { card } from '../tools/cards.mjs';
import { row } from './spot.js';
const d = JSON.parse(readFileSync(process.argv[2], 'utf8')), camera = process.argv.includes('--camera'), find = n => { try { return card(n); } catch { return null; } }, row_ = [], times = [], said = new Map();
const time = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, KIND = { subtypes: n => n.replace(/ Token$/, '').split(' ') };
let last = null, piles = null; const count = l => { const m = new Map(); for (const k of l) m.set(k, (m.get(k) || 0) + 1); return m; };
for (const f of d.frames) {
  if (f.stack?.length && f !== d.frames.at(-1)) { last ??= f.t; continue; } // wait until it's quiet
  const frame = { cards: f.cards.map(c => ({ name: c.name, who: c.who, tapped: c.tapped, token: c.token, attacking: c.attacking === true ? (c.who + 1) % f.life.length : typeof c.attacking === 'string' ? +c.attacking.slice(1) : c.attacking || null, on: c.on == null ? null : typeof c.on === 'string' ? c.on : f.cards.findIndex(x => x.id === c.on), ...(c.token ? { types: [c.creature ?? !/^(Treasure|Clue|Food|Blood|Map|Gold|Powerstone|Junk|Lander|Mutagen)\b/.test(c.name) ? 'creature' : 'artifact'], subtypes: KIND.subtypes(c.name), pt: c.pt ? c.pt.split('/').map(Number) : undefined } : {}), ...(camera ? {} : { counters: c.counters }) })), life: f.life, ...(camera ? {} : { grave: f.graves.map(g => g.map(x => x.name || x)), hand: f.hands }) };
  if (camera) { const pile = count(f.graves.flatMap((g, who) => g.map(x => (x.name || x) + '|' + who))), old = piles || pile; frame.fresh = [...pile].filter(([k, n]) => n > (old.get(k) || 0)).map(([k]) => ({ name: k.split('|')[0], who: +k.split('|')[1] })); piles = pile; }
  row_.push(frame); times.push(last ?? f.t); last = null;
}
for (const r of row(row_, find)) for (const t of r.triggers) { console.log(`${time(times[r.from + 1])} | ${t.name}${t.times > 1 ? ` x${t.times}` : ''} | ${d.players[t.who]} | ${t.text}`); said.set(t.name, (said.get(t.name) || 0) + t.times); }
if (d.log) { const real = new Map(); for (const l of d.log) { const m = l.match(/^(.+?) triggers: /); if (m) real.set(m[1], (real.get(m[1]) || 0) + 1); } console.log('really: ' + [...real].map(([k, n]) => `${k} x${n}`).join(', ')); console.log('spotted: ' + [...said].map(([k, n]) => `${k} x${n}`).join(', ')); }
