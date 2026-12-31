// The rulebook's memory: finds cards and rules, and writes what Claude is asked.
// No page code here, so every function can be tested with plain Node.

export const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/æ/g, 'ae').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const add = (map, key, v) => { if (!key) return; const a = map.get(key); if (!a) map.set(key, [v]); else if (!a.includes(v)) a.push(v); };

// ---------- cards ----------

/** names: [[card name, shard number], ...] */
export function makeCardIndex(names) {
  const shard = new Map(names), full = new Map(), short = new Map(), keys = [];
  const whole = new Set(names.map(([n]) => norm(n))); // a card's own name beats a face with the same name
  for (const [name] of names) {
    const faces = name.split(' // ');
    for (const n of faces.length > 1 ? [name, ...faces] : [name]) {
      if (n === name || !whole.has(norm(n))) add(full, norm(n), name);
      if (n.includes(',')) add(short, norm(n.split(',')[0]), name);
      keys.push([norm(n), name]);
    }
  }
  return { shard, full, short, keys };
}

const pairs = s => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const p = s.slice(i, i + 2); m.set(p, (m.get(p) || 0) + 1); } return m; };
function alike(a, b) { // Dice similarity on letter pairs, 0 to 1
  const x = pairs(a), y = pairs(b); let same = 0;
  for (const [p, n] of x) same += Math.min(n, y.get(p) || 0);
  return 2 * same / Math.max(1, a.length + b.length - 2);
}

/** What did they mean? {name, sure} for one card, {options} when it could be several or none. */
export function findCard(ix, asked) {
  const q = norm(asked);
  if (!q) return { options: [] };
  const exact = ix.full.get(q);
  if (exact) return exact.length === 1 ? { name: exact[0], sure: true } : { options: exact };
  const short = ix.short.get(q);
  if (short) return short.length === 1 ? { name: short[0], sure: true } : { options: short.slice(0, 12) };
  const best = new Map();
  for (const [k, name] of ix.keys) {
    if (Math.abs(k.length - q.length) > 6) continue;
    const s = alike(q, k);
    if (s > 0.55 && s > (best.get(name) || 0)) best.set(name, s);
  }
  const top = [...best].sort((a, b) => b[1] - a[1]).slice(0, 5), clear = min => top.length && top[0][1] >= min && (!top[1] || top[0][1] - top[1][1] > 0.05);
  if (clear(0.9)) return { name: top[0][0], sure: false }; // one letter off
  const words = q.split(' ');
  const holds = [...new Set(ix.keys.filter(([k]) => { const w = k.split(' '); return words.every(x => w.some(y => y.startsWith(x))); }).map(k => k[1]))];
  if (holds.length === 1) return { name: holds[0], sure: false };
  if (holds.length) return { options: holds.slice(0, 12) };
  if (clear(0.75)) return { name: top[0][0], sure: false };
  return { options: top.map(t => t[0]) };
}

const BASICS = new Set(['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']);

