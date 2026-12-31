// More of the grammar of card texts: the second half of the reader. Same rule as in oracle.js: a pattern matches a whole
// phrase, and a handler gives null when any part of it isn't understood.
import { parseFilter, toNumber, NUM, COLOR_NAMES, TYPES } from './filter.js';
import { ref, readTarget, amount, bigAmount, forEach, sentence, clause, parseCond, parseCost, readToken, grants, allKw, withYou, affected, subject, parseEffect, cap, symbols, keyword, isPlayers, ability } from './oracle.js';
const R = (re, fn) => [re, fn], W = ['W', 'U', 'B', 'R', 'G'], it = { ref: 'it' }, self = { ref: 'self' }, you = { ref: 'you' };
const STAT = { power: 'power', toughness: 'toughness', 'mana value': 'mv' };
const sp = (fn, more = {}) => [{ do: 'special', fn, ...more }];
const POOL = '((?:\\{[^}]+\\})+)';
/** "that creature's owner", "they" ... only things that are one player */
const onePlayer = (s, p) => { const r = /^(?:that player|they|the player)$/i.test(s) ? { ref: 'thatPlayer' } : ref(s, p); return r && (isPlayers(r) && !['opponents', 'players'].includes(r.ref) || r.ref === 'target' && p.targets[r.i].player && !p.targets[r.i].filter) ? r : null; };
const hasX = v => /"x":true|"xStat"|"(?:min|max)":"x"/.test(JSON.stringify(v));

