// Spots the triggers in a film's list of pictures:  node spot/film.mjs film.json [--camera]
// Prints one line for each trigger: when, how often, what. With a log of what really happened in the file, it also says how well it did.
import { readFileSync } from 'node:fs';
import { card } from '../tools/cards.mjs';
import { Spotter } from './spot.js';
const d = JSON.parse(readFileSync(process.argv[2], 'utf8')), camera = process.argv.includes('--camera'), find = n => { try { return card(n); } catch { return null; } }, eye = new Spotter(find), said = new Map();
const time = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`, KIND = { subtypes: n => n.replace(/ Token$/, '').split(' ') };
let last = null;
for (const f of d.frames) {
  if (f.stack?.length && f !== d.frames.at(-1)) { last ??= f.t; continue; } // wait until it's quiet
  const frame = { cards: f.cards.map(c => ({ name: c.name, who: c.who, tapped: c.tapped, token: c.token, attacking: c.attacking === true ? (c.who + 1) % f.life.length : typeof c.attacking === 'string' ? +c.attacking.slice(1) : c.attacking || null, on: c.on == null ? null : typeof c.on === 'string' ? c.on : f.cards.findIndex(x => x.id === c.on), ...(c.token ? { types: [c.creature ? 'creature' : 'artifact'], subtypes: KIND.subtypes(c.name), pt: c.pt ? c.pt.split('/').map(Number) : undefined } : {}), ...(camera ? {} : { counters: c.counters }) })), life: f.life, ...(camera ? {} : { grave: f.graves.map(g => g.map(x => x.name || x)), hand: f.hands }) };
  const r = eye.next(frame); if (r) for (const t of r.triggers) { console.log(`${time(last ?? f.t)} | ${t.name}${t.times > 1 ? ` x${t.times}` : ''} | ${d.players[t.who]} | ${t.text}`); said.set(t.name, (said.get(t.name) || 0) + t.times); } last = null;
}
if (d.log) { const real = new Map(); for (const l of d.log) { const m = l.match(/^(.+?) triggers: /); if (m) real.set(m[1], (real.get(m[1]) || 0) + 1); } console.log('really: ' + [...real].map(([k, n]) => `${k} x${n}`).join(', ')); console.log('spotted: ' + [...said].map(([k, n]) => `${k} x${n}`).join(', ')); }