/** Card names written out in a question, longest first at each place. One-word names need a capital letter. */
export function cardsInText(ix, text) {
  const words = [...text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu)].map(m => ({
    w: m[0], start: m.index === 0 || /[.!?\n]\s*["“(]*$/.test(text.slice(0, m.index)),
    joined: false, at: m.index, end: m.index + m[0].length,
  }));
  const found = [];
  for (let i = 0; i < words.length; i++) {
    for (let len = Math.min(9, words.length - i); len > 0; len--) {
      const raw = text.slice(words[i].at, words[i + len - 1].end);
      if (/[.!?;:\n]\s/.test(raw)) continue;
      const tries = [raw, raw.replace(/['’]s$/, ''), raw.replace(/s$/, '')];
      let hit = null;
      for (const t of tries) {
        const k = norm(t), capital = /^\p{Lu}/u.test(raw);
        if (len === 1 && (!capital || k.length < 3)) continue;
        const f = ix.full.get(k), s = ix.short.get(k);
        if (f?.length === 1 && (len > 1 || !words[i].start)) hit = f[0];
        else if (s?.length === 1 && capital) hit = s[0];
        if (hit) break;
      }
      if (hit) { if (!found.includes(hit) && !BASICS.has(hit)) found.push(hit); i += len - 1; break; }
    }
  }
  return found;
}

export function cardText(c) {
  const faces = c.f.map(f => [`${f.n}  ${f.c}`.trim(), f.t, f.x, f.p].filter(Boolean).join('\n')).join('\n--- other face or half ---\n');
  const bans = [c.ban.length && `Banned in: ${c.ban.join(', ')}`, c.res.length && `Restricted in: ${c.res.join(', ')}`].filter(Boolean).join('. ');
  const rulings = (c.r || []).map(([d, t]) => `- (${d}) ${t}`).join('\n');
  return `CARD: ${c.n}${c.f.length > 1 ? ` [layout: ${c.l}]` : ''}\n${faces}\nColour identity: ${c.i || 'colourless'}. Commander: ${c.cmd.replace('_', ' ')}. ${bans}`
    + (rulings ? `\nOfficial rulings:\n${rulings}` : '\nNo official rulings.');
}

// ---------- rules ----------

const STOP = new Set('a an and are as at be by can do does for from has have how i if in is it its my of on or so that the their them then there they this to was what when which will with would you your not'.split(' '));
const stem = w => w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s|e)$/, '') : w.replace(/s$/, '');
export const terms = s => norm(s).split(' ').filter(w => w && !STOP.has(w)).map(stem);

export function makeRuleIndex(rules, glossary) {
  const byNumber = new Map(rules.map(r => [r.n, r]));
  const docs = [];
  for (const r of rules) {
    if (!r.n.includes('.')) continue;
    const top = byNumber.get(r.n.slice(0, 3)), mid = byNumber.get(r.n.replace(/[a-z]$/, ''));
    const head = [top?.t, mid !== r && mid?.t.length < 60 ? mid.t : ''].join(' ');
    docs.push({ r, words: [...terms(head), ...terms(r.t), ...terms((r.e || []).join(' '))] });
  }
  for (const g of glossary) docs.push({ g, words: [...terms(g.g), ...terms(g.g), ...terms(g.t)] });
  const seen = new Map();
  let total = 0;
  for (const d of docs) {
    d.tf = new Map();
    for (const w of d.words) d.tf.set(w, (d.tf.get(w) || 0) + 1);
    for (const w of d.tf.keys()) seen.set(w, (seen.get(w) || 0) + 1);
    d.len = d.words.length; total += d.len; delete d.words;
  }
  return { rules, byNumber, docs, seen, avg: total / Math.max(1, docs.length) };
}

/** Best matching rules and glossary entries for some words (BM25). */
export function searchRules(ix, query, limit = 8) {
  const q = [...new Set(terms(query))];
  const scored = [];
  for (const d of ix.docs) {
    let s = 0;
    for (const w of q) {
      const tf = d.tf.get(w); if (!tf) continue;
      const n = ix.seen.get(w);
      s += Math.log(1 + (ix.docs.length - n + .5) / (n + .5)) * tf * 2.2 / (tf + 1.2 * (.4 + .6 * d.len / ix.avg));
    }
    if (s > 0) scored.push([s, d]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(x => x[1].r || x[1].g);
}

export const ruleKey = s => (String(s).toLowerCase().match(/\d{3}(?:\.\d+[a-z]?)?/) || [''])[0];

/** A rule, with its lettered parts when a whole rule is asked for. A bare section gives its headings. */
export function getRule(ix, asked) {
  const n = ruleKey(asked), own = ix.byNumber.get(n);
  if (!own) return [];
  if (/[a-z]$/.test(n)) return [own];
  const kids = n.includes('.') ? ix.rules.filter(r => r.n.startsWith(n) && /^[a-z]$/.test(r.n.slice(n.length)))
    : ix.rules.filter(r => r.n.startsWith(n + '.') && !/[a-z]$/.test(r.n)).map(r => ({ n: r.n, t: r.t.length > 160 ? r.t.slice(0, 157) + '...' : r.t }));
  return [own, ...kids];
}

export const ruleText = r => r.g ? `GLOSSARY ${r.g}: ${r.t}` : `${r.n} ${r.t}` + (r.e || []).map(e => `\n  Example: ${e}`).join('');

// ---------- the lookup Claude calls ----------

const LIMIT = 28000; // a tool answer may be 32 KB
const bytes = s => new TextEncoder().encode(s).length;

/** loadCard(name) -> list of card records. `seen` collects what was really read, for the reader to check. */
export async function lookup({ cards = [], rules = [], search = [] }, { cardIndex, ruleIndex, loadCard, seen }) {
  const list = v => (Array.isArray(v) ? v : [v]).filter(x => x !== '' && x != null).map(String);
  const out = []; let size = 0;
  const put = (t, mark) => {
    const b = bytes(t) + 2;
    if (size + b > LIMIT) { if (out.at(-1) !== CUT) out.push(CUT); return; }
    size += b; out.push(t); mark?.();
  };
  const CUT = '(There was more, but the answer was too long. Ask for less at a time.)';
  for (const asked of list(cards).slice(0, 10)) {
    const f = findCard(cardIndex, asked);
    if (!f.name) { put(f.options.length ? `"${asked}" could be: ${f.options.join('; ')}. Look one up by its full name.` : `No card is called "${asked}". Do not guess its text.`); continue; }
    for (const c of await loadCard(f.name)) put((f.sure ? '' : `(closest match to "${asked}")\n`) + cardText(c), () => seen?.cards.add(c.n));
  }
  const showRule = r => put(ruleText(r), () => r.n && seen?.rules.add(r.n));
  for (const n of list(rules).slice(0, 12)) {
    const found = getRule(ruleIndex, n);
    if (!found.length) put(`There is no rule ${n}.`);
    found.forEach(showRule);
  }
  for (const q of list(search).slice(0, 5)) {
    const hits = searchRules(ruleIndex, q);
    put(hits.length ? `Search "${q}":` : `Search "${q}": nothing found.`);
    hits.forEach(showRule);
  }
  return out.join('\n\n') || 'Nothing was asked for.';
}

export const TOOL = {
  name: 'lookup',
  description: 'Reads the official card texts (with rulings) and the Comprehensive Rules. Returns exact wording. Ask for everything you need in ONE call: card names, rule numbers (a whole rule such as 702.19 brings its lettered parts), and word searches of the rules.',
  inputSchema: {
    type: 'object',
    properties: {
      cards: { type: 'array', items: { type: 'string' }, description: 'Card names, up to 10' },
      rules: { type: 'array', items: { type: 'string' }, description: 'Rule numbers, up to 12' },
      search: { type: 'array', items: { type: 'string' }, description: 'A few key words each, up to 5 searches' },
    },
  },
};

// ---------- what Claude is asked ----------

export const MARK = '===';

export function instructions(guide, { hideSettled = false, tools = true } = {}) {
  return `You are the rulebook on hand for a group of brothers playing Magic: The Gathering. They ask at the table, often mid-game.

HOW TO WORK
- ${tools ? 'Use the lookup tool before you answer. Read the current text of every card named, and every rule you will cite, unless it is already given below. Ask for everything in one call; look again only if something is missing.' : 'You cannot look anything up. Rely on the card and rules text given below, and say so plainly if what you need is missing.'}
- Never state a card's text from memory. If a card can't be found, or a name could be several cards, ask which one.
- The guide below is a map. Where the Comprehensive Rules or a card differ from it, they win. A card beats a rule; "can't" beats "can".
- Check the hard parts before answering: whose turn and which step, what exactly triggers or is replaced, layers and timestamps, last known information, who owns and who controls, and whether more than two players changes it.
- They often play with four. Say "each opponent", "that player" or a name, never "the opponent". Say who chooses and in which turn order (101.4), who is attacked and who may block (802), and what stays or leaves when a player loses (800.4a). If the answer differs between two players and more, give both.
- If the answer depends on something they didn't say, give the answer for each case, or ask one short question.
- If you are unsure, say so. A confident wrong ruling is worse than "let me check".
- If the question isn't about Magic, say in one line that you only do Magic rules.

HOW TO ANSWER
- When you are done looking things up, write a line with only ${MARK} and then the answer. Write nothing else before that line.
- First the answer itself, in one or two bold sentences.
- Then why, as a short numbered list, with the rule number in brackets after each step, like (702.19b).
- If there is an argument to settle, quote the deciding rule word for word as a > quote, and say where the other player is half right.
- Last line: "**At the table:** " and one sentence they can say out loud.
- Plain, simple words. Short. No headings, no tables, no HTML. Reply in the language of the question.

GUIDE
${guide.main}${hideSettled ? '' : '\n\n' + guide.settled}`;
}

/** The turns for one call. history: [{q, a}] finished turns, oldest first. */
export function buildTurns(rules, history, question, found) {
  let keep = history.filter(t => t.q && t.a);
  const last = `${found ? `ALREADY LOOKED UP FOR YOU\n${found}\n\n` : ''}QUESTION\n${question}`;
  const room = 230000 - bytes(rules) - bytes(last);
  let used = 0, from = keep.length;
  while (from > 0 && (used += bytes(keep[from - 1].q) + bytes(keep[from - 1].a)) < room) from--;
  keep = keep.slice(from);
  return [{ role: 'user', content: rules }, ...keep.flatMap(t => [{ role: 'user', content: t.q }, { role: 'assistant', content: t.a }]), { role: 'user', content: last }];
}

/** Keeps only the answer: what follows the last mark. While it is still working, there is none. */
export function answerPart(text, done = false) {
  const at = [...text.matchAll(/^[ \t]*={3,}[ \t]*$/gm)].pop();
  if (at) return text.slice(at.index + at[0].length).trim();
  return done ? text.trim() : '';
}

// ---------- reading Claude's answer ----------

/** Small Markdown reader. Gives plain data, so the page never turns an answer into HTML. */
export function parseAnswer(text) {
  const blocks = [];
  for (const raw of text.split('\n')) {
    const l = raw.trim(), prev = blocks.at(-1);
    let m;
    if (!l) { blocks.push({ type: 'gap' }); continue; }
    if ((m = l.match(/^\d+[.)]\s+(.*)/))) pushItem('ol', m[1]);
    else if ((m = l.match(/^[-*•]\s+(.*)/))) pushItem(/^\s{2,}/.test(raw) && lastList()?.type === 'ol' ? 'ol-sub' : 'ul', m[1]);
    else if ((m = l.match(/^>\s?(.*)/))) prev?.type === 'quote' ? prev.text += '\n' + m[1] : blocks.push({ type: 'quote', text: m[1] });
    else if ((m = l.match(/^#+\s+(.*)/))) blocks.push({ type: 'p', text: `**${m[1].replace(/\*\*/g, '')}**` });
    else if (prev?.type === 'p') prev.text += '\n' + l;
    else if (/^\s{2,}/.test(raw) && lastList()) { const i = lastList().items; i[i.length - 1] += '\n' + l; }
    else blocks.push({ type: 'p', text: l });
  }
  function lastList() { for (let i = blocks.length - 1; i >= 0; i--) { if (blocks[i].type === 'gap') continue; return blocks[i].items ? blocks[i] : null; } return null; }
  function pushItem(type, t) {
    const l = lastList();
    if (type === 'ol-sub') { l.items[l.items.length - 1] += '\n• ' + t; return; }
    if (l?.type === type) l.items.push(t); else blocks.push({ type, items: [t] });
  }
  return blocks.filter(b => b.type !== 'gap');
}

/** Bold, italics and rule numbers inside a line. */
export function parseInline(text) {
  const out = [];
  const walk = (s, style) => {
    let last = 0;
    for (const m of s.matchAll(/\*\*([^]+?)\*\*|(?<![\w*])[*_]([^*_\n]+?)[*_](?![\w*])|(?<![\d.$])(\d{3}\.\d+[a-z]?)(?![\w])/g)) {
      if (m.index > last) out.push({ ...style, text: s.slice(last, m.index) });
      if (m[1]) walk(m[1], { ...style, bold: true });
      else if (m[2]) walk(m[2], { ...style, italic: true });
      else out.push({ ...style, text: m[3], rule: m[3] });
      last = m.index + m[0].length;
    }
    if (last < s.length) out.push({ ...style, text: s.slice(last) });
  };
  walk(text, {});
  return out;
}