// ---------- amounts ----------
export function moreAmount(s) {
  let m;
  if ((m = s.match(/^the total (power|toughness|mana value) of (.+)$/i))) { const f = parseFilter(m[2]); return f && !f.card && !f.spell ? { total: STAT[m[1].toLowerCase()], among: f } : null; }
  if ((m = s.match(/^the greatest (toughness|mana value) among (.+)$/i))) { const f = parseFilter(m[2]); return f && !f.card && !f.spell ? { greatest: STAT[m[1].toLowerCase()], among: f } : null; }
  if (/^the life lost this way$/i.test(s)) return { tally: 'lost' };
  if (/^the (?:amount of )?damage dealt this way$/i.test(s)) return { tally: 'dealt' };
  if (/^the number of cards (?:you )?discarded this way$/i.test(s)) return { tally: 'discarded' };
  if (/^the result$/i.test(s)) return { result: true };
  if (/^the number of cards you've drawn this turn$/i.test(s)) return { did: 'drew' };
  if (/^the number of spells you've cast this turn$/i.test(s)) return { did: 'cast' };
  if (/^the amount of life you gained this turn$|^the amount of life you've gained this turn$/i.test(s)) return { did: 'lifeGained' };
  if (/^the number of creatures that died this turn$/i.test(s)) return { diedThisTurn: true };
  if (/^the number of players in the game$/i.test(s)) return { alive: true };
  if ((m = s.match(/^the number of colors among (.+)$/i))) { const f = parseFilter(m[1]); return f && !f.card && !f.spell ? { colorsAmong: f } : null; }
  if (/^the number of colors in your commanders?'s? color identity$/i.test(s)) return { identity: true };
  if (/^the number of card types among cards in your graveyard$/i.test(s)) return { typesInGraves: 'you' };
  return null;
}
export function moreEach(s) {
  let m;
  if ((m = s.match(/^color among (.+)$/i))) { const f = parseFilter(m[1]); return f && !f.card && !f.spell ? { colorsAmong: f } : null; }
  if (/^spell you've cast this turn$/i.test(s)) return { did: 'cast' };
  if (/^card you've drawn this turn$/i.test(s)) return { did: 'drew' };
  if (/^card discarded this way$/i.test(s)) return { tally: 'discarded' };
  if ((m = s.match(/^(.+?) (?:destroyed|sacrificed|exiled) this way$/i))) { const f = parseFilter(m[1]); return f && !f.spell ? { tally: 'gone', filter: { ...f, card: undefined } } : null; }
  if (/^time (?:this spell|~|it) was kicked$/i.test(s)) return { kicks: true };
  if (/^card type among cards in your graveyard$/i.test(s)) return { typesInGraves: 'you' };
  return null;
}

// ---------- conditions ----------
const cmpOf = s => /more|greater/i.test(s) ? '>=' : '<=';
export const CONDS = [
  R(new RegExp(`^you have (${NUM}) or (more|fewer) opponents$`, 'i'), m => ({ c: 'num', a: { opponents: true }, op: cmpOf(m[2]), n: toNumber(m[1]) })),
  R(new RegExp(`^(?:your opponents|opponents) control (${NUM}) or (more|fewer) (.+)$`, 'i'), m => { const f = parseFilter(m[3] + ' your opponents control'); return f && { c: 'num', a: { count: f }, op: cmpOf(m[2]), n: toNumber(m[1]) }; }),
  R(/^it's your first, second, or third turn of the game$/i, () => ({ c: 'myTurns', n: 3 })),
  R(/^you(?:'ve)? gained (\d+) or more life this turn$/i, m => ({ c: 'num', a: { did: 'lifeGained' }, op: '>=', n: +m[1] })),
  R(/^an opponent lost (\d+) or more life this turn$/i, m => ({ c: 'oppDid', what: 'lifeLost', n: +m[1] })),
  R(new RegExp(`^you've (drawn|cast) (${NUM}) or more (?:cards|spells) this turn$`, 'i'), m => ({ c: 'num', a: { did: /drawn/i.test(m[1]) ? 'drew' : 'cast' }, op: '>=', n: toNumber(m[2]) })),
  R(/^you created a token this turn$/i, () => ({ c: 'num', a: { did: 'tokens' }, op: '>=', n: 1 })),
  R(new RegExp(`^you attacked with (${NUM}) or more creatures this turn$`, 'i'), m => ({ c: 'num', a: { did: 'attackers' }, op: '>=', n: toNumber(m[1]) })),
  R(/^x is (\d+) or (more|less)$/i, m => ({ c: 'num', a: { x: true }, op: cmpOf(m[2]), n: +m[1] })),
  R(/^you control (your|a) commander(?: as you cast ~)?$/i, m => ({ c: 'commander', own: /your/i.test(m[1]) })),
  R(new RegExp(`^there are (${NUM}) or more card types among cards in your graveyard$`, 'i'), m => ({ c: 'num', a: { typesInGraves: 'you' }, op: '>=', n: toNumber(m[1]) })),
  R(/^(?:it|that creature) had (no|one or more|a|)\s*counters? on it$/i, m => ({ c: /no/i.test(m[1]) && !/one/i.test(m[1]) ? 'hadNoCounter' : 'hadCounter', kind: '*' })),
  R(/^it's (?:your|a) main phase$/i, () => ({ c: 'mainPhase' })),
  R(/^you have at least (\d+) life more than your starting life total$/i, m => ({ c: 'lifeOver', n: +m[1] })),
  R(/^creatures you control have total (power|toughness) (\d+) or (greater|less)$/i, m => ({ c: 'num', a: { total: m[1].toLowerCase(), among: parseFilter('creature you control') }, op: cmpOf(m[3]), n: +m[2] })),
  R(new RegExp(`^an opponent has (${NUM}) or more poison counters$`, 'i'), m => ({ c: 'oppPoison', n: toNumber(m[1]) })),
  R(new RegExp(`^(?:there are )?(~|it) has (${NUM}) or (more|fewer) (\\S+) counters on (?:it|~)$`, 'i'), m => ({ c: 'num', a: { counters: m[4].toLowerCase(), on: m[1] === '~' ? self : { ref: 'it', orSelf: true } }, op: cmpOf(m[3]), n: toNumber(m[2]) })),
  R(new RegExp(`^there are (${NUM}) or (more|fewer) (\\S+) counters on ~$`, 'i'), m => ({ c: 'num', a: { counters: m[3].toLowerCase(), on: self }, op: cmpOf(m[2]), n: toNumber(m[1]) })),
  R(/^there are no (\S+) counters on ~$/i, m => ({ c: 'noCounter', kind: m[1].toLowerCase() })),
  R(new RegExp(`^you control (${NUM}) or more (.+?) with different names$`, 'i'), m => { const f = parseFilter(m[2]); return f && { c: 'num', a: { namesAmong: withYou(f) }, op: '>=', n: toNumber(m[1]) }; }),
  R(new RegExp(`^you control (${NUM}) or more (.+?) with the same name(?: as one another)?$`, 'i'), m => { const f = parseFilter(m[2]); return f && { c: 'num', a: { sameName: withYou(f) }, op: '>=', n: toNumber(m[1]) }; }),
  R(/^your devotion to (white|blue|black|red|green)(?: and (white|blue|black|red|green))? is less than (\w+)$/i, m => toNumber(m[3]) != null ? { c: 'num', a: { devotion: [m[1], m[2]].filter(Boolean).map(x => COLOR_NAMES[x.toLowerCase()]) }, op: '<=', n: toNumber(m[3]) - 1 } : null),
  R(/^~'s (power|toughness) is (\d+) or (greater|less)$/i, m => ({ c: 'num', a: { stat: m[1].toLowerCase(), of: self }, op: cmpOf(m[3]), n: +m[2] })),
  R(new RegExp(`^you have exactly (${NUM}) (cards in (?:your )?hand|life)$`, 'i'), m => ({ c: 'num', a: /hand/i.test(m[2]) ? { hand: 'you' } : { life: true }, op: '=', n: toNumber(m[1]) })),
  R(/^no creatures are on the battlefield$/i, () => ({ c: 'num', a: { count: parseFilter('creature') }, op: '<=', n: 0 })),
  R(new RegExp(`^there are (${NUM}) or more (.+?) on the battlefield$`, 'i'), m => { const f = parseFilter(m[2]); return f && { c: 'num', a: { count: f }, op: '>=', n: toNumber(m[1]) }; }),
  R(/^(?:equipped|enchanted) creature is legendary$/i, () => ({ c: 'attached', filter: parseFilter('legendary permanent') })),
  R(/^(?:it|~) was cast from (?:a|your) graveyard$|^you cast (?:it|~) from (?:a|your) graveyard$/i, () => ({ c: 'castFrom', zone: 'graveyard' })),
  R(/^(?:it|~) was cast from exile$/i, () => ({ c: 'castFrom', zone: 'exile' })),
  R(/^(?:it|~) was cast from your hand$/i, () => ({ c: 'castFrom', zone: 'hand' })),
  R(/^you have the city's blessing$/i, () => ({ c: 'blessed' })),
  R(/^there are (\w+) or more cards in your graveyard$/i, m => ({ c: 'grave', n: toNumber(m[1]) })),
  R(/^it's the first combat phase of the turn$/i, () => ({ c: 'num', a: { did: 'combats', of: 'all' }, op: '<=', n: 1 })),
  R(/^you control the (creature|artifact|permanent) with the greatest (power|toughness|mana value) or tied for the greatest (?:power|toughness|mana value)$/i, m => ({ c: 'greatestMine', filter: parseFilter(m[1]), stat: STAT[m[2].toLowerCase()] })),
  R(/^its (power|toughness|mana value) (?:is|was) (\d+) or (greater|less|more)$/i, m => ({ c: 'num', a: { stat: STAT[m[1].toLowerCase()], of: it }, op: cmpOf(m[3]), n: +m[2], needs: 'it' })),
  R(/^its toughness was less than 1$/i, () => ({ c: 'num', a: { stat: 'toughness', of: it }, op: '<=', n: 0, needs: 'it' })),
  R(/^(?:you|~) attacked this turn$|^~ attacked this turn$/i, m => /^you/i.test(m[0]) ? { c: 'did', what: 'attacked' } : null),
  R(/^its offspring cost was paid$/i, () => ({ c: 'kicked' })),
];

// ---------- several sentences that belong together ----------
const REST = '(?:on the bottom of your library(?: in (?:a random|any) order)?|into your graveyard|back on top(?: of your library)? in any order|on top of your library in any order)';
const restOf = s => /graveyard/i.test(s) ? 'graveyard' : /top/i.test(s) ? 'top' : /random/i.test(s) ? 'random' : 'bottom';
/** "a creature or land card", "up to two creature cards", "one of them" -> {n, min, filter} */
function pickWhich(s, may) {
  let m; s = s.trim();
  if ((m = s.match(new RegExp(`^(up to )?(${NUM}|any number) of (?:them|those cards|the revealed cards)$`, 'i')))) { const n = /any/i.test(m[2]) ? 99 : toNumber(m[2]); return { n, min: m[1] || may || n === 99 ? 0 : n }; }
  if (/^(?:it|that card)$/i.test(s)) return { n: 1, min: may ? 0 : 1 };
  if (!(m = s.match(new RegExp(`^(up to )?(${NUM}|any number of) (.+ cards?|cards?)$`, 'i')))) return null;
  const n = /any/i.test(m[2]) ? 99 : toNumber(m[2]), any = /^cards?$/i.test(m[3]), f = any ? null : parseFilter(m[3]);
  if (!any && (!f || !f.card || f.ctrl)) return null;
  return { n, min: m[1] || may || n === 99 || f ? 0 : n, filter: f || undefined };
}
function dig(head, rest1, p) {
  const h = head.match(/^(look at|reveal) the top (x|\w+)? ?cards? of your library(?:, where x is (.+))?$/i); if (!h) return null;
  let n = h[2] ? amount(h[2]) : 1; if (n == null) return null; if (h[3]) { if (!n.x) return null; n = bigAmount(h[3]); if (n == null) return null; }
  const base = { do: 'special', fn: 'dig', look: n, reveal: /reveal/i.test(h[1]) }; let m;
  // "put two of them into your hand and the rest on the bottom ..."
  if ((m = rest1.match(new RegExp(`^(you may )?put (.+?) (?:from among them )?(into your hand|onto the battlefield)( tapped)?(?:,? and (?:put )?the rest|\\. (?:then )?put (?:the rest|the other)(?: of the revealed cards)?| and the other) (${REST})$`, 'i')))) { const w = pickWhich(m[2], !!m[1]); return w && [{ ...base, ...w, to: /hand/i.test(m[3]) ? 'hand' : 'battlefield', tapped: !!m[4], rest: restOf(m[5]) }]; }
  if ((m = rest1.match(new RegExp(`^you may (?:reveal|put) (.+?)(?: from among them)? and put (?:it|them|that card|those cards) (into your hand|onto the battlefield)( tapped)?(?:,? and (?:put )?the rest|\\. (?:then )?put the rest) (${REST})$`, 'i')))) { const w = pickWhich(m[1], true); return w && [{ ...base, ...w, to: /hand/i.test(m[2]) ? 'hand' : 'battlefield', tapped: !!m[3], rest: restOf(m[4]) }]; }
  if (/^put (?:them|those cards) back in any order(?:\. you may shuffle)?$/i.test(rest1)) return [{ ...base, none: true, rest: 'top', mayShuffle: /shuffle/i.test(rest1) }];
  if ((m = rest1.match(/^if it's an? (.+? card), (?:you may )?put it (onto the battlefield)( tapped)?\. (?:otherwise, put (?:it|that card)|if you don't(?: put (?:it|the card) onto the battlefield)?, put it) into your hand$/i)) && !h[2]) { const f = parseFilter(m[1]); return f && f.card ? [{ ...base, n: 1, filter: f, min: /you may/i.test(rest1) ? 0 : 1, to: 'battlefield', tapped: !!m[3], rest: 'hand', reveal: true }] : null; }
  return null;
}
const UNTIL = '(?:this turn|until the end of your next turn|until end of turn)';
const windowOf = s => /next turn/i.test(s) ? 'next' : 'turn';
/** Each pattern covers a run of whole sentences. */
export const JOINED = [
  R(/^((?:look at|reveal) the top [^.]*?of your library(?:, where x is [^.]+?)?)(?:\. |, then |, and )([^]+?)\.?$/i, (m, p) => dig(m[1], m[2], p)),
  R(/^reveal the top card of your library and put (?:that card|it) into your hand\. you lose life equal to its mana value\.?$/i, () => [{ do: 'special', fn: 'dig', look: 1, reveal: true, n: 1, min: 1, to: 'hand', rest: 'top' }, { do: 'loseLife', who: you, amount: { stat: 'mv', of: it } }]),
  R(new RegExp(`^exile the top (?:(\\w+) )?cards? of your library\\. (${UNTIL}, )?you may (play|cast) (?:that card|those cards|it|them)( ${UNTIL})?(, and mana of any type can be spent to cast (?:them|it|that spell|those spells))?\\.?$`, 'i'), m => { const w = m[2] || m[4], n = m[1] ? amount(m[1]) : 1; return w && n != null && !(m[2] && m[4]) ? [{ do: 'exileTop', who: you, amount: n }, ...sp('mayPlay', { until: windowOf(w), cast: /cast/i.test(m[3]), any: !!m[5] })] : null; }),
  R(new RegExp(`^exile the top card of that player's library\\. until end of turn, you may (play|cast) (?:that card|it)(?:,? and you may spend mana as though it were mana of any (?:color|type) to cast (?:that spell|it))?\\.?$`, 'i'), m => [{ do: 'exileTop', who: { ref: 'thatPlayer' }, amount: 1 }, ...sp('mayPlay', { until: 'turn', cast: /cast/i.test(m[1]), any: /spend mana/i.test(m[0]) })]),
  R(/^(that player|its controller|that creature's controller|they|target opponent|an opponent) may pay ((?:\{[^}]+\})+|\d+ life)\. if (?:the player doesn't|they don't|that player doesn't), (.+?)\.?$/i, (m, p) => { const who = onePlayer(m[1], p), c = parseCost(/life/i.test(m[2]) ? 'pay ' + m[2] : m[2]); const inner = who && c && sentence(cap(m[3]), p, []); return inner && sp('theyPay', { who, cost: c, text: `Pay ${m[2]}`, no: inner }); }),
  R(/^return ~ to the battlefield under its owner's control\. it's an enchantment\.?$|^return it to the battlefield under its owner's control\. it's an enchantment\.?$/i, () => [{ do: 'putOnto', what: it, under: 'owner' }, ...sp('onlyType', { types: ['enchantment'] })]),
  R(/^choose a color\. add an amount of mana of that color equal to (your devotion to that color|.+)\.?$/i, m => { if (/^your devotion to that color$/i.test(m[1].replace(/\.$/, ''))) return [{ do: 'mana', each: '*', amount: { devotion: 'each' } }]; const n = bigAmount(m[1].replace(/\.$/, '')); return n != null ? [{ do: 'mana', each: '*', amount: n }] : null; }),
  R(/^choose a color\. add one mana of that color for each (.+?)\.?$/i, m => { const n = forEach(m[1]); return n && [{ do: 'mana', each: '*', amount: n }]; }),
  R(/^choose (two|three) target (.+? cards? in your graveyard)\. sacrifice a creature\. if you do, return the chosen cards to the battlefield tapped\.?$/i, (m, p) => { const t = readTarget(`${m[1]} target ${m[2]}`); if (!t) return null; p.targets.push(t); return [{ do: 'sacrifice', who: you, amount: 1, filter: parseFilter('creature') }, ...sp('ifDid', { steps: [{ do: 'putOnto', what: { ref: 'target', i: p.targets.length - 1 }, under: 'owner', tapped: true }] })]; }),
  R(/^sacrifice (it|~)\. when you do, ([^]+)$/i, (m, p) => { const e = parseEffect(cap(m[2])); return e ? [{ do: 'sacrificeIt', what: ref(m[1], p) }, ...sp('ifGone', { what: ref(m[1], p), effect: e, text: m[2] })] : null; }),
  R(/^destroy (all .+?)\. you gain (\d+) life for each (creature|permanent) destroyed this way\.?$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'destroy', what: r }, { do: 'gainLife', who: you, amount: { times: +m[2], of: { tally: 'gone', filter: parseFilter(m[3]) } } }]; }),
];

// ---------- clauses ----------
const SEARCH = /^(?:(you|target player|target opponent|each player|each opponent|that player|its controller|its owner|that (?:creature|permanent|land|artifact|spell|planeswalker|enchantment)'s controller|they) )?(may )?search(?:es)? (?:your|their) library for (.+)$/i;
function search(m, p) {
  const who = m[1] && !/^you$/i.test(m[1]) ? ref(m[1], p) : you; if (!who) return null; if (who.ref === 'target' && !p.targets[who.i].player) return null;
  let q, t = m[3], then = t.match(/^(.+?),? (?:then |and )shuffles?(?:,? and puts? (?:it|that card|the card) on top(?: of (?:your|their) library)?)?$/i); if (!then) return null;
  const top = /on top(?: of (?:your|their) library)?$/i.test(t); t = then[1];
  // what is looked for, up to the first instruction
  const cut = t.match(/^(.+?)(?:,? and |, )((?:reveals? |puts? ).+)$/i); let what = cut ? cut[1] : t, doing = cut ? cut[2] : ''; if (!cut && !top) return null;
  let reveal = false, to = top ? 'top' : null, tapped = false, split = false;
  if ((q = doing.match(/^reveals? (?:it|that card|them|those cards|the card)(?:(?:,? and |, )(.+))?$/i))) { reveal = true; doing = q[1] || ''; }
  if (doing) {
    if (top) return null;
    if ((q = doing.match(/^puts? (?:it|that card|them|those cards|the card) (onto the battlefield|into (?:your|their) hand|into (?:your|their) graveyard)( tapped)?( under your control)?$/i))) { if (q[3] && who !== you) return null; to = /battlefield/i.test(q[1]) ? 'battlefield' : /hand/i.test(q[1]) ? 'hand' : 'graveyard'; tapped = !!q[2]; }
    else if ((q = doing.match(/^puts? one onto the battlefield( tapped)? and the other into (?:your|their) hand$/i))) { to = 'battlefield'; tapped = !!q[1]; split = true; }
    else return null;
  }
  if (!to) return null;
  let a = 1, any = false;
  if ((q = what.match(new RegExp(`^(?:(up to )?(${NUM}|x)|(any number of)) (.+)$`, 'i')))) { a = q[3] ? 99 : amount(q[2]); what = q[4]; } else return null;
  if (/ (?:that|with|or) an? | and an? /i.test(what)) return null; // two different cards
  let f = null; if (/^cards?$/i.test(what)) any = true; else { f = parseFilter(what); if (!f || !f.card && !/Gate/.test(what) || f.ctrl) return null; }
  if (split && a !== 2) return null;
  return [{ do: 'special', fn: 'searchBy', who, may: !!m[2], search: { do: 'search', say: `for ${m[3].split(/, |,? and (?:reveal|put)/i)[0]}`, filter: f, any, amount: a, to, tapped, reveal, split } }];
}
const COPY_EXCEPT = s => { // what a copy has different (707.9)
  const e = { kw: [] }; if (!s) return e;
  for (const raw of s.split(/,? and (?!types)|, /i)) {
    const t = raw.trim(); let m; if (!t) continue;
    if (/^(?:it|the token|that token)(?:'s| is)(?: not|n't) legendary$|^(?:it|the token) isn't legendary$|^they(?:'re not| aren't) legendary$/i.test(t)) e.notLegendary = true;
    else if ((m = t.match(/^(?:it|the token|they)? ?(?:has|have|gains?) (.+)$/i)) && allKw(m[1])) e.kw.push(...allKw(m[1]));
    else if ((m = t.match(/^it's an? (\d+)\/(\d+)(?: ((?:white|blue|black|red|green)))?((?: [A-Z][a-z]+)*)( in addition to its other (?:colors and )?types)?$/))) { e.pt = [+m[1], +m[2]]; if (m[3] && /colors and/.test(m[5] || '')) (e.addColors ||= []).push(COLOR_NAMES[m[3]]); else if (m[3]) e.colors = [COLOR_NAMES[m[3]]]; const l = m[4].trim().split(' ').filter(Boolean); if (l.length) { if (m[5]) (e.addSubs ||= []).push(...l); else e.creatureSubs = l; } }
    else if ((m = t.match(/^it's an? (artifact|enchantment|creature|[A-Z][a-z]+) in addition to its other types$/i))) { TYPES.includes(m[1].toLowerCase()) ? (e.addTypes ||= []).push(m[1].toLowerCase()) : (e.addSubs ||= []).push(m[1]); }
    else return null;
  }
  return e;
};
const ONCE = new Set(['draw', 'gainLife', 'loseLife', 'mill', 'damage', 'counters', 'token', 'scry', 'surveil', 'discard']);
/** "Spend this mana only to cast creature spells or activate abilities of creatures" -> what it may pay for */
function onlyFor(s) {
  let m, un = false; if ((m = s.match(/^(.+?),? and that spell can't be countered$/i))) { un = true; s = m[1]; }
  if ((m = s.match(/^can't: cast an? (.+? spell)$/i))) { const f = parseFilter(m[1]); return f && { cant: f }; }
  m = s.match(/^(?:cast (.+? spells?|spells?))?(?:(?:^| or )activate (?:an ability|abilities)(?: of (?:an? )?(.+?)(?: sources?)?)?)?$/i); if (!m || !m[0]) return null;
  const one = t => parseFilter(t.replace(/ sources?( of the chosen type)?$/i, '$1').replace(/^(.+?) sources? (of .+)$/i, '$1 $2')), a = m[1] ? parseFilter(m[1]) : null, act = / activate |^activate /i.test(m[0]), b = m[2] ? one(m[2]) : null; if (m[1] && !a || m[2] && !b || un && !a) return null;
  return { spell: a, ability: act ? b || 'any' : null, noCounter: un };
}
export const CLAUSES2 = [
  R(/^add (.+?)\. (spend this mana only to (.+)|this mana can't be spent to (.+)|until end of turn, you don't lose this mana as steps and phases end)$/i, (m, p) => {
    const l = clause('add ' + m[1], p); if (!l || l.length !== 1 || l[0].do !== 'mana') return null; if (/^until/i.test(m[2])) return [{ ...l[0], keep: true }]; const o = onlyFor(m[3] || 'can\'t: ' + m[4]); return o && [{ ...l[0], only: o }];
  }),
  R(/^add (?:x|(two|three|four|five)) mana in any combination of (?:colors|((?:\{[WUBRG]\}(?:, |,? and\/or )?)+))(?:, where x is (.+))?$/i, m => { const n = m[1] ? toNumber(m[1]) : m[3] ? bigAmount(m[3]) : { x: true }; return n != null ? [{ do: 'mana', combo: m[2] ? symbols(m[2]) : W, amount: n }] : null; }),
  R(/^for each color among (.+?), add one mana of that color$/i, m => { const f = parseFilter(m[1]); return f && !f.card && !f.spell ? [{ do: 'mana', mana: 'eachAmong', filter: f }] : null; }),
  R(/^add \{([WUBRGC])\} or \{([WUBRGC])\} for each (.+)$/i, m => { const n = forEach(m[3]); return n && [{ do: 'mana', combo: [m[1], m[2]], amount: n }]; }),
  R(/^choose (target .+)$/i, (m, p) => { const r = ref(m[1], p); return r && r.ref === 'target' ? sp('pick', { what: r }) : null; }),
  R(/^(~|it|that token|that creature|those tokens|those creatures|they|the token) gains? ([^"]+)$/i, (m, p) => { if (/ (?:until|for as long|this turn)/i.test(m[2])) return null; const r = ref(m[1], p), k = allKw(m[2]); return r && k && !isPlayers(r) ? sp('gainAbility', { what: r, mods: k.map(x => ({ layer: 6, add: keyword(x) })) }) : null; }),
  R(/^(?:the owner of (.+?) puts it|put (.+?)) (?:on their choice of the top or bottom of (?:their|its owner's) library|on the top or bottom of (?:their|its owner's) library)$/i, (m, p) => { const r = ref(m[1] || m[2], p); return r && !isPlayers(r) ? sp('topOrBottom', { what: r }) : null; }),
  R(/^put (.+?) into its owner's library (second|third) from the top$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? sp('nthFromTop', { what: r, n: /third/i.test(m[2]) ? 3 : 2 }) : null; }),
  R(/^(?:change the target of (target .+?) with a single target|(?:you may )?choose new targets for (target .+))$/i, (m, p) => {
    const s = m[1] || m[2]; let t; if (/^target spell or ability$/i.test(s)) t = { min: 1, max: 1, ability: true, filter: parseFilter('spell'), zone: 'stack', text: s }; else if (/^target (?:activated or triggered )?ability$/i.test(s)) t = { min: 1, max: 1, ability: true, text: s }; else { t = readTarget(s); if (!t || t.zone !== 'stack') return null; }
    if (m[1]) t.single = true; p.targets.push(t); return sp('retarget', { i: p.targets.length - 1, may: !m[1] });
  }),
  R(/^you gain protection from everything until your next turn$/i, () => sp('rulesFor', { rules: [{ q: 'playerProtected', who: 'you' }], until: 'yourTurn' })),
  R(/^(creatures? .+?|each creature .+?) attacks? this turn if able$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'rule', what: r, rule: 'attacks each combat if able' }] : null; }),
  R(/^(target .+?|~|it|that creature) attacks? this turn if able$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'rule', what: r, rule: 'attacks each combat if able' }] : null; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player) )?mills? cards equal to (.+)$/i, (m, p) => { const who = ref(m[1] || 'you', p), a = bigAmount(m[2]); return who && a != null ? [{ do: 'mill', who, amount: a }] : null; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player) )?mills? half (?:your|their) library, rounded (down|up)$/i, (m, p) => { const who = ref(m[1] || 'you', p); return who && sp('millHalf', { who, up: /up/i.test(m[2]) }); }),
  R(/^(?:an|each) opponent gains control of ~$/i, m => /^each/i.test(m[0]) ? null : sp('giveAway')),
  R(/^put any number of cards from your hand on the bottom of your library, then draw that many cards( plus one)?$/i, m => sp('redraw', { plus: m[1] ? 1 : 0 })),
  R(/^for each (.+? you control), create a token that's a copy of (?:that permanent|that creature|it)$/i, m => { const f = parseFilter(m[1]); return f && !f.card && !f.spell ? sp('copyEach', { filter: f }) : null; }),
  R(/^(~) becomes a copy of (target .+?)(?:, except (?:it has this ability|(?:he|she|it) has this ability))( until end of turn)?$/i, (m, p) => { const r = ref(m[2], p); return r ? sp('becomeCopy', { of: r, eot: !!m[3], keepThis: true }) : null; }),
  R(/^put ~ from your hand onto the battlefield( tapped)?$/i, m => sp('meOnto', { tapped: !!m[1] })),
  R(SEARCH, search),
  // one amount worked out when the text first uses it, then used wherever the text says X
  R(/^(.+), where x is (.+)$/i, (m, p) => {
    const n = bigAmount(m[2]); if (n == null || JSON.stringify(n).includes('"x":true')) return null;
    const before = p.targets.length, inner = sentence(m[1], p, [{ do: 'x' }]); if (!inner || !/"x":true/.test(JSON.stringify(inner)) && !/"X"/.test(JSON.stringify(inner))) return null;
    if (p.targets.length > before && (hasX(p.targets.slice(before)) || JSON.stringify(n).includes('"ref":"it"'))) return null;
    const uses = x => /"x":true|"X"/.test(JSON.stringify(x)), at = inner.findIndex(uses); return [...inner.slice(0, at), { do: 'special', fn: 'setX', n }, ...inner.slice(at)];
  }),
  R(/^(.+?) for each (.+)$/i, (m, p) => {
    if (/\b(?:their|that player)\b/i.test(m[2])) return null;
    const n = forEach(m[2]); if (!n) return null;
    const inner = clause(m[1], p); if (!inner || inner.length !== 1 || !ONCE.has(inner[0].do) || typeof inner[0].amount !== 'number' || inner[0].also) return null;
    return [{ ...inner[0], amount: { times: inner[0].amount, of: n } }];
  }),
  R(new RegExp(`^(.+?) gains? (.+?) and gets? ([+-](?:\\d+|x)/[+-](?:\\d+|x)) until end of turn$`, 'i'), (m, p) => clause(`${m[1]} gets ${m[3]} and gains ${m[2]} until end of turn`, p)),
  R(/^(.+?) gets? ([+-]\d+)\/([+-]\d+) and gains? "(.+)" until end of turn$/i, (m, p) => { const r = ref(m[1], p), g = grants(`"${m[4].replace(/'([^']+)'(?=$|[ .])/g, '“$1”')}"`); return r && !isPlayers(r) && g ? [{ do: 'pump', what: r, p: +m[2], t: +m[3], kw: [] }, { do: 'special', fn: 'gainAbility', what: r, mods: g, eot: true }] : null; }),
  R(/^double the (power|power and toughness) of (.+?) until end of turn$|^double (.+?)'s (power|power and toughness) until end of turn$/i, (m, p) => { const r = ref(m[2] || m[3], p); return r && !isPlayers(r) ? sp('doublePT', { what: r, both: /toughness/i.test(m[1] || m[4]) }) : null; }),
  R(/^goad (.+)$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? sp('goad', { what: r }) : null; }),
  R(/^(its controller|that player|that land's controller) adds (.+)$/i, m => { const a = moreMana(m[2]) || clause('add ' + m[2], { targets: [] })?.[0]; return a && (a.mana || a.each) ? [{ ...a, do: 'mana', who: { ref: 'thatPlayer' } }] : null; }),
  R(/^populate$/i, () => sp('populate')),
  R(/^(.+?) connives?(?: (x|\d+))?$/i, (m, p) => { const r = ref(m[1], p); return r && ['self', 'it', 'target'].includes(r.ref) ? sp('connive', { what: r, n: m[2] ? amount(m[2]) : 1 }) : null; }),
  R(/^amass (?:([A-Z][a-z]+?)s? )?(x|\d+)$/i, m => sp('amass', { sub: m[1] || 'Zombie', n: amount(m[2]) })),
  R(/^discover (x|\d+)$/i, m => sp('discover', { n: amount(m[1]) })),
  R(/^adapt (\d+)$/i, m => [{ do: 'if', cond: { c: 'noCounter', kind: '+1/+1' }, steps: [{ do: 'counters', what: self, kind: '+1/+1', amount: +m[1] }] }]),
  R(/^roll a d(\d+)$/i, m => sp('roll', { sides: +m[1] })),
  R(/^(?:you )?put (?:a|an|one) (.+? card|card) from your hand onto the battlefield( tapped)?$/i, m => { const f = /^card$/i.test(m[1]) ? null : parseFilter(m[1]); return f && f.card ? sp('handOnto', { filter: f, n: 1, min: 1, tapped: !!m[2] }) : null; }),
  R(/^(?:you )?put (any number of|up to \w+) (.+? cards) from your hand onto the battlefield( tapped)?$/i, m => { const f = parseFilter(m[2]), n = /any/i.test(m[1]) ? 99 : toNumber(m[1].slice(6)); return f && f.card && n ? sp('handOnto', { filter: f, n, min: 0, tapped: !!m[3] }) : null; }),
  R(/^put (\w+) cards from your hand on (?:the )?(top|bottom) of your library(?: in any order)?$/i, m => { const n = toNumber(m[1]); return n && sp('handToLibrary', { n, where: m[2].toLowerCase() }); }),
  R(/^return (?:all|each) (.+? cards?) from (your graveyard) to (the battlefield|your hand)( tapped)?$/i, m => { const f = parseFilter(m[1]); return f && !f.ctrl ? sp('allFromGrave', { filter: f, to: /hand/i.test(m[3]) ? 'hand' : 'battlefield', tapped: !!m[4] }) : null; }),
  R(/^put (?:all|each) (.+? cards?) from all graveyards onto the battlefield under your control$/i, m => { const f = parseFilter(m[1]); return f && !f.ctrl ? sp('allFromGrave', { filter: f, all: true, to: 'battlefield' }) : null; }),
  R(/^return (.+? card) from your graveyard to (your hand|the battlefield)( tapped)?$/i, m => { const q = m[1].match(/^(?:a|an) (.+)$/i), f = q && parseFilter(q[1]); return f && !f.ctrl && !/target/i.test(m[1]) ? sp('oneFromGrave', { filter: f, to: /hand/i.test(m[2]) ? 'hand' : 'battlefield', tapped: !!m[3], say: q[1] }) : null; }),
  R(/^return (target .+? cards?(?: with .+?)?) from your graveyard to the battlefield with (?:a|an|one|two|three) (?:additional )?(\+1\/\+1|-1\/-1|[a-z]+) counters? on it$/i, (m, p) => { const n = toNumber(m[0].match(/ with (a|an|one|two|three) (?:additional )?\S+ counters? on it$/i)[1]), r = ref(`${m[1]} from your graveyard`, p); return r && [{ do: 'putOnto', what: r, under: 'you', counters: { [m[2].toLowerCase()]: n } }]; }),
  R(/^(?:(its owner|that player|target player|you) )?shuffles? (?:their|your) graveyard into (?:their|your) library$/i, (m, p) => { const who = ref(m[1] || 'you', p); return who && sp('graveToLibrary', { who }); }),
  R(/^(?:(each player|target player|you|each opponent|that player) )?discards? (?:their|your) hand, then draws? (cards equal to the greatest number of cards a player discarded this way|(\w+) cards|that many cards)$/i, (m, p) => { const who = ref(m[1] || 'you', p); if (!who) return null; const n = m[3] && !/that/i.test(m[3]) ? toNumber(m[3]) : null; if (m[3] && !/^that$/i.test(m[3]) && n == null) return null; return sp('wheel', { who, n, greatest: /greatest/i.test(m[2]) }); }),
  R(/^you and (target opponent|target player|that player|its controller) each draw (\w+) cards?$/i, (m, p) => { const who = ref(m[1], p), n = amount(m[2]); return who && n != null ? sp('bothDraw', { who, n }) : null; }),
  R(/^each opponent draws a card$/i, () => [{ do: 'draw', who: { ref: 'opponents' }, amount: 1 }]),
  R(/^copy (target (?:activated or triggered|triggered|activated) ability(?: you control)?)$/i, (m, p) => { const t = { min: 1, max: 1, ability: true, kinds: /or/i.test(m[1]) ? null : /triggered/i.test(m[1]) ? 'triggered' : 'activated', mine: /you control/i.test(m[1]), text: m[1] }; p.targets.push(t); return sp('copyAbility', { what: { ref: 'target', i: p.targets.length - 1 } }); }),
  R(/^return (target spell or .+?) to its owner's hand$/i, (m, p) => { const q = m[1].match(/^target spell or (.+)$/i), f = parseFilter(q[1]); if (!f || f.card || f.spell) return null; p.targets.push({ min: 1, max: 1, zone: 'both', filter: f, text: m[1] }); return [{ do: 'toHand', what: { ref: 'target', i: p.targets.length - 1 } }]; }),
  R(/^put your commander into your hand from the command zone$/i, () => sp('commanderToHand')),
  R(/^(your opponents|target player|target opponent|each opponent|that player) can't cast (.*?spells) this turn$/i, (m, p) => { const f = parseFilter(m[2]), who = /^target|^that/i.test(m[1]) ? ref(m[1], p) : { ref: 'opponents' }; return f && who ? sp('noCast', { who, filter: f }) : null; }),
  R(/^you may cast (.*?spells) this turn as though they had flash$/i, m => { const f = parseFilter(m[1]); return f && sp('rulesFor', { rules: [{ q: 'flash', who: 'you', filter: f }], until: 'eot' }); }),
  R(/^you have no maximum hand size for the rest of the game$/i, () => sp('rulesFor', { rules: [{ q: 'noMaxHand', who: 'you' }], until: 'game' })),
  R(/^(?:look at|reveal) (target player|target opponent|that player)'s hand$/i, (m, p) => { const who = ref(m[1], p); return who && sp('lookHand', { who }); }),
  R(/^look at the top card of (target player|your)'?s? library$/i, (m, p) => { const who = ref(/your/i.test(m[1]) ? 'you' : m[1], p); return who && sp('lookTop1', { who }); }),
  R(/^(draw|you draw) (\w+) cards? unless (that player|its controller|they) pays? (\{[^}]+\}|\{X\}, where X is (.+))$/i, (m, p) => { const who = onePlayer(m[3], p), n = toNumber(m[2]), c = parseCost(m[5] ? '{X}' : m[4]), x = m[5] ? bigAmount(m[5]) : null; return who && n && c && (!m[5] || x != null) && !(/X/.test(m[4]) && !m[5]) ? sp('theyPay', { who, cost: c, x, text: `Pay ${m[4]}`, no: [{ do: 'draw', who: you, amount: n }] }) : null; }),
  R(/^(?:you )?have (that player|target player|target opponent|each opponent|its controller|~) (lose|gain|deal|draw|discard|mill|sacrifice)(.*)$/i, (m, p) => clause(`${m[1]} ${m[2]}s${m[3]}`, p)),
  R(/^(.+?) becomes? (?:a |an )?(artifact|enchantment|creature) in addition to its other types( until end of turn)?$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'become', what: r, addTypes: [m[2].toLowerCase()], addSubs: [], eot: !!m[3] }] : null; }),
  R(/^(.+?) gains? protection from (?:the color of your choice|colorless or from the color of your choice) until end of turn$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) && !/colorless/i.test(m[0]) ? sp('protection', { what: r }) : null; }),
  R(/^(.+?) loses? (hexproof|shroud|indestructible|flying|defender|hexproof and indestructible) until end of turn$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? sp('loseKw', { what: r, kw: m[2].toLowerCase().split(' and ') }) : null; }),
  R(/^create (.+? tokens?(?: with [^"]+?)?) and (an? .+? token(?: with [^"]+)?)$/i, (m, p) => { const a = clause('create ' + m[1], p), b = a && clause('create ' + m[2], p); return b && [...a, ...b]; }),
  R(/^create a (\w+) token or a (\w+) token$/i, m => { const a = readToken(m[1] + ' token'), b = readToken(m[2] + ' token'); return a && b && sp('eitherToken', { a, b }); }),
  R(/^(?:(you|its controller|that player) )?creates? (x|\w+) (tapped )?tokens? that(?:'s| are) (?:a copy|copies) of (.+?), except (.+)$/i, (m, p) => { const e = COPY_EXCEPT(m[5]), a = amount(m[2]), who = ref(m[1] || 'you', p); if (!e || a == null || !who) return null; const r = ref(m[4], p); return r && !isPlayers(r) ? [{ do: 'tokenCopy', who, amount: a, of: r, tapped: !!m[3], kw: e.kw, except: e }] : null; }),
  R(/^(.+?) deals? damage equal to its power to (.+)$/i, (m, p) => { const src = ref(m[1], p); if (!src || isPlayers(src) || src.ref === 'each') return null; const each = m[2].match(/^each (other )?creature and each (opponent|player)$/i); let to; if (each) to = [{ ref: 'each', filter: parseFilter('creature'), ...(each[1] ? { notSource: true } : {}) }, { ref: /opp/i.test(each[2]) ? 'opponents' : 'players' }]; else { const r = ref(m[2], p); if (!r) return null; to = [r]; } return src.ref === 'self' ? null : sp('bite', { source: src, to }); }),
  R(/^(.+?) deals? (\d+|x) damage to each opponent and each (creature|creature or planeswalker) they control$/i, (m, p) => { const src = ref(m[1], p), a = amount(m[2]), f = parseFilter(m[3] + ' an opponent controls'); return src && f ? [{ do: 'damage', source: src, amount: a, to: [{ ref: 'opponents' }, { ref: 'each', filter: f }] }] : null; }),
  R(/^distribute (\w+) (\+1\/\+1|-1\/-1) counters among (one or two|one, two, or three|any number of) target (creatures(?: you control)?)$/i, (m, p) => { const n = toNumber(m[1]), f = parseFilter(m[4]); if (!n || !f) return null; p.targets.push({ min: 1, max: /three/i.test(m[3]) ? 3 : /two/i.test(m[3]) ? 2 : 99, filter: f, zone: 'battlefield', divide: n, text: `${m[3]} target ${m[4]}` }); return sp('distribute', { i: p.targets.length - 1, kind: m[2] }); }),
  R(/^put a (\+1\/\+1|[a-z]+) counter and a (\+1\/\+1|[a-z]+) counter on (.+)$/i, (m, p) => { const r = ref(m[3], p); return r && !isPlayers(r) && r.ref !== 'choose' ? [{ do: 'counters', what: r, kind: m[1].toLowerCase(), amount: 1 }, { do: 'counters', what: r, kind: m[2].toLowerCase(), amount: 1 }] : null; }),
  R(/^each opponent loses life equal to the life (?:they|that player) lost this turn$/i, () => sp('woundAgain')),
  R(/^each opponent sacrifices (?:a|an) (creature|creature or planeswalker) with the greatest (power|mana value) among (?:creatures|creatures and planeswalkers) (?:they control|that player controls)$/i, m => sp('sacGreatest', { filter: parseFilter(m[1]), stat: STAT[m[2].toLowerCase()] })),
];

// ---------- mana ----------
export function moreMana(s) {
  let m;
  if (/^one mana of any color that a land an opponent controls could produce$/i.test(s)) return { mana: 'could', whose: 'opp', colors: true };
  if (/^one mana of any (color|type) that a land you control could produce$/i.test(s)) return { mana: 'could', whose: 'you', colors: /color /i.test(s) };
  if ((m = s.match(/^((?:\{[WUBRGC]\})+)(?:,)? or one mana of the chosen color$/i))) return { mana: 'chosen', or: [symbols(m[1])] };
  if ((m = s.match(/^one mana of any color among (.+)$/i))) { const f = parseFilter(m[1]); return f && !f.card && !f.spell ? { mana: 'among', filter: f } : null; }
  if ((m = s.match(/^(two|three) mana in any combination of colors$/i))) return { mana: combos(W, toNumber(m[1])) };
  if ((m = s.match(/^(two|three|four|five) mana in any combination of ((?:\{[WUBRG]\}(?:, |,? and\/or )?)+)$/i))) return { mana: combos(symbols(m[2]), toNumber(m[1])) };
  if ((m = s.match(/^(\w+) \{([WUBRGC])\}$/i)) && toNumber(m[1]) != null) return { mana: [Array(toNumber(m[1])).fill(m[2])] };
  if ((m = s.match(/^an additional ((?:\{[WUBRGC]\})+)$/i))) return { mana: [symbols(m[1])], more: true };
  if (/^an additional one mana of any color$/i.test(s)) return { mana: W.map(c => [c]), more: true };
  if (/^an additional one mana of the chosen color$/i.test(s)) return { mana: 'chosen', more: true };
  if (/^one mana of any type that land produced$/i.test(s)) return { mana: 'produced', more: true };
  return null;
}
function combos(cs, n) { if (!n) return [[]]; return cs.flatMap((c, i) => combos(cs.slice(i), n - 1).map(r => [c, ...r])); }

// ---------- trigger conditions ----------
export const TRIGGERS2 = [
  R(/^~ enters or is put into a graveyard from the battlefield$/i, () => ({ on: ['enters', 'dies'], s: { self: true } })),
  R(/^you create or sacrifice a token$/i, () => ({ any: [{ on: ['tokenMade'], who: 'you', filter: parseFilter('token') }, { on: ['sacrifice'], who: 'you', s: { filter: parseFilter('token') } }] })),
  R(/^a source you control deals noncombat damage to (an opponent|a player)$/i, m => ({ on: ['damage'], s: { filter: { alts: [{ types: [], subs: [] }], ctrl: 'you' } }, noncombat: true, to: /opp/i.test(m[1]) ? 'opp' : 'player' })),
  R(/^~ attacks the player with the most life or tied for most life$/i, () => ({ on: ['attacks'], s: { self: true }, mostLife: true })),
  R(/^(?:~|this Class) becomes level (\d)$/i, m => ({ on: ['level'], level: +m[1] })),
  R(/^~ exploits a creature$/i, () => ({ on: ['exploits'], s: { self: true } })),
  R(/^~ attacks for the first time each turn$/i, () => ({ on: ['attacks'], s: { self: true }, firstThisTurn: true })),
  R(/^~ attacks or becomes the target of a spell$/i, () => ({ any: [{ on: ['attacks'], s: { self: true } }, { on: ['targeted'], s: { self: true }, by: 'spell' }] })),
  R(/^you tap (?:a|an) (.+?) for mana$/i, m => { const f = parseFilter(m[1]); return f && { on: ['tappedForMana'], s: { filter: f }, who: 'you', mana: true }; }),
  R(/^enchanted (?:Forest|Island|Plains|Swamp|Mountain) is tapped for mana$/i, () => ({ on: ['tappedForMana'], s: { attached: true }, who: 'any', mana: true })),
];
export function moreStep(s) {
  if (/^the beginning of each of your postcombat main phases$/i.test(s)) return { step: 'main2', whose: 'you' };
  if (/^the beginning of your end step$/i.test(s)) return { step: 'end', whose: 'you' };
  return null;
}

// ---------- static abilities ----------
export const STATICS2 = [
  R(/^(.+?) isn't a creature$/i, m => m[1] === '~' ? { affects: 'self', mods: [{ layer: 4, notCreature: true }] } : null),
  R(/^(.+?) gets? ([+-]\d+)\/([+-]\d+) and loses? (flying|defender)$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 6, lose: m[4].toLowerCase() }, { layer: '7c', p: +m[2], t: +m[3] }] }; }),
  R(/^(.+?) gets? ([+-]\d+)\/([+-]\d+) for each (.+?) and has (.+)$/i, m => { const a = affected(m[1]), n = forEach(m[4]), g = grants(m[5]); return a && n && g && { affects: a, mods: [{ layer: '7c', p: { times: +m[2], of: n }, t: { times: +m[3], of: n } }, ...g] }; }),
  R(/^(.+?) can't be blocked and has (.+)$/i, m => { const a = affected(m[1]), g = grants(m[2]); return a && g && { affects: a, mods: [{ layer: 6, rule: "can't be blocked" }, ...g] }; }),
  R(/^(.+?) can't block and can't be blocked$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 6, rule: "can't block" }, { layer: 6, rule: "can't be blocked" }] }; }),
  R(/^(.+?) can't be blocked except by three or more creatures$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 6, rule: "can't be blocked", except: 'three' }] }; }),
  R(/^(?:~ is|enchanted creature is) goaded$/i, m => /^enchanted/i.test(m[0]) ? { affects: 'attached', mods: [{ layer: 6, rule: 'goaded', by: 'controller' }] } : null),
  R(/^enchanted creature gets ([+-]\d+)\/([+-]\d+)(?: and has (.+?))? and is goaded$/i, m => { const g = m[3] ? grants(m[3]) : []; return g && { affects: 'attached', mods: [{ layer: 6, rule: 'goaded', by: 'controller' }, ...g, { layer: '7c', p: +m[1], t: +m[2] }] }; }),
  R(/^~ is the chosen type in addition to its other types$/i, () => ({ affects: 'self', mods: [{ layer: 4, addChosenSub: true }] })),
  R(/^~ has (.+?) during your turn$/i, m => { const g = grants(m[1]); return g && { affects: 'self', mods: g, cond: { c: 'yourTurn' } }; }),
  R(/^~'s toughness is equal to (.+)$/i, m => { const n = bigAmount(m[1]); return n != null && { affects: 'self', cda: true, mods: [{ layer: '7a', t: n }] }; }),
  R(/^enchanted (?:creature|permanent) loses all abilities and is an? ((?:white|blue|black|red|green| |and)*)((?:[A-Z][a-z]+ )*)creature with base power and toughness (\d+)\/(\d+)$/i, m => { const cs = [...m[1].matchAll(/white|blue|black|red|green/gi)].map(c => COLOR_NAMES[c[0].toLowerCase()]); return cs.length ? { affects: 'attached', mods: [{ layer: 4, addTypes: ['creature'], creatureSubs: m[2].trim().split(' ').filter(Boolean) }, { layer: 5, colors: cs }, { layer: 6, loseAll: true }, { layer: '7b', p: +m[3], t: +m[4] }] } : null; }),
];

// ---------- replacement effects ----------
export const REPLACEMENTS2 = [
  R(/^as ~ enters, you may reveal an? (.+? card) from your hand\. if you don't, ~ enters tapped$/i, m => { const f = parseFilter(m[1]); return f && f.card ? { r: 'enters', self: true, tapped: true, revealHand: f } : null; }),
  R(/^~ enters tapped\. as it enters, choose (a color|a creature type|an opponent)$/i, m => [{ r: 'enters', self: true, tapped: true }, { r: 'enters', self: true, choose: m[1].toLowerCase() }]),
  R(/^you may have ~ enter tapped as a copy of any (land) on the battlefield$/i, m => ({ r: 'enters', self: true, copy: parseFilter(m[1]), copyTapped: true })),
  R(/^if a creature you control would deal damage to a permanent or player, it deals double that damage instead$/i, () => ({ r: 'damage', srcFilter: parseFilter('creature'), mine: true, times: 2, plus: 0 })),
  R(/^if a (?:(white|blue|black|red|green) )?source you control would deal (noncombat )?damage to an opponent or a permanent an opponent controls, it deals (double that|that much) damage(?: plus (\d+))?(?: to that player or permanent)? instead$/i, m => ({ r: 'damage', mine: true, color: m[1] ? COLOR_NAMES[m[1].toLowerCase()] : null, noncombat: !!m[2], toOpp: true, times: /double/i.test(m[3]) ? 2 : 1, plus: +(m[4] || 0) })),
  R(/^prevent all (combat |noncombat )?damage that would be dealt to (attacking .+?|other .+?)$/i, m => { const f = parseFilter(m[2]); return f && !f.card && !f.spell ? { r: 'damage', toFilter: f, prevent: true, combat: /^combat/i.test(m[1] || ''), noncombat: /non/i.test(m[1] || '') } : null; }),
  R(/^if one or more tokens would be created, twice that many of those tokens are created instead$/i, () => ({ r: 'tokens', who: 'any', times: 2 })),
  R(/^if one or more (\S+) counters would be put on (an? .+?), that many plus one \S+ counters are put on it instead$/i, m => { const s = subject(m[2]); return s && { r: 'counters', counter: m[1].toLowerCase(), s, plus: 1, times: 1 }; }),
];

// ---------- rules for players ----------
const during = s => /during your turn/i.test(s) ? 'yours' : null;
export const RULES2 = [
  R(/^you have (hexproof|shroud)$/i, m => ({ q: /hex/i.test(m[1]) ? 'playerHexproof' : 'playerShroud', who: 'you' })),
  R(/^you and (permanents you control|creatures you control|other creatures you control|planeswalkers you control) have hexproof$/i, m => [{ q: 'playerHexproof', who: 'you' }, { static: `${cap(m[1])} have hexproof` }]),
  R(/^(?:during your turn, )?your opponents can't cast (.*?spells)( during your turn)?$/i, m => { const f = parseFilter(m[1]); return f && { q: 'noCast', who: 'opp', filter: f, during: during(m[0]) }; }),
  R(/^(?:your opponents|each opponent) can't cast spells from anywhere other than their hands?$/i, () => ({ q: 'noCast', who: 'opp', filter: parseFilter('spell'), notHand: true })),
  R(/^during your turn, your opponents can't cast spells or activate abilities of artifacts, creatures, or enchantments$/i, () => [{ q: 'noCast', who: 'opp', filter: parseFilter('spell'), during: 'yours' }, { q: 'noActivate', who: 'opp', filter: parseFilter('artifact, creature, or enchantment'), during: 'yours' }]),
  R(/^each player can't cast more than one (.+? spell) each turn$/i, m => { const f = parseFilter(m[1]); return f && { q: 'oneOf', who: 'any', filter: f }; }),
  R(/^(.*?spells) you (?:control|cast) can't be countered$/i, m => { const f = parseFilter(m[1]); return f && { q: 'noCounter', who: 'you', filter: f }; }),
  R(/^untap (all .+? you control|~) during each other player's untap step$/i, m => { if (m[1] === '~') return { q: 'untapOthers', who: 'you', self: true }; const f = parseFilter(m[1]); return f && { q: 'untapOthers', who: 'you', filter: f }; }),
  R(/^each player may play an additional land on each of their turns$/i, () => ({ q: 'extraLand', who: 'any', n: 1 })),
  R(/^you may look at the top card of your library any time$/i, () => ({ q: 'seeTop', who: 'you' })),
  R(/^you may play lands from the top of your library$/i, () => ({ q: 'fromTop', who: 'you', lands: true })),
  R(/^you may cast (.*?spells) from the top of your library$/i, m => { const f = parseFilter(m[1]); return f && { q: 'fromTop', who: 'you', filter: f }; }),
  R(/^you may play lands and cast (.*?spells) from the top of your library$/i, m => { const f = parseFilter(m[1]); return f && { q: 'fromTop', who: 'you', lands: true, filter: f }; }),
  R(/^(?:each )?(.*?spells?)( of the chosen type)?( you cast| your opponents cast)?( of the chosen type)?( with .+?)?(?: that's (white|blue|black|red|green) or (white|blue|black|red|green))? costs? \{(\d+)\} (less|more) to cast$/i, m => { const f = parseFilter(m[1].replace(/^(.*?) ?spells?$/i, '$1 spell').trim()), w = m[5] ? parseFilter('permanent' + m[5]) : {}; if (!f || !w) return null; const { alts, ...cond } = w; void alts; const g = { ...cond, ...f }; if (m[2] || m[4]) g.chosenType = true; if (m[6]) g.colors = [m[6], m[7]].map(c => COLOR_NAMES[c.toLowerCase()]); return { q: 'cost', filter: g, who: /you cast/i.test(m[3] || '') ? 'you' : /opponents/i.test(m[3] || '') ? 'opp' : 'any', n: (/less/i.test(m[9]) ? -1 : 1) * m[8] }; }),
  R(/^(white|blue|black|red|green) spells and (white|blue|black|red|green) spells you cast cost \{(\d+)\} less to cast$/i, m => ({ q: 'cost', filter: { alts: [{ types: [], subs: [] }], spell: true, colors: [m[1], m[2]].map(c => COLOR_NAMES[c.toLowerCase()]) }, who: 'you', n: -m[3] })),
  R(/^(?:activated )?abilities of (.+?) cost \{(\d+)\} less to activate(\. this effect can't reduce the mana in that cost to less than one mana)?$/i, m => { const f = parseFilter(m[1]); return f && !f.card && !f.spell ? { q: 'abilityCost', who: 'any', filter: f, n: +m[2], least: m[3] ? 1 : 0 } : null; }),
  R(/^equip abilities you activate cost \{(\d+)\} less to activate$|^equip costs you pay cost \{(\d+)\} less$/i, m => ({ q: 'abilityCost', who: 'you', equip: true, n: +(m[1] || m[2]), least: 0 })),
  R(/^you may activate abilities of creatures you control as though those creatures had haste$/i, () => ({ q: 'abilityHaste', who: 'you' })),
  R(/^creature cards you own that aren't on the battlefield have flash$/i, () => ({ q: 'flash', who: 'you', filter: parseFilter('creature') })),
  R(/^creatures can't attack you(?: or planeswalkers you control)? unless their controller pays \{X\} for each of those creatures, where X is (.+)$/i, m => { const n = bigAmount(m[1]); return n != null ? { q: 'attackTax', who: 'you', tax: n, walkers: /planeswalkers/i.test(m[0]) } : null; }),
  R(/^you may cast ~ from your graveyard as long as (.+)$/i, m => { const c = parseCond(m[1]); return c && { q: 'castFromGrave', zone: 'graveyard', cond: c }; }),
  R(/^if a triggered ability of (.+?) triggers, that ability triggers an additional time$/i, m => { const s = subject(m[1]); return s && !s.batch ? { q: 'doubleOf', who: 'you', s } : null; }),
];

// ---------- keywords with their own costs ----------
export function moreKeyword(line, def) {
  let m; const text = line; line = line.replace(/\.$/, '');
  if ((m = line.match(new RegExp(`^overload ${POOL}$`, 'i')))) return [{ kind: 'altcost', name: 'overload', label: 'overload', flag: 'overloaded', cost: { mana: m[1] }, text }];
  if ((m = line.match(new RegExp(`^offspring ${POOL}$`, 'i')))) return [{ kind: 'kicker', name: 'offspring', cost: m[1], text }, { kind: 'triggered', trig: { on: ['enters'], s: { self: true } }, cond: { c: 'kicked' }, effect: { targets: [], steps: [{ do: 'tokenCopy', who: you, amount: 1, of: self, kw: [], except: { kw: [], pt: [1, 1] } }] }, effectText: line, text }];
  if ((m = line.match(new RegExp(`^outlast ${POOL}$`, 'i')))) return [{ kind: 'activated', cost: { mana: m[1], tap: true }, sorcery: true, text, effectText: line, effect: { targets: [], steps: [{ do: 'counters', what: self, kind: '+1/+1', amount: 1 }] } }];
  if ((m = line.match(new RegExp(`^unearth ${POOL}$`, 'i')))) return [{ kind: 'activated', zone: 'graveyard', cost: { mana: m[1] }, sorcery: true, text, effectText: line, effect: { targets: [], steps: sp('unearth') } }];
  if ((m = line.match(new RegExp(`^(eternalize|embalm)(?: |—)${POOL}$`, 'i')))) return [{ kind: 'activated', zone: 'graveyard', cost: { mana: m[2], exileSelfGrave: true }, sorcery: true, text, effectText: line, effect: { targets: [], steps: sp('embalm', { big: /eternalize/i.test(m[1]) }) } }];
  if ((m = line.match(/^affinity for (.+)$/i))) { const f = parseFilter(m[1]); return f && !f.card && !f.spell ? [{ kind: 'selfCost', times: 1, amount: { count: withYou(f) }, text }] : null; }
  if (/^umbra armor$/i.test(line)) return [{ kind: 'umbra', text }];
  if (/^(convoke|improvise|delve)$/i.test(line)) return [{ ...keyword(line.toLowerCase()), helps: line.toLowerCase() }];
  if ((m = line.match(/^ward—(.+)$/i))) { const c = parseCost(cap(m[1])); return c && [{ kind: 'ward', cost: c, say: m[1], text }]; }
  if ((m = line.match(/^(?:if (.+?), )?you may (.+?) rather than pay (?:~|this spell)'s mana cost(?: if (.+))?$/i))) {
    const cs = m[1] || m[3], cond = cs ? parseCond(cs) : null; if (cs && !cond) return null; const parts = m[2].split(/ and (?=pay|exile|tap|sacrifice|discard|return)/i).map(x => cap(x.replace(/^pay (?=\{)/i, ''))), c = parseCost(parts.join(', ')); return c && [{ kind: 'altcost', name: 'instead', label: m[2], cost: c, cond, wide: true, text }];
  }
  if ((m = line.match(/^if (.+?), you may cast (?:~|this spell) without paying its mana cost$/i))) { const cond = parseCond(m[1]); return cond && [{ kind: 'altcost', name: 'instead', label: 'without paying its mana cost', cost: {}, cond, wide: true, text }]; }
  if ((m = line.match(/^as an additional cost to cast (?:~|this spell), (.+?) or (.+)$/i))) { const verb = m[1].match(/^(sacrifice|discard|pay|exile) /i), b = /^(sacrifice|discard|pay|exile) /i.test(m[2]) ? m[2] : null; if (!verb || !b) return null; const x = parseCost(cap(m[1].replace(/^pay (?=\{)/i, ''))), y = parseCost(cap(b.replace(/^pay (?=\{)/i, ''))); return x && y && [{ kind: 'addcost', any: [x, y], say: [cap(m[1]), cap(b)], text }]; }
  if ((m = line.match(/^as long as ~ is in your graveyard and (.+?), (.+)$/i))) { const c = parseCond(m[1]); if (!c) return null; const st = ability(cap(m[2]), { ...def, types: ['creature'] }, false); const l = [st].flat(); return st && l.every(a => a.kind === 'static' && !a.cond) ? l.map(a => ({ ...a, cond: c, fromGrave: true, text })) : null; }
  return null;
}
