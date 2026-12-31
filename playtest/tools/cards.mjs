// Loads real cards for tests and for playing from the command line, from the rulebook's card data.
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const here = new URL('.', import.meta.url).pathname, OUT = here + '../.cache/';
let byName = null;
export function loadAll() {
  if (byName) return byName;
  if (!existsSync(OUT + 'cards.json.gz')) throw new Error('No card data yet. Run: python3 playtest/tools/build.py');
  byName = new Map();
  for (const c of JSON.parse(gunzipSync(readFileSync(OUT + 'cards.json.gz')))) { byName.set(c.n.toLowerCase(), c); for (const f of c.f) if (!byName.has(f.n.toLowerCase())) byName.set(f.n.toLowerCase(), c); }
  return byName;
}
export function card(name) { const c = loadAll().get(name.toLowerCase()); if (!c) throw new Error('No card called ' + name); return c; }
