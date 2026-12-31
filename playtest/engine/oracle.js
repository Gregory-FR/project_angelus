// Turns a card's printed text into abilities the engine can use.
// Whatever isn't fully understood is kept as text and marked, so the table can say "do this by hand".
import { SPECIALS } from './special.js';
import { moreAmount, moreEach, CONDS, JOINED, CLAUSES2, moreMana, TRIGGERS2, moreStep, STATICS2, REPLACEMENTS2, RULES2, moreKeyword } from './more.js';
import { WHOLE, forOpponents, manyEach, manyCond, manyClauses, manyJoined, manyRules, manyKeyword } from './many.js';
import { deepKeyword, readStation, readSpree, deepConds, deepTriggers, deepClauses, deepJoined, deepRules, deepReplacements, deepStatics } from './deep.js';
import { parseFilter, toNumber, NUM, KW_LIST, KEYWORDS, COLOR_NAMES, TYPES, singular } from './filter.js';

const SUPERS = ['Basic', 'Legendary', 'Snow', 'World', 'Ongoing', 'Token', 'Elite', 'Host'];
const BASIC_MANA = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
export const cap = s => s.slice(0, 1).toUpperCase() + s.slice(1);

export function parseTypeLine(line = '') {
  const [left, right = ''] = line.split(/\s+—\s+/);
  const words = left.split(' ').filter(Boolean);
  return { supertypes: words.filter(w => SUPERS.includes(w)), types: words.filter(w => !SUPERS.includes(w)).map(w => w.toLowerCase()).map(w => w === 'tribal' ? 'kindred' : w), subtypes: right.replace("Time Lord", 'Time-Lord').split(' ').filter(Boolean).map(s => s.replace('Time-Lord', 'Time Lord')) };
}

/** "{2}{G}{X}" -> ['2','G','X'] */
export const symbols = s => [...(s || '').matchAll(/\{([^}]+)\}/g)].map(m => m[1]);
export const manaValue = cost => symbols(cost).reduce((n, s) => n + (/^\d+$/.test(s) ? +s : /^[XYZ]$/.test(s) ? 0 : /^2\//.test(s) ? 2 : 1), 0);
export const costColors = cost => ['W', 'U', 'B', 'R', 'G'].filter(c => symbols(cost).some(s => s.split('/').includes(c)));

// ---------- keywords that are really longer text ----------

const N = n => ({ 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' })[n] || String(n);
const EXPAND = [
  [/^prowess$/i, () => 'Whenever you cast a noncreature spell, ~ gets +1/+1 until end of turn.'],
  [/^exalted$/i, () => 'Whenever a creature you control attacks alone, that creature gets +1/+1 until end of turn.'],
  [/^annihilator (\d+)$/i, m => `Whenever ~ attacks, defending player sacrifices ${N(m[1])} permanent${m[1] > 1 ? 's' : ''} of their choice.`],
  [/^afterlife (\d+)$/i, m => `When ~ dies, create ${m[1] > 1 ? N(m[1]) : 'a'} 1/1 white and black Spirit creature token${m[1] > 1 ? 's' : ''} with flying.`],
  [/^persist$/i, () => 'When ~ dies, if it had no -1/-1 counters on it, return it to the battlefield under its owner\'s control with a -1/-1 counter on it.'],
  [/^undying$/i, () => 'When ~ dies, if it had no +1/+1 counters on it, return it to the battlefield under its owner\'s control with a +1/+1 counter on it.'],
  [/^battle cry$/i, () => 'Whenever ~ attacks, each other attacking creature gets +1/+0 until end of turn.'],
  [/^mentor$/i, () => 'Whenever ~ attacks, put a +1/+1 counter on target attacking creature with power less than ~\'s power.'],
  [/^bushido (\d+)$/i, m => `Whenever ~ blocks or becomes blocked, it gets +${m[1]}/+${m[1]} until end of turn.`],
  [/^flanking$/i, () => 'Whenever a creature without flanking blocks ~, that creature gets -1/-1 until end of turn.'],
  [/^renown (\d+)$/i, m => `When ~ deals combat damage to a player, if it isn't renowned, put ${N(m[1])} +1/+1 counters on it and it becomes renowned.`],
  [/^evolve$/i, () => 'Whenever a creature you control enters, if that creature has greater power or toughness than ~, put a +1/+1 counter on ~.'],
  [/^training$/i, () => 'Whenever ~ and at least one other creature with greater power attack, put a +1/+1 counter on ~.'],
  [/^extort$/i, () => 'Whenever you cast a spell, you may pay {W/B}. If you do, each opponent loses 1 life and you gain that much life.'],
  [/^ingest$/i, () => 'Whenever ~ deals combat damage to a player, that player exiles the top card of their library.'],
  [/^fading (\d+)$/i, m => `~ enters with ${N(m[1])} fade counter${m[1] > 1 ? 's' : ''} on it.\nAt the beginning of your upkeep, do the fading procedure.`],
  [/^cumulative upkeep ((?:\{[^}]+\})+)$/i, m => `At the beginning of your upkeep, do the cumulative upkeep procedure for ${m[1]}.`],
  [/^cumulative upkeep—pay (\d+) life$/i, m => `At the beginning of your upkeep, do the cumulative upkeep procedure for ${m[1]} life.`],
  [/^exploit$/i, () => 'When ~ enters, you may sacrifice a creature.'],
  [/^myriad$/i, () => 'Whenever ~ attacks, do the myriad procedure.'],
  [/^modular (\d+)$/i, m => `~ enters with ${N(m[1])} +1/+1 counter${m[1] > 1 ? 's' : ''} on it.\nWhen ~ dies, you may put its +1/+1 counters on target artifact creature.`],
  [/^cycling ((?:\{[^}]+\})+)$/i, m => `${m[1]}, Discard this card: Draw a card.`],
  [/^storm$/i, () => 'When you cast this spell, copy it for each spell cast before it this turn. You may choose new targets for the copies.'],
  [/^cascade$/i, () => 'When you cast this spell, do the cascade procedure.'],
  [/^living weapon$/i, () => 'When ~ enters, create a 0/0 black Phyrexian Germ creature token, then attach ~ to it.'],
  [/^job select$/i, () => 'When ~ enters, create a 1/1 colorless Hero creature token, then attach ~ to it.'],
  [/^for mirrodin!$/i, () => 'When ~ enters, create a 2/2 red Rebel creature token, then attach ~ to it.'],
  [/^soulshift (\d+)$/i, m => `When ~ dies, you may return target Spirit card with mana value ${m[1]} or less from your graveyard to your hand.`],
  [/^fabricate (\d+)$/i, m => `When ~ enters, choose one —\n• Put ${N(m[1])} +1/+1 counter${m[1] > 1 ? 's' : ''} on ~.\n• Create ${m[1] > 1 ? N(m[1]) : 'a'} 1/1 colorless Servo artifact creature token${m[1] > 1 ? 's' : ''}.`],
  [/^rampage (\d+)$/i, m => `Whenever ~ becomes blocked, it gets +${m[1]}/+${m[1]} until end of turn for each creature blocking it beyond the first.`],
  [/^vanishing (\d+)$/i, m => `~ enters with ${N(m[1])} time counter${m[1] > 1 ? 's' : ''} on it.\nAt the beginning of your upkeep, do the vanishing procedure.`],
  [/^dethrone$/i, () => 'Whenever ~ attacks the player with the most life or tied for most life, put a +1/+1 counter on ~.'],
  [/^melee$/i, () => 'Whenever ~ attacks, it gets +1/+1 until end of turn for each opponent you attacked this combat.'],
];

// ---------- amounts ----------

export function amount(s) {
  const t = s.trim();
  if (/^x$/i.test(t)) return { x: true };
  const n = toNumber(t); if (n != null) return n;
  if (/^that (?:much|many)$/i.test(t)) return { event: true };
  return null;
}
/** "the number of creatures you control", "~'s power" ... */
export function bigAmount(s) {
  s = s.trim().replace(/\.$/, '');
  let m; const more = moreAmount(s); if (more) return more;
  if ((m = s.match(/^(?:that (?:permanent|spell|artifact|enchantment|planeswalker|land)|the (?:creature|permanent|spell))'s (power|toughness|mana value)$/i))) return { stat: /mana/i.test(m[1]) ? 'mv' : m[1].toLowerCase(), of: { ref: 'it' } };
  if ((m = s.match(/^(?:twice )(.*)$/i))) { const a = bigAmount(m[1]); return a && { times: 2, of: a }; }
  if ((m = s.match(/^(.*?) plus (one|\d+)$/i))) { const a = bigAmount(m[1]); return a && { plus: toNumber(m[2]), of: a }; }
  if (/^(?:your|you have) life total$|^your life total$/i.test(s)) return { life: true };
  if (/^the number of card types among cards in all graveyards$/i.test(s)) return { typesInGraves: true };
  if ((m = s.match(/^the number of (\S+) counters? on (~|it)$/i))) return { counters: m[1].toLowerCase(), on: m[2] === '~' ? { ref: 'self' } : { ref: 'it' } };
  if ((m = s.match(/^the number of cards in (your|their|that player's) hand$/i))) return { hand: m[1].toLowerCase() === 'your' ? 'you' : 'that' };
  if ((m = s.match(/^the number of (.+?) in (your graveyard|all graveyards)$/i))) { const f = parseFilter(m[1]); return f && { countGrave: f, whose: /your/i.test(m[2]) ? 'you' : 'all' }; }
  if ((m = s.match(/^(?:the number of )?opponents you have$/i))) return { opponents: true };
  if ((m = s.match(/^the number of (.+)$/i))) { const f = parseFilter(m[1]); return f && !f.spell && !f.card ? { count: f } : null; }
  if ((m = s.match(/^(~|it|that creature|this creature|the sacrificed creature|that card|the exiled card)(?:'s|s) (power|toughness|mana value)$/i))) return { stat: m[2].toLowerCase() === 'mana value' ? 'mv' : m[2].toLowerCase(), of: m[1] === '~' ? { ref: 'self' } : /sacrificed/i.test(m[1]) ? { ref: 'sacrificed' } : { ref: 'it', that: /^that/i.test(m[1]) } };
  if (/^its (power|toughness|mana value)$/i.test(s)) return { stat: /mana/i.test(s) ? 'mv' : s.slice(4).toLowerCase(), of: { ref: 'it' } };
  if (/^the (?:amount of )?damage (?:dealt|it dealt)(?: to (?:it|that player))?$|^that damage$|^the life (?:you )?(?:gained|lost)$/i.test(s)) return { event: true };
  if ((m = s.match(/^the greatest power among (.+)$/i))) { const f = parseFilter(m[1]); return f && { greatest: 'power', among: f }; }
  if (/^your devotion to (white|blue|black|red|green)$/i.test(s)) return { devotion: COLOR_NAMES[s.split(' ').pop().toLowerCase()] };
  return amount(s);
}
export function forEach(s) {
  s = s.trim();
  let m; const more = moreEach(s) || manyEach(s); if (more) return more;
  if ((m = s.match(/^(\S+) counter on (~|it)$/i))) return { counters: m[1].toLowerCase(), on: { ref: m[2] === '~' ? 'self' : 'it' } };
  if ((m = s.match(/^card in (your|their) hand$/i))) return { hand: 'you' };
  if (/^card type among cards in your graveyard$/i.test(s)) return { typesInGraves: true, whose: 'you' };
  if ((m = s.match(/^(.+?) in your graveyard$/i))) { const f = parseFilter(m[1]); return f && { countGrave: f, whose: 'you' }; }
  if (/^opponent(?: you have)?$/i.test(s)) return { opponents: true };
  if (/^creature (?:it's|it is|~ is) blocking$/i.test(s)) return { blocking: true };
  if (/^creature that died this turn$/i.test(s)) return { diedThisTurn: true };
  const f = parseFilter(s);
  return f && !f.card && !f.spell ? { count: f } : null;
}

// ---------- targets and other references ----------

const PLAYER_TARGET = { 'target player': 'any', 'target opponent': 'opp' };

/** Reads "target creature you control", "up to two other target creatures", "any target", "target player" */
export function readTarget(s) {
  s = s.trim();
  let m;
  if ((m = s.match(/^any number of (other )?target (.+)$/i))) { const t = readTarget(`target ${m[1] || ''}${m[2]}`); return t && { ...t, min: 0, max: 99, text: s }; }
  if (/^(?:any target|any other target)$/i.test(s)) return { min: 1, max: 1, any: true, other: /other/i.test(s), text: s };
  if (PLAYER_TARGET[s.toLowerCase()]) return { min: 1, max: 1, player: PLAYER_TARGET[s.toLowerCase()], text: s };
  if (/^target (?:player or planeswalker|opponent or planeswalker)$/i.test(s)) return { min: 1, max: 1, player: /opponent/i.test(s) ? 'opp' : 'any', filter: parseFilter('planeswalker'), text: s };
  if (/^target creature or player$/i.test(s)) return { min: 1, max: 1, player: 'any', filter: parseFilter('creature'), text: s };
  const re = new RegExp(`^(?:(up to )?(${NUM}|x) )?(another |other )?(?:target )(.+)$`, 'i');
  if (!(m = s.match(re))) return null;
  const n = m[2] ? (/^x$/i.test(m[2]) ? 'x' : toNumber(m[2])) : 1;
  let rest = (m[3] ? 'other ' : '') + m[4], zone = 'battlefield', whose = null, z;
  if ((z = rest.match(/ (?:from|in) (your|a|an opponent's|target player's|their) graveyards?$/i))) { zone = 'graveyard'; whose = /your/i.test(z[1]) ? 'you' : /opponent/i.test(z[1]) ? 'opp' : 'any'; rest = rest.slice(0, z.index); }
  if (/^(?:activated|triggered|activated or triggered) ability$/i.test(rest)) return { min: 1, max: 1, ability: true, text: s };
  if (/^spell or ability$/i.test(rest)) return { min: 1, max: 1, ability: true, filter: parseFilter('spell'), zone: 'stack', text: s };
  const f = parseFilter(rest);
  if (!f) return null;
  if (f.spell) zone = 'stack';
  if (f.card && zone !== 'graveyard') return null;
  return { min: m[1] ? 0 : n, max: n, filter: f, zone, whose, text: s };
}

/** A reference inside an effect. Adds to p.targets when it is a target. */
export function ref(s, p) {
  s = s.trim().replace(/\.$/, '');
  if (/^(?:~|this creature|this permanent|this spell)$/i.test(s)) return { ref: 'self' };
  if (/^(?:it|him|her)$/i.test(s)) return { ref: 'it' };
  if (/^(?:that creature|that permanent|that card|that spell|the creature|the token|that token|that land|that artifact|that planeswalker|enchanted permanent that)$/i.test(s)) return { ref: 'it', that: true };
  if (/^(?:them|they|those creatures|those cards|those tokens|those permanents|the tokens)$/i.test(s)) return { ref: 'it', many: true };
  if (/^you$/i.test(s)) return { ref: 'you' };
  if (/^(?:that player|they|the player)$/i.test(s)) return { ref: 'thatPlayer' };
  if (/^the player or planeswalker (?:it's|that creature is|they're) attacking$/i.test(s)) return { ref: 'attacked' };
  if (/^defending player$/i.test(s)) return { ref: 'defending' };
  if (/^each opponent$/i.test(s)) return { ref: 'opponents' };
  if (/^each (?:other )?player$/i.test(s)) return /other/i.test(s) ? { ref: 'opponents' } : { ref: 'players' };
  if (/^(?:its|that creature's|that permanent's|that spell's|their) (controller|owner)$/i.test(s)) return { ref: /owner/i.test(s) ? 'ownerOf' : 'controllerOf', of: { ref: 'it', that: /^that/i.test(s) } };
  if (/^(?:enchanted|equipped) (?:creature|permanent|land|artifact|planeswalker)$/i.test(s)) return { ref: 'attached' };
  const t = readTarget(s);
  if (t) { p.targets.push(t); return { ref: 'target', i: p.targets.length - 1 }; }
  if (/^(?:all|each) /i.test(s)) { const f = parseFilter(s); return f && !f.spell && !f.card ? { ref: 'each', filter: f } : null; }
  const q = s.match(new RegExp(`^(?:(up to )(${NUM})|a|an|another|(one|two|three)) (.+)$`, 'i'));
  if (q && !/target/i.test(s)) { const f = parseFilter((/^another/i.test(s) ? 'another ' : '') + q[4]); return f && !f.spell && !f.card ? { ref: 'choose', filter: f, min: q[1] ? 0 : toNumber(q[3] || 'one'), max: toNumber(q[2] || q[3] || 'one'), text: s } : null; }
  if (GROUP.test(s) && !new RegExp(`^(?:${NUM}|x|any|target|enchanted|equipped|that|those|the) `, 'i').test(s)) { const f = parseFilter(s); return f && !f.spell && !f.card ? { ref: 'each', filter: f } : null; }
  return null;
}
const GROUP = /(?:^|\s)(?:creatures|permanents|artifacts|enchantments|lands|planeswalkers|tokens|commanders|Vehicles|Equipment|Elves|Wolves|Werewolves|Dwarves|Allies|Merfolk|Eldrazi|Plains|(?:[A-Z][a-z]+(?<![s])s))(?= |$)/;
export const isPlayers = r => r && ['you', 'thatPlayer', 'defending', 'opponents', 'players', 'controllerOf', 'ownerOf'].includes(r.ref);

// ---------- tokens ----------

const KNOWN_TOKENS = {
  Treasure: { types: ['artifact'], text: '{T}, Sacrifice ~: Add one mana of any color.' },
  Food: { types: ['artifact'], text: '{2}, {T}, Sacrifice ~: You gain 3 life.' },
  Clue: { types: ['artifact'], text: '{2}, Sacrifice ~: Draw a card.' },
  Blood: { types: ['artifact'], text: '{1}, {T}, Discard a card, Sacrifice ~: Draw a card.' },
  Gold: { types: ['artifact'], text: 'Sacrifice ~: Add one mana of any color.' },
  Powerstone: { types: ['artifact'], text: '{T}: Add {C}. This mana can\'t be spent to cast a nonartifact spell.' },
  Map: { types: ['artifact'], text: '{1}, {T}, Sacrifice ~: Target creature you control explores. Activate only as a sorcery.' },
  Junk: { types: ['artifact'], text: '{T}, Sacrifice ~: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.' },
};
export function tokenDef(o) {
  const def = { name: o.name || `${o.subtypes.join(' ')} Token`.trim(), cost: '', colors: o.colors || [], supertypes: o.supertypes || [], types: o.types, subtypes: o.subtypes, text: o.text || '', power: o.power, toughness: o.toughness, token: true };
  def.abilities = parseText(def.text, def);
  return def;
}
const KNOWN = Object.keys(KNOWN_TOKENS).join('|');
export function readToken(s) {
  let m, tapped = false, attacking = false;
  s = s.trim().replace(/\.$/, '');
  if ((m = s.match(/ that(?:'s| are) tapped and attacking$/i))) { tapped = attacking = true; s = s.slice(0, m.index); }
  if ((m = s.match(/^(tapped) /i))) { tapped = true; s = s.slice(m[0].length); }
  if ((m = s.match(new RegExp(`^(${KNOWN}) tokens?$`)))) return { def: tokenDef({ name: m[1], types: KNOWN_TOKENS[m[1]].types, subtypes: [m[1]], text: KNOWN_TOKENS[m[1]].text }), tapped };
  if ((m = s.match(/^((?:white|blue|black|red|green|colorless|and|,| )*)((?:[A-Z][a-z]+ )*)artifact token named ([A-Z][a-z]+) with "([^"]+)"(?: and (equip \{\d+\}))?$/))) return { tapped, attacking, def: tokenDef({ name: m[3], colors: [...m[1].matchAll(/white|blue|black|red|green/g)].map(c => COLOR_NAMES[c[0]]), types: ['artifact'], subtypes: m[2].trim().split(' ').filter(Boolean), text: [cap(m[4]).replace(/\bthis (?:token|artifact)\b/gi, '~'), m[5] ? cap(m[5]) : ''].filter(Boolean).join('\n') }) };
  m = s.match(/^(?:(legendary) )?(\d+|X)\/(\d+|X) ((?:white|blue|black|red|green|colorless|and|,| )*)((?:[A-Z][A-Za-z'’-]+ )*)((?:artifact |enchantment |land |snow )*)creature tokens?(?: named ([A-Z][^"]*?))?(?: with (.+))?$/);
  if (!m) return null;
  const quoted = [];
  let withs = (m[8] || '').replace(/"([^"]+)"/g, (_, q) => { quoted.push(cap(q)); return ''; }).replace(/(?:,| and)\s*$/, '').replace(/^\s*and\s*/, '').trim();
  const kws = withs ? withs.split(/\s*,\s*(?:and )?|\s+and\s+(?!from)/).filter(Boolean) : [];
  if (kws.some(k => !new RegExp(`^${KW_LIST}$`, 'i').test(k))) return null;
  const colors = [...m[4].matchAll(/white|blue|black|red|green/g)].map(c => COLOR_NAMES[c[0]]);
  const text = [kws.length ? cap(kws.join(', ')) : '', ...quoted.map(q => q.replace(/\bthis (?:creature|token|artifact)\b/gi, '~'))].filter(Boolean).join('\n');
  const x = v => v === 'X' ? 'X' : +v;
  return { tapped, attacking, def: tokenDef({ name: m[7]?.replace(/,$/, ''), supertypes: m[1] ? ['Legendary'] : [], colors, types: [...m[6].trim().split(' ').filter(Boolean), 'creature'], subtypes: m[5].trim().split(' ').filter(Boolean), power: x(m[2]), toughness: x(m[3]), text }) };
}

// ---------- effects ----------

const DUR = '(?: until end of turn| this turn)';
const PT = '([+-](?:\\d+|x))/([+-](?:\\d+|x))';
const pt = v => /x/i.test(v) ? { x: true, neg: v[0] === '-' } : +v;
const kwSplit = s => s.split(/\s*,\s*(?:and )?|\s+and\s+(?!from)/i).map(k => k.trim().toLowerCase()).filter(Boolean);
export const allKw = s => { const k = kwSplit(s); return k.every(x => !NOT_YET.has(x.toLowerCase()) && new RegExp(`^${KW_LIST}$`, 'i').test(x)) ? k : null; };
const R = (re, fn) => [re, fn];

/** Every pattern matches a whole clause. A handler returns steps, or null when a part of it isn't understood. */
const CLAUSES = [
  R(/^(.+?) deals? (x|\d+|that much|twice that much) damage to (.+?)(?: and (x|\d+) damage to (.+))?$/i, (m, p) => {
    const src = ref(m[1], p), amt = /twice/i.test(m[2]) ? { times: 2, of: { event: true } } : amount(m[2]);
    if (!src || amt == null) return null;
    const parts = []; let to = m[3], more = [];
    const each = to.match(/^each (creature.*?) and each (player|opponent)$/i);
    if (each) { parts.push({ ref: 'each', filter: parseFilter(each[1]) }, { ref: /opp/i.test(each[2]) ? 'opponents' : 'players' }); }
    else { const r = ref(to, p); if (!r) return null; parts.push(r); }
    if (parts.some(x => x.ref === 'each' && !x.filter)) return null;
    const steps = [{ do: 'damage', source: src, amount: amt, to: parts }];
    if (m[5]) { const r2 = ref(m[5], p); if (!r2) return null; steps[0].also = { amount: amount(m[4]), to: [r2] }; }
    return steps;
  }),
  R(/^(.+?) deals? damage to (.+?) equal to (.+)$/i, (m, p) => { const src = ref(m[1], p), to = ref(m[2], p), a = bigAmount(m[3]); return src && to && a != null ? [{ do: 'damage', source: src, amount: a, to: [to] }] : null; }),
  R(/^(.+?) deals? damage equal to (.+?) to (.+)$/i, (m, p) => { const src = ref(m[1], p), a = bigAmount(m[2]), to = ref(m[3], p); return src && to && a != null ? [{ do: 'damage', source: src, amount: a, to: [to] }] : null; }),
  R(/^(.+?) deals? (x|\d+) damage divided as you choose among (?:one, two, or three|one or two|any number of) targets?(?: creatures| creatures and\/or planeswalkers)?$/i, (m, p) => { const src = ref(m[1], p); if (!src) return null; const max = /three/.test(m[0]) ? 3 : /two/.test(m[0]) ? 2 : 99; p.targets.push({ min: 1, max, any: !/creature/i.test(m[0].split('among')[1]), filter: /creature/i.test(m[0].split('among')[1]) ? parseFilter('creature') : undefined, zone: 'battlefield', divide: amount(m[2]), text: m[0].split('among ')[1] }); return [{ do: 'damageDivided', source: src, i: p.targets.length - 1 }]; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player|its controller|they|defending player) )?draws? (x|that many|\w+) (?:additional )?cards?$/i, (m, p) => { const who = ref(m[1] || p.who || 'you', p), a = amount(m[2]); return who && a != null ? [{ do: 'draw', who, amount: a }] : null; }),
  R(/^(?:(.+?) )?draws? cards equal to (.+)$/i, (m, p) => { const who = ref(m[1] || 'you', p), a = bigAmount(m[2]); return who && a != null ? [{ do: 'draw', who, amount: a }] : null; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player|its controller|they) )?gains? (x|that much|twice that much|\d+) life$/i, (m, p) => { const who = ref(m[1] || p.who || 'you', p), a = /twice/i.test(m[2]) ? { times: 2, of: { event: true } } : amount(m[2]); return who && a != null ? [{ do: 'gainLife', who, amount: a }] : null; }),
  R(/^(?:(.+?) )?(gains?|loses?) life equal to (.+)$/i, (m, p) => { const who = ref(m[1] || p.who || 'you', p), a = bigAmount(m[3]); return isPlayers(who) || who?.ref === 'target' ? a != null ? [{ do: /gain/i.test(m[2]) ? 'gainLife' : 'loseLife', who, amount: a }] : null : null; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player|its controller|they|defending player|each other player) )?loses? (x|that much|\d+) life$/i, (m, p) => { const who = ref(m[1] || p.who || 'you', p), a = amount(m[2]); return who && a != null ? [{ do: 'loseLife', who, amount: a }] : null; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player|its controller|they|defending player) )?loses? half (?:your|their) life, rounded up$/i, (m, p) => { const who = ref(m[1] || 'you', p); return who && [{ do: 'loseLife', who, amount: { halfLife: true } }]; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player|its controller|they|defending player|each other player) )?discards? (?:(x|a|an|\w+) cards?|(their|your) hand)( at random)?$/i, (m, p) => { const who = ref(m[1] || p.who || 'you', p), a = m[3] ? 'all' : amount(m[2]); return who && a != null ? [{ do: 'discard', who, amount: a, random: !!m[4] }] : null; }),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player|they|defending player) )?mills? (x|a|\w+|that many) cards?$/i, (m, p) => { const who = ref(m[1] || p.who || 'you', p), a = amount(m[2]); return who && a != null ? [{ do: 'mill', who, amount: a }] : null; }),
  R(/^(?:you )?(scry|surveil) (x|\d+)$/i, m => [{ do: m[1].toLowerCase(), amount: amount(m[2]) }]),
  R(/^(?:you )?investigate(?: (twice))?$/i, m => [{ do: 'token', amount: m[1] ? 2 : 1, token: readToken('Clue token') }]),
  R(/^amass (Orc|Zombie|Goblin|Ooze|Sliver)e?s (x|\d+)$/i, m => [{ do: 'amass', sub: cap(m[1].toLowerCase()), amount: amount(m[2]) }]),
  R(/^proliferate$/i, () => [{ do: 'proliferate' }]),
  R(/^destroy (.+?)(\. (?:it|they) can't be regenerated)?$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'destroy', what: r, noRegen: !!m[2] }] : null; }),
  R(/^exile (.+?) until ~ leaves the battlefield$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'exileUntil', what: r }]; }),
  R(/^exile (.+?), then return (?:it|that card|them|those cards) to the battlefield under (its|their|your) (?:owner's|owners'|control)(?: control)?(?: (tapped))?$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'exile', what: r }, { do: 'putOnto', what: { ref: 'it' }, under: /your/i.test(m[2]) ? 'you' : 'owner', tapped: !!m[3] }]; }),
  R(/^exile the top (?:(\w+) )?cards? of (your|their|target player's|each player's) library$/i, (m, p) => { if (/target|each/i.test(m[2])) return null; return [{ do: 'exileTop', who: /your/i.test(m[2]) ? { ref: 'you' } : { ref: 'thatPlayer' }, amount: m[1] ? amount(m[1]) : 1 }]; }),
  R(/^(?:(that player|target player) )?exiles? the top card of their library$/i, (m, p) => { const who = ref(m[1] || 'that player', p); return who && [{ do: 'exileTop', who, amount: 1 }]; }),
  R(/^exile (.+)$/i, (m, p) => { const gy = m[1].match(/^(target player's|each opponent's|all|your|each player's|target opponent's) graveyards?$/i); if (gy) { const who = /^target/i.test(gy[1]) ? ref(gy[1].replace(/'s$/, ''), p) : { ref: /all|each player/i.test(gy[1]) ? 'players' : /opponent/i.test(gy[1]) ? 'opponents' : 'you' }; return [{ do: 'exileGraveyard', who }]; } const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'exile', what: r }] : null; }),
  R(/^return (.+?) from your graveyard to (your hand|the battlefield)(?: (tapped))?(?: under your control)?$/i, (m, p) => { const r = /^(?:~|this card|it|that card)$/i.test(m[1]) ? { ref: m[1] === '~' || /this/i.test(m[1]) ? 'self' : 'it' } : ref(`${m[1]} from your graveyard`, p); return r && [/hand/i.test(m[2]) ? { do: 'toHand', what: r } : { do: 'putOnto', what: r, under: 'you', tapped: !!m[3] }]; }),
  R(/^put (target .+? from a graveyard|target .+? from your graveyard|target .+? from an opponent's graveyard) onto the battlefield under your control$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'putOnto', what: r, under: 'you' }]; }),
  R(/^return (.+?) to (?:its|their) owner(?:'s|s') hands?$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'toHand', what: r }] : null; }),
  R(/^return (.+?) to your hand$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'toHand', what: r }] : null; }),
  R(/^return (~|it|that card|them) to the battlefield(?: (tapped))?(?: under (its|their|your) (?:owner's|owners'|control)(?: control)?)?(?: with (\w+) (\S+) counters? on it)?$/i, (m, p) => [{ do: 'putOnto', what: ref(m[1], p), under: /your/i.test(m[3] || '') ? 'you' : 'owner', tapped: !!m[2], counters: m[4] ? { [m[5].toLowerCase()]: amount(m[4]) } : null }]),
  R(/^put (.+?) (?:on (?:the )?(top|bottom) of (?:its|their|your) (?:owner's |owners' )?librar(?:y|ies))$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'toLibrary', what: r, where: m[2].toLowerCase() }] : null; }),
  R(/^shuffle (.+?) into (?:its|their) owner's library$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'toLibrary', what: r, where: 'shuffle' }]; }),
  R(/^(tap|untap) (.+)$/i, (m, p) => { const r = ref(m[2], p); return r && !isPlayers(r) ? [{ do: m[1].toLowerCase(), what: r }] : null; }),
  R(/^put (it|that card|~) onto the battlefield(?: (tapped))?( under your control)?$/i, (m, p) => [{ do: 'putOnto', what: ref(m[1], p), under: 'you', tapped: !!m[2] }]),
  R(/^return the exiled cards? to the battlefield(?: (tapped))? under (its|their|your) (?:owner's|owners'|control)(?: control)?$/i, m => [{ do: 'special', fn: 'returnLinked', under: /your/i.test(m[2]) ? 'you' : 'owner', tapped: !!m[1] }]),
  R(/^return the exiled cards? to (?:its|their) owner(?:'s|s') hands?$/i, () => [{ do: 'special', fn: 'returnLinked', to: 'hand' }]),
  R(/^(.+?) phases? out$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'special', fn: 'phaseOut', what: r }] : null; }),
  R(/^(~|it|that creature|enchanted creature|target .+?) gains "(.+)"( until end of turn)?$/i, (m, p) => { const r = ref(m[1], p), g = grants(`"${m[2].replace(/'([^']+)'(?=$|[ .])/g, '\u201c$1\u201d')}"`); return r && g ? [{ do: 'special', fn: 'gainAbility', what: r, mods: g, eot: !!m[3] }] : null; }),
  R(/^tap or untap (.+)$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'tapOrUntap', what: r }]; }),
  R(/^remove (.+?) from combat$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'removeFromCombat', what: r }]; }),
  R(/^(?:it|that creature|those creatures|that permanent|~|they) (?:doesn't|don't) untap during (?:its|their) controller's next untap step$/i, (m, p) => [{ do: 'stun', what: { ref: /^~/.test(m[0]) ? 'self' : 'it' } }]),
  R(new RegExp(`^(.+?) gets? ${PT}${DUR} for each (.+)$`, 'i'), (m, p) => { const r = ref(m[1], p), n = forEach(m[4]); return r && n ? [{ do: 'pump', what: r, p: { times: +m[2], of: n }, t: { times: +m[3], of: n } }] : null; }),
  R(new RegExp(`^(.+?) gets? ${PT}(?: and (?:gains?|has|have) (.+?))?${DUR}(?:, where x is (.+))?$`, 'i'), (m, p) => { const r = ref(m[1], p), k = m[4] ? allKw(m[4]) : [], x = m[5] ? bigAmount(m[5]) : null; if (!r || isPlayers(r) || !k || m[5] && x == null) return null; const v = s => { const q = pt(s); return typeof q === 'object' && x != null ? { times: q.neg ? -1 : 1, of: x } : q.x ? { times: q.neg ? -1 : 1, of: { x: true } } : q; }; return [{ do: 'pump', what: r, p: v(m[2]), t: v(m[3]), kw: k }]; }),
  R(new RegExp(`^(.+?) gains? (.+?)${DUR}$`, 'i'), (m, p) => { const k = allKw(m[2]); if (!k) return null; const r = ref(m[1] === 'and' ? 'it' : m[1], p); return r && !isPlayers(r) ? [{ do: 'pump', what: r, p: 0, t: 0, kw: k }] : null; }),
  R(new RegExp(`^(.+?) (can't block|can't be blocked|can't attack|can't attack or block)${DUR}$`, 'i'), (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'rule', what: r, rule: m[2].toLowerCase() }] : null; }),
  R(/^(.+?) loses? all abilities(?: and becomes? (?:a |an )?(.+?) with base power and toughness (\d+)\/(\d+))?( until end of turn)?$/i, (m, p) => { const r = ref(m[1], p); if (!r) return null; if (!m[2]) return [{ do: 'become', what: r, loseAll: true, eot: !!m[5] }]; const w = m[2].match(/^((?:white|blue|black|red|green|colorless| |and)*)((?:[A-Z][a-z]+ )*)(?:(artifact) )?creature$/); return w ? [{ do: 'become', what: r, loseAll: true, colors: [...w[1].matchAll(/white|blue|black|red|green/g)].map(c => COLOR_NAMES[c[0]]), noColor: !w[1].trim(), types: ['creature'], subs: w[2].trim().split(' ').filter(Boolean), pt: [+m[3], +m[4]], eot: !!m[5] }] : null; }),
  R(/^(.+?) becomes? (?:a |an )?(\d+)\/(\d+) ((?:white|blue|black|red|green|and| )*)((?:[A-Z][a-z]+ )*)((?:artifact )?)creature(?: with (.+?))?( until end of turn)?(?:\. (?:it's|they're) still (?:a land|an artifact|lands))?$/i, (m, p) => { const r = ref(m[1], p), k = m[7] ? allKw(m[7]) : []; return r && k && !isPlayers(r) ? [{ do: 'become', what: r, addTypes: ['creature', ...(m[6].trim() ? ['artifact'] : [])], colors: [...m[4].matchAll(/white|blue|black|red|green/gi)].map(c => COLOR_NAMES[c[0].toLowerCase()]), noColor: !m[4].trim(), addSubs: m[5].trim().split(' ').filter(Boolean), pt: [+m[2], +m[3]], kw: k, eot: !!m[8] }] : null; }),
  R(new RegExp(`^(.+?) (?:has|have|gains?) base power and toughness (\\d+)/(\\d+)${DUR}$`, 'i'), (m, p) => { const r = ref(m[1], p); return r && [{ do: 'become', what: r, pt: [+m[2], +m[3]], eot: true }]; }),
  R(/^put (x|that many|\w+) (\+1\/\+1|-1\/-1|[a-z]+) counters? on (.+?)(?: for each (.+))?$/i, (m, p) => { let a = amount(m[1]); if (a == null) return null; const r = ref(m[3], p); if (!r || isPlayers(r) && r.ref !== 'you') return null; if (m[4]) { const n = forEach(m[4]); if (!n) return null; a = { times: a, of: n }; } return [{ do: 'counters', what: r, kind: m[2].toLowerCase(), amount: a }]; }),
  R(/^put a number of (\+1\/\+1|[a-z]+) counters on (.+?) equal to (.+)$/i, (m, p) => { const r = ref(m[2], p), a = bigAmount(m[3]); return r && a != null ? [{ do: 'counters', what: r, kind: m[1].toLowerCase(), amount: a }] : null; }),
  R(/^double the number of (\+1\/\+1|[a-z]+) counters on (.+)$/i, (m, p) => { const r = ref(m[2], p); return r && [{ do: 'doubleCounters', what: r, kind: m[1].toLowerCase() }]; }),
  R(/^remove (\w+|x|all) (\S+) counters? from (.+)$/i, (m, p) => { const r = ref(m[3], p), a = /all/i.test(m[1]) ? 'all' : amount(m[1]); return r && a != null ? [{ do: 'removeCounters', what: r, kind: m[2].toLowerCase(), amount: a }] : null; }),
  R(/^(?:(you|that player|target player|target opponent|each player|each opponent|its controller) )?creates? (x|that many|a number of|\w+) (.+?)(?:, where x is (.+)| equal to (.+)| for each (.+))?$/i, (m, p) => {
    const who = ref(m[1] || 'you', p); if (!who) return null;
    for (const [k, w] of [[4, ', where x is '], [5, ' equal to '], [6, ' for each ']]) if (m[k] && (m[k].match(/"/g) || []).length % 2) { m[3] += w + m[k]; m[k] = undefined; } // that was inside the token's own text
    let a = /^a number of$/i.test(m[2]) ? bigAmount(m[5] || '') : amount(m[2]); if (a == null) return null;
    if (m[4]) { const x = bigAmount(m[4]); if (x == null) return null; if (a.x) a = x; else p.xIs = x; }
    if (m[6]) { const n = forEach(m[6]); if (!n) return null; a = { times: a, of: n }; }
    const copy = m[3].match(/^(tapped )?tokens? that(?:'s| are) (?:a copy|copies) of (.+?)(?:, except (?:it has|it gains|they have) (haste))?$/i);
    if (copy) { const r = ref(copy[2], p); return r && !isPlayers(r) ? [{ do: 'tokenCopy', who, amount: a, of: r, tapped: !!copy[1], kw: copy[3] ? ['haste'] : [] }] : null; }
    const t = readToken(m[3]); return t && [{ do: 'token', who, amount: a, token: t, x: p.xIs }];
  }),
  R(/^counter (.+?)(?: unless (?:its controller|that player|they) pays? ((?:\{[^}]+\})+))?$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'counter', what: r, unless: m[2] }] : null; }),
  R(/^sacrifice (~|it|that creature|them|that token|those tokens)$/i, (m, p) => [{ do: 'sacrificeIt', what: ref(m[1], p) }]),
  R(/^(?:(you|target player|target opponent|each player|each opponent|that player|defending player|its controller|they|each other player) )?sacrifices? (\w+|x) (.+?)(?: of their choice)?$/i, (m, p) => { const who = ref(m[1] || p.who || 'you', p), a = amount(m[2]), f = parseFilter(m[3]); return who && a != null && f && !f.card ? [{ do: 'sacrifice', who, amount: a, filter: f }] : null; }),
  R(/^(?:(you) )?fights? /i, () => null),
  R(/^(.+?) fights? (.+)$/i, (m, p) => { const a = ref(m[1], p), b = ref(m[2], p); return a && b ? [{ do: 'fight', a, b }] : null; }),
  R(/^(?:its controller|that player|you) adds? an additional ((?:\{[WUBRGC]\})+|one mana of any color)$|^add an additional ((?:\{[WUBRGC]\})+)$/i, m => { const a = manaText(m[1] || m[2]); return a && [{ do: 'mana', ...a, who: /^(?:its|that)/i.test(m[0]) ? { ref: 'thatPlayer' } : undefined }]; }),
  R(/^add one mana of any type that land produced$/i, () => [{ do: 'mana', mana: 'produced' }]),
  R(/^add (.+)$/i, m => { const a = manaText(m[1]); return a && [{ do: 'mana', ...a }]; }),
  R(/^search your library for (?:(up to (?:\w+)|a|an|x|\w+) )?(.+?), (?:(reveal (?:it|that card|them|those cards)), )?(?:and )?put (?:it|that card|them|those cards) (onto the battlefield|into your hand|into your graveyard)( tapped)?(?:, then shuffle| and shuffle)$/i, m => { const up = /^up to/i.test(m[1] || ''), a = amount((m[1] || 'a').replace(/^up to /i, '')), any = /^cards?$/i.test(m[2]), f = any ? null : parseFilter(m[2]); return a != null && (any || f) ? [{ do: 'search', say: m[0].slice(7).split(/, (?:reveal|put|and|then)/i)[0], filter: f, any, amount: a, to: /battlefield/i.test(m[4]) ? 'battlefield' : /hand/i.test(m[4]) ? 'hand' : 'graveyard', tapped: !!m[5], reveal: !!m[3] }] : null; }),
  R(/^search your library for (.+?), (?:reveal (?:it|that card), )?(?:then )?shuffle,? and put (?:it|that card) on top(?: of your library)?$/i, m => { const any = /^a card$/i.test(m[1]), f = any ? null : parseFilter(m[1]); return any || f ? [{ do: 'search', say: m[0].slice(7).split(',')[0], filter: f, any, amount: 1, to: 'top' }] : null; }),
  R(/^search your library for (.+?), reveal (?:it|that card|them|those cards), put (?:it|that card|them|those cards) into your hand, then shuffle$/i, m => { const f = parseFilter(m[1]); return f && [{ do: 'search', say: m[0].slice(7).split(',')[0], filter: f, amount: 1, to: 'hand', reveal: true }]; }),
  R(/^shuffle(?: your library)?$/i, () => [{ do: 'shuffle' }]),
  R(/^each player may put an? (.+?) card from their hand onto the battlefield$/i, m => { const f = parseFilter(m[1] + ' card'); return f && [{ do: 'fromHands', filter: f }]; }),
  R(/^put (?:a|up to one) (.+?) cards? from your hand onto the battlefield( tapped)?$/i, m => { const f = parseFilter(m[1] + ' card'); return f && [{ do: 'fromHand', filter: f, tapped: !!m[2] }]; }),
  R(/^gain control of (.+?)( until end of turn| for as long as you control ~| for as long as ~ remains on the battlefield)?$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: 'control', what: r, eot: / until/i.test(m[2] || ''), whileSource: /as long/i.test(m[2] || ''), held: /you control/i.test(m[2] || '') }] : null; }),
  R(/^attach ~ to (.+)$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'attach', to: r }]; }),
  R(/^transform (~|it)$/i, (m, p) => [{ do: 'transform', what: ref(m[1], p) }]),
  R(/^regenerate (.+)$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'regenerate', what: r }]; }),
  R(/^prevent all combat damage that would be dealt this turn$/i, () => [{ do: 'fog' }]),
  R(/^copy (?:it|this spell) for each spell cast before it this turn$/i, () => [{ do: 'copySpell', what: { ref: 'self' }, amount: { storm: true } }]),
  R(/^copy (target .+? spell(?: you control)?|that spell|it)$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'copySpell', what: r, amount: 1 }]; }),
  R(/^you may choose (?:a )?new targets for (?:the cop(?:y|ies)|that copy|it)$/i, () => []),
  R(/^do the cascade procedure$/i, () => [{ do: 'cascade' }]),
  R(/^(?:it|~) becomes? renowned$/i, () => [{ do: 'mark', mark: 'renowned' }]),
  R(/^the player loses the game$|^(?:(you|that player|target player) )?loses? the game$/i, (m, p) => { const who = ref(m[1] || 'that player', p); return who && [{ do: 'lose', who }]; }),
  R(/^(?:(that player|its controller|its owner|that card's owner|target player|target opponent|each player|you) )?(manifests?|cloaks?) (?:the top card|the top (\w+) cards|cards from the top) of (?:your|their) library$/i, (m, p) => { const who = ref((m[1] || 'you').replace(/that card's owner/i, 'its owner'), p), n = m[3] ? amount(m[3]) : 1; return who && n != null && !/^cards from/i.test(m[3] || '') ? [{ do: 'manifest', who, amount: n, how: /cloak/i.test(m[2]) ? 'cloak' : 'manifest' }] : null; }),
  R(/^(?:(that player|its controller|its owner|target player|target opponent|each player|you) )?manifests? dread$/i, (m, p) => { const who = ref(m[1] || 'you', p); return who && [{ do: 'manifest', who, amount: 1, how: 'manifest', dread: true }]; }),
  R(/^turn (.+?) face (up|down)$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? [{ do: /up/i.test(m[2]) ? 'turnUp' : 'turnDown', what: r }] : null; }),
  R(/^(?:you )?(?:gain )?control (?:of )?(target player|target opponent) during that player's next turn$/i, (m, p) => { const who = ref(m[1], p); return who && [{ do: 'controlTurn', who }]; }),
  R(/^after that turn, that player takes an extra turn$/i, () => [{ do: 'controlTurn', extra: true }]),
  R(/^you win the game$/i, () => [{ do: 'win' }]),
  R(/^take an extra turn after this one$/i, () => [{ do: 'extraTurn' }]),
  R(/^you may play an additional land this turn$/i, () => [{ do: 'extraLand' }]),
  R(/^you get an emblem with "(.+)"$/i, m => [{ do: 'emblem', text: m[1] }]),
  R(/^after this (?:main )?phase, there is an additional combat phase(?: followed by an additional main phase)?$/i, m => [{ do: 'extraCombat', needMain: /main phase, there/i.test(m[0]), main: /followed/i.test(m[0]) }]),
  R(/^(.+?) explores$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'explore', what: r }]; }),
  R(/^you become the monarch$/i, () => [{ do: 'monarch' }]),
  R(/^(?:each player|(.+?)) gets? (\w+) poison counters?$/i, (m, p) => { const who = ref(m[1] || 'each player', p), a = amount(m[2]); return who && a != null ? [{ do: 'poison', who, amount: a }] : null; }),
  R(/^(?:you )?get ((?:\{E\})+)$/i, m => [{ do: 'energy', amount: symbols(m[1]).length }]),
  R(/^choose new targets for .+$/i, () => null),
];

function manaText(s) {
  s = s.trim().replace(/\.$/, '');
  let m;
  if (/^(?:\{[WUBRGC]\})+$/.test(s)) return { mana: [symbols(s)] };
  if ((m = s.match(/^((?:\{[WUBRGC]\})+)(?:, ((?:\{[WUBRGC]\})+))*,? or ((?:\{[WUBRGC]\})+)$/))) return { mana: s.split(/,? or |, /).map(symbols) };
  if (/^one mana of any color$/i.test(s)) return { mana: ['W', 'U', 'B', 'R', 'G'].map(c => [c]) };
  if ((m = s.match(/^(two|three|four|five) mana of any one color$/i))) return { mana: ['W', 'U', 'B', 'R', 'G'].map(c => Array(toNumber(m[1])).fill(c)) };
  if (/^one mana of any color in your commander's color identity$/i.test(s)) return { mana: 'identity' };
  if (/^one mana of the chosen color$/i.test(s)) return { mana: 'chosen' };
  if ((m = s.match(/^one mana of any (color|type) that a land (you control|an opponent controls) could produce$/i))) return { mana: 'could', could: /you/i.test(m[2]) ? 'you' : 'opp', type: /type/i.test(m[1]) };
  if ((m = s.match(/^\{([WUBRGC])\} for each (.+)$/i))) { const n = forEach(m[2]); return n && { each: m[1], amount: n }; }
  if ((m = s.match(/^an amount of \{([WUBRGC])\} equal to (.+)$/i))) { const n = bigAmount(m[2]); return n && { each: m[1], amount: n }; }
  if ((m = s.match(/^x mana of any one color, where x is (.+)$/i))) { const n = bigAmount(m[1]); return n && { each: '*', amount: n }; }
  return moreMana(s);
}

// ---------- conditions ("if ...", "as long as ...") ----------

export function parseCond(s) {
  s = s.trim().replace(/[.,]$/, '');
  let m; if ((m = s.match(/^it isn't true that (.+)$/i))) { const c = parseCond(m[1]); return c && { c: 'nope', of: c }; }
  const T = [
    [/^(?:it|~|that creature) had no (\S+) counters on it$/i, m => ({ c: 'hadNoCounter', kind: m[1].toLowerCase() })],
    [/^(?:it|~) had (?:a|one or more) (\S+) counters? on it$/i, m => ({ c: 'hadCounter', kind: m[1].toLowerCase() })],
    [/^(?:it|~) isn't renowned$/i, () => ({ c: 'notMark', mark: 'renowned' })],
    [/^it was kicked$|^~ was kicked$/i, () => ({ c: 'kicked' })],
    [/^you cast it$|^it was cast$|^you cast it from your hand$|^you didn't cast it from your hand$|^it wasn't cast$/i, m => ({ c: 'wasCast', hand: /hand/i.test(m[0]), not: /n't/.test(m[0]) })],
    [/^an opponent has (\d+) or (more|less) life$/i, m => ({ c: 'oppLife', op: /more/i.test(m[2]) ? '>=' : '<=', n: +m[1] })],
    [/^~ is in your graveyard$/i, () => ({ c: 'inGraveyard' })],
    [/^(?:it|~) escaped$/i, () => ({ c: 'escaped' })],
    [/^its evoke cost was paid$/i, () => ({ c: 'evoked' })],
    [/^it's (?:not )?your turn$|^it isn't your turn$/i, m => ({ c: 'yourTurn', not: /not|isn't/i.test(m[0]) })],
    [new RegExp(`^you control (${NUM}) or (more|fewer) (.+)$`, 'i'), m => { const f = parseFilter(m[3]); return f && { c: 'count', filter: withYou(f), op: /more/i.test(m[2]) ? '>=' : '<=', n: toNumber(m[1]) }; }],
    [/^you control no (.+)$/i, m => { const f = parseFilter(m[1]); return f && { c: 'count', filter: withYou(f), op: '<=', n: 0 }; }],
    [/^you control (?:a|an|another) (.+)$/i, m => { const f = parseFilter((/another/i.test(m[0]) ? 'another ' : '') + m[1]); return f && { c: 'count', filter: withYou(f), op: '>=', n: 1 }; }],
    [/^an opponent controls (?:a|an) (.+)$/i, m => { const f = parseFilter(m[1] + ' an opponent controls'); return f && { c: 'count', filter: f, op: '>=', n: 1 }; }],
    [/^an opponent controls more (.+?) than you$/i, m => { const f = parseFilter(m[1]); return f && { c: 'oppMore', filter: f }; }],
    [/^you have (\d+) or (more|less) life$/i, m => ({ c: 'life', op: /more/i.test(m[2]) ? '>=' : '<=', n: +m[1] })],
    [/^you have (\w+) or (more|fewer) cards in hand$/i, m => ({ c: 'hand', op: /more/i.test(m[2]) ? '>=' : '<=', n: toNumber(m[1]) })],
    [/^you have no cards in hand$/i, () => ({ c: 'hand', op: '<=', n: 0 })],
    [/^(?:there are )?(\w+) or more (.*?)cards (?:are )?in your graveyard$/i, m => { const f = m[2] ? parseFilter(m[2] + 'card') : null; return m[2] && !f ? null : { c: 'grave', n: toNumber(m[1]), filter: f }; }],
    [/^that creature has greater power or toughness than ~$/i, () => ({ c: 'evolve' })],
    [/^you (?:have )?attacked (?:with a creature )?this turn$/i, () => ({ c: 'did', what: 'attacked' })],
    [/^you gained life this turn$/i, () => ({ c: 'did', what: 'gainedLife' })],
    [/^an opponent lost life this turn$/i, () => ({ c: 'did', what: 'oppLostLife' })],
    [/^a creature died this turn$/i, () => ({ c: 'did', what: 'creatureDied' })],
    [/^(?:it|~)(?:'s| is) (tapped|untapped|attacking|enchanted|equipped)$/i, m => ({ c: 'self', filter: parseFilter(m[1].toLowerCase() + ' permanent') })],
    [/^(?:it|~) has (?:a|one or more|an) (\S+) counters? on it$/i, m => ({ c: 'self', filter: { alts: [{ types: [], subs: [] }], counter: m[1].toLowerCase() } })],
    [/^(?:it|that creature|that permanent) (?:was|is|'s) (?:a |an )?(.+)$/i, m => { const f = parseFilter(m[1]); return f && { c: 'it', filter: f }; }],
    [/^(?:enchanted|equipped) creature is (?:a |an )?(.+)$/i, m => { const f = parseFilter(m[1]); return f && { c: 'attached', filter: f }; }],
    [/^you're the monarch$/i, () => ({ c: 'monarch' })],
  ];
  for (const [re, fn] of [...T, ...CONDS, ...manyCond, ...deepConds]) if ((m = s.match(re))) { const r = fn(m); if (r) return r; }
  return null;
}
export const withYou = f => ({ ...f, ctrl: f.ctrl || 'you' });

/** Effect text -> {targets, steps} or null when any part isn't understood. */
export function parseEffect(text, p = { targets: [] }) {
  const src = text.trim();
  for (const [re, fn] of SPECIALS) { const m = src.match(re); if (m) { const e = fn(m); return { targets: [...p.targets, ...(e.targets || [])], steps: e.steps }; } }
  if (/^choose (?:one|two|three|four|any number|up to|one or)/i.test(src) && src.includes('\n•')) return parseModes(src);
  for (const [re, fn] of WHOLE) { const m = src.match(re), keep = p.targets.length, r = m && fn(m, p); if (r) return { targets: p.targets, steps: r }; p.targets.length = keep; }
  const steps = [];
  // sentences, with quoted text kept whole
  const quotes = []; const safe = src.replace(/"[^"]*"/g, q => { quotes.push(q); return `"${quotes.length - 1}"`; });
  const back = s => s.replace(/"(\d+)"/g, (_, i) => quotes[i]);
  let sent = safe.split(/(?<=\.)\s+|\n+/).map(s => back(s).trim()).filter(Boolean);
  // sentences that only finish the one before
  sent = sent.reduce((a, s) => { if (a.length && /^(?:it's|they're) still |^(?:it|they) can't be regenerated|^spend this mana only to |^this mana can't be spent to |^until end of turn, you don't lose this mana as steps and phases end/i.test(s)) a[a.length - 1] += ' ' + s; else a.push(s); return a; }, []);
  outer: for (let i = 0; i < sent.length; i++) {
    for (let k = Math.min(sent.length, i + 4); k > i + 1 || k === i + 1; k--) { // several sentences that are one instruction
      const joined = sent.slice(i, k).join(' '), keep = p.targets.length;
      for (const [re, fn] of [...deepJoined, ...JOINED, ...manyJoined]) { const m = joined.match(re), r = m && fn(m, p); if (r) { steps.push(...r); i = k - 1; continue outer; } p.targets.length = keep; }
    }
    const s = sent[i];
    const st = sentence(s.replace(/\.$/, '').replace(/\.(?= )/g, '.'), p, steps);
    if (!st) return null;
    steps.push(...st);
  }
  return { targets: p.targets, steps };
}
function parseModes(src) {
  const [head, ...rest] = src.split(/\n•\s*/);
  const modes = rest.map(t => parseEffect(t.replace(/^[^—.]{1,40} — /, '')));
  let h = head.toLowerCase(), more = {}, q;
  if ((q = h.match(/^choose one that hasn't been chosen( this turn)?\s*—?\s*$/))) { more = { fresh: q[1] ? 'turn' : 'ever' }; h = 'choose one —'; }
  if ((q = head.match(/^choose one\. (?:if (.+?),? you may choose both instead)\.$/i))) { const c = parseCond(q[1]); if (!c) return null; more = { moreIf: c, more: [1, 2] }; h = 'choose one —'; }
  const n = /one or both/.test(h) ? [1, 2] : /one or more/.test(h) ? [1, 99] : /any number/.test(h) ? [0, 99] : /up to (one|two|three)/.test(h) ? [0, toNumber(h.match(/up to (\w+)/)[1])] : /choose two/.test(h) ? [2, 2] : /choose three/.test(h) ? [3, 3] : /^choose one\s*(?:—|-)?\s*$/.test(h.trim()) ? [1, 1] : null;
  return n && modes.every(Boolean) ? { modes, texts: rest.map(t => t.trim()), choose: n, targets: [], ...more } : null;
}
export function sentence(s, p, before) {
  let m;
  s = s.trim();
  if ((m = s.match(/^attach (?:~|it) to (.+)$/i)) && !before.length) { const r = ref(m[1], p); if (r && !isPlayers(r)) return [{ do: 'attach', to: r }]; } // "it" is this card when nothing else has been named yet
  if ((m = s.match(/^(?:it|they|that token|those tokens) ha(?:s|ve) "([^"]+)"$/i)) && before.at(-1)?.do === 'token') { const k = before.at(-1).token, d = k.def; k.def = tokenDef({ ...d, text: [d.text, cap(m[1]).replace(/\bthis (?:token|creature|artifact)\b/gi, '~')].filter(Boolean).join('\n') }); return k.def.abilities.some(a => a.unknown) ? null : []; }
  if ((m = s.match(/^then (.+)$/i))) s = cap(m[1]);
  if ((m = s.match(/^until end of turn, (.+)$/i))) s = `${m[1]} until end of turn`;
  if ((m = s.match(/^at the beginning of (the next end step|your next upkeep|the next turn's upkeep|the end step|your next end step), (.+)$/i)) || (m = s.match(/^(.+?) at the beginning of (the next end step|your next upkeep|the next turn's upkeep|your next end step)$/i))) {
    const [when, what] = /^at the/i.test(s) ? [m[1], m[2]] : [m[2], m[1]];
    const inner = sentence(cap(what), p, before);
    return inner && [{ do: 'delay', at: /upkeep/i.test(when) ? 'upkeep' : 'end', your: /your/i.test(when), steps: inner, text: what }];
  }
  if ((m = s.match(/^exile (.+)$/i)) && false) return null;
  if ((m = s.match(/^(sacrifice (?:it|~)) unless it escaped$/i))) { const inner = sentence(m[1], p, before); return inner && [{ do: 'if', cond: { c: 'escaped', not: true }, steps: inner }]; }
  if ((m = s.match(/^(.+?) unless you (pay|sacrifice|discard|return) (.+)$/i))) { const c = parseCost(`${m[2]} ${m[3]}`.replace(/^pay \{/i, '{')), inner = c && sentence(m[1], p, before); return inner && [{ do: 'special', fn: 'unlessPay', cost: c, steps: inner, text: cap(`${m[2]} ${m[3]}`) }]; }
  if ((m = s.match(/^pay ((?:\{[^}]+\})+)$/i))) return [{ do: 'mayPay', cost: m[1], text: s, then: [] }];
  if ((m = s.match(/^you may pay ((?:\{[^}]+\})+)$/i))) return [{ do: 'mayPay', cost: m[1], text: s, then: [] }];
  if ((m = s.match(/^(?:if|when) you do, (.+)$/i))) {
    const last = before.at(-1); if (!last || !('then' in last)) return null;
    const inner = sentence(cap(m[1]), p, before); if (!inner) return null;
    last.then.push(...inner); return [];
  }
  if ((m = s.match(/^if you don't, (.+)$/i))) {
    const last = before.at(-1)?.do === 'delay' ? before.at(-1).steps.at(-1) : before.at(-1); if (!last || !('then' in last)) return null;
    const inner = sentence(cap(m[1]), p, before); if (!inner) return null;
    (last.otherwise ||= []).push(...inner); return [];
  }
  if ((m = s.match(/^you may (?!choose new|choose a new|play an additional|cast .+ this turn as though)(.+)$/i))) {
    const ifThen = m[1].match(/^(.+?)\. if you do, (.+)$/i);
    const inner = sentence(cap(ifThen ? ifThen[1] : m[1]), p, before);
    if (inner?.length === 1 && inner[0].fn === 'theyPay') return [{ ...inner[0], no: [{ do: 'may', text: s.replace(/ unless .+$/i, ''), steps: inner[0].no, then: [] }] }]; // they decide first
    return inner && [{ do: 'may', text: s, steps: inner, then: [] }];
  }
  if ((m = s.match(/^if ([^,]+), (.+)$/i)) && !/^if you would|instead/i.test(s)) {
    const c = parseCond(m[1]); if (!c) return null;
    const inner = sentence(cap(m[2]), p, before); return inner && [{ do: 'if', cond: c, steps: inner }];
  }
  if ((m = s.match(/^for each opponent, (.+)$/i))) { const keep = p.targets.length, r = forOpponents(m[1], p); if (!r) p.targets.length = keep; return r; }
  const one = clause(s, p); if (one) return one;
  // two instructions in one sentence
  for (const re of [/, then /i, /, and /i, / and /i]) {
    for (const j of positions(s, re)) {
      const keep = p.targets.length, who = p.who;
      const a = clause(s.slice(0, j[0]), p) || (re.source !== ' and ' ? sentence(s.slice(0, j[0]), p, before) : null);
      if (a) {
        const w = s.match(/^(you|target player|target opponent|each player|each opponent|that player|its controller|they|defending player|each other player) /i);
        p.who = w ? (/^target/i.test(w[1]) ? null : w[1]) : null;
        let rest = s.slice(j[1]);
        if (w && /^target/i.test(w[1]) && /^(?:loses?|gains?|discards?|draws?|mills?|sacrifices?) /i.test(rest)) rest = 'that player ' + rest;
        const b = sentence(cap(rest), p, a); p.who = who;
        if (b) return [...a, ...b];
      }
      p.targets.length = keep; p.who = who;
    }
  }
  return null;
}
const positions = (s, re) => [...s.matchAll(new RegExp(re.source, 'gi'))].map(m => [m.index, m.index + m[0].length]);
/** "a creature you control" without "target" is chosen on resolution, and only as the thing a step acts on. */
const oddChoice = steps => steps.some(x => JSON.stringify({ ...x, what: undefined }).includes('"ref":"choose"') || x.what?.ref === 'choose' && !CHOOSES.has(x.do));
const CHOOSES = new Set(['toHand', 'tap', 'untap', 'counters', 'pump', 'exile', 'destroy', 'toLibrary']);
export function clause(s, p) {
  s = s.trim().replace(/\.$/, '').replace(/^you (?=(?:untap|tap|put|create|exile|return|destroy|proliferate|populate|goad|attach|shuffle|look at|reveal|copy|remove|double|amass|counter) )/i, '');
  const keep = p.targets.length;
  for (const [re, fn] of [...CLAUSES, ...CLAUSES2, ...manyClauses, ...deepClauses]) {
    const m = s.match(re); if (!m) continue;
    const r = fn(m, p); if (r && !oddChoice(r)) return r;
    p.targets.length = keep;
  }
  return null;
}

// ---------- trigger conditions ----------

export function subject(s) {
  s = s.trim();
  let m;
  if (/^(?:~|this creature)$/i.test(s)) return { self: true };
  if (/^(?:enchanted|equipped) (?:creature|permanent|land|artifact|planeswalker)$/i.test(s)) return { attached: true };
  if ((m = s.match(/^~ (?:or|and\/or) (?:another |one or more other )(.+)$/i))) { const f = parseFilter('another ' + m[1]); return f && { self: true, filter: f, batch: /one or more/i.test(s) }; }
  if (/^one or more (?!other)/i.test(s)) { const f = parseFilter(s.replace(/^one or more /i, '')); return f && { filter: f, batch: true }; }
  if (/^one or more other /i.test(s)) { const f = parseFilter('other ' + s.replace(/^one or more other /i, '')); return f && { filter: f, batch: true }; }
  if (/^(?:a|an|another|each|any) /i.test(s)) { const f = parseFilter(s.replace(/^(?:each|any) /i, '')); return f && { filter: f }; }
  return null;
}
const who = s => /^you$/i.test(s) ? 'you' : /^(?:an|each) opponent$|^one or more opponents$/i.test(s) ? 'opp' : /^(?:a|each) player$|^one or more players$/i.test(s) ? 'any' : /^another player$/i.test(s) ? 'opp' : null;
const WHO = '(you|an opponent|a player|another player)';
const S = (re, fn) => [re, fn];

const TRIGGERS = [
  S(/^(.+?) enters?(?: the battlefield)?( under your control| under an opponent's control| tapped| untapped)?$/i, m => { const s = subject(m[1]); if (!s) return null; if (/your/i.test(m[2] || '')) s.filter && (s.filter.ctrl = 'you'); if (/opponent/i.test(m[2] || '')) s.filter && (s.filter.ctrl = 'opp'); return { on: ['enters'], s }; }),
  S(/^(.+?) enters or (attacks|dies|leaves the battlefield)$/i, m => { const s = subject(m[1]); return s && { on: ['enters', { attacks: 'attacks', dies: 'dies' }[m[2].toLowerCase()] || 'leaves'], s }; }),
  S(/^(.+?) enters or deals combat damage to a player$/i, m => { const s = subject(m[1]); return s && { any: [{ on: ['enters'], s }, { on: ['damage'], s, combat: true, to: 'player' }] }; }),
  S(/^~ is put into your graveyard from your library$/i, () => ({ on: ['toGraveyard'], self: true, whose: 'you', from: 'library' })),
  S(/^(.+?) is put into (your|an opponent's) graveyard from the battlefield$/i, m => { const s = subject(m[1]); return s && { on: ['dies'], s, grave: /your/i.test(m[2]) ? 'you' : 'opp' }; }),
  S(/^(~ dies) or (another .+? you control) is put into a graveyard from the battlefield$/i, m => { const f = parseFilter(m[2]); return f && { on: ['dies'], s: { self: true, filter: f } }; }),
  S(/^(.+?) (?:dies|die)$|^(.+?) (?:is|are) put into (?:a|your) graveyard from the battlefield$/i, m => { const s = subject(m[1] || m[2]); return s && { on: ['dies'], s }; }),
  S(/^(.+?) dies or is put into exile from the battlefield$/i, m => { const s = subject(m[1]); return s && { on: ['dies', 'exiled'], s }; }),
  S(/^(.+?) leaves? the battlefield(?: without dying)?$/i, m => { const s = subject(m[1]); return s && { on: ['leaves'], s, notDies: /without/i.test(m[0]) }; }),
  S(/^(.+?) attacks?( alone)?$/i, m => { const s = subject(m[1]); return s && { on: ['attacks'], s, alone: !!m[2] }; }),
  S(/^(.+?) attacks? (you|a player|an opponent|one of your opponents|you or a planeswalker you control)$/i, m => { const s = subject(m[1]); return s && { on: ['attacks'], s, defender: /^you/i.test(m[2]) ? 'you' : /opponent/i.test(m[2]) ? 'opp' : 'any' }; }),
  S(/^(.+?) and at least (one|two) other creatures?(?: with greater power)? attack$/i, m => { const s = subject(m[1]); return s && { on: ['attacks'], s, others: toNumber(m[2]), greater: /greater/i.test(m[0]) }; }),
  S(/^you attack(?: with (?:(one|two|three|four|five) or more|a|one or more) (.+))?$/i, m => { const f = m[2] ? parseFilter(m[2]) : null; return m[2] && !f ? null : { on: ['youAttack'], who: 'you', n: m[1] ? toNumber(m[1]) : 1, filter: f }; }),
  S(/^(.+?) attacks? or blocks?$/i, m => { const s = subject(m[1]); return s && { on: ['attacks', 'blocks'], s }; }),
  S(/^(.+?) attacks or becomes? blocked$/i, m => { const s = subject(m[1]); return s && { on: ['attacks', 'becomesBlocked'], s }; }),
  S(/^(.+?) attacks( a player)? and isn't blocked$/i, m => { const s = subject(m[1]); return s && { on: ['unblocked'], s, player: !!m[2] }; }),
  S(/^(.+?) blocks(?: (?:a|one or more) (?:creature|creatures))?$/i, m => { const s = subject(m[1]); return s && { on: ['blocks'], s, each: /creature$/i.test(m[0]) }; }),
  S(/^(.+?) blocks (~)$/i, m => { const s = subject(m[1]); return s && { on: ['blocks'], s, blocked: 'self' }; }),
  S(/^(.+?) becomes? blocked(?: by (a creature))?$/i, m => { const s = subject(m[1]); return s && { on: ['becomesBlocked'], s, each: !!m[2] }; }),
  S(/^(.+?) blocks or becomes blocked(?: by (?:a|one or more) creatures?)?$/i, m => { const s = subject(m[1]); return s && { on: ['blocks', 'becomesBlocked'], s, each: /by a/i.test(m[0]) }; }),
  S(/^(.+?) deals? (combat )?damage(?: to (a player|an opponent|a creature|one or more players|one or more opponents|you|one of your opponents|any target|a player or planeswalker|a player or battle))?$/i, m => { const s = subject(m[1]); if (!s) return null; const t = m[3] || ''; return { on: ['damage'], s, combat: !!m[2], to: /creature/i.test(t) ? 'creature' : /^you$/i.test(t) ? 'you' : /opponent/i.test(t) ? 'opp' : /player/i.test(t) ? 'player' : 'any' }; }),
  S(/^(.+?) (?:is|are) dealt (combat )?damage$/i, m => { if (who(m[1]) || /^you're$/i.test(m[1])) return { on: ['damagedPlayer'], who: who(m[1]), combat: !!m[2] }; const s = subject(m[1]); return s && { on: ['damaged'], s, combat: !!m[2] }; }),
  S(/^you're dealt (combat )?damage$/i, m => ({ on: ['damagedPlayer'], who: 'you', combat: !!m[1] })),
  S(/^a creature dealt damage by (~|equipped creature|enchanted creature) this turn dies$/i, m => ({ on: ['dies'], s: { filter: parseFilter('creature') }, damagedBy: m[1] === '~' ? 'self' : 'attached' })),
  S(/^you cast this spell$|^you cast ~$/i, () => ({ on: ['cast'], who: 'you', self: true })),
  S(new RegExp(`^${WHO} casts? (?:or cop(?:y|ies) )?(?:their|your|his or her) (first|second|third|fourth) (.*?)spell (?:(?:each|this) turn|(during each opponent's turn))$`, 'i'), m => { const f = parseFilter((m[3] || '') + 'spell'); return f && { on: ['cast'], who: who(m[1]), filter: f, nth: { first: 1, second: 2, third: 3, fourth: 4 }[m[2].toLowerCase()], during: m[4] ? 'notYours' : undefined }; }),
  S(new RegExp(`^${WHO} casts? (.+?) from (?:anywhere other than (?:your|their) hand|(exile|your graveyard|a graveyard))$`, 'i'), m => { const f = parseFilter(m[2]); return f?.spell ? { on: ['cast'], who: who(m[1]), filter: f, from: m[3] ? (/exile/i.test(m[3]) ? 'exile' : 'graveyard') : 'notHand' } : null; }),
  S(new RegExp(`^${WHO} casts? (.+?) that targets (?:only )?(~|a creature you control|a creature|a permanent you control|you|enchanted creature)$`, 'i'), m => { const f = parseFilter(m[2]); const t = subject(m[3]); return f?.spell && (t || /^you$/i.test(m[3])) ? { on: ['cast'], who: who(m[1]), filter: f, targets: t || { you: true } } : null; }),
  S(new RegExp(`^${WHO} casts? (.+?)( during your turn| during an opponent's turn| during combat)?$`, 'i'), m => { const f = parseFilter(m[2].replace(/^one or more /i, '')); return f?.spell ? { on: ['cast'], who: who(m[1]), filter: f, during: m[3] ? (/your/i.test(m[3]) ? 'yours' : /opponent/i.test(m[3]) ? 'notYours' : 'combat') : null } : null; }),
  S(new RegExp(`^${WHO} casts? or cop(?:y|ies) (.+)$`, 'i'), m => { const f = parseFilter(m[2]); return f?.spell ? { on: ['cast', 'copied'], who: who(m[1]), filter: f } : null; }),
  S(/^(.+?) becomes? (tapped|untapped)$/i, m => { const s = subject(m[1]); return s && { on: [m[2].toLowerCase()], s }; }),
  S(new RegExp(`^${WHO} taps? (.+?) for mana$|^(.+?) is tapped for mana$`, 'i'), m => { const s = m[3] ? subject(m[3]) : m[2] === '~' ? { self: true } : { filter: parseFilter(m[2]) }; return s && (s.filter || s.attached || s.self) ? { on: ['tappedForMana'], s, who: m[1] ? who(m[1]) : 'any', mana: true } : null; }),
  S(/^(.+?) becomes? the target of (a|an) (spell or ability|spell|ability|activated or triggered ability|aura spell)(?: (an opponent controls|you control))?(?: for the first time each turn)?$/i, m => { const s = subject(m[1]); return s && { on: ['targeted'], s, by: /^spell$/i.test(m[3]) ? 'spell' : /spell or ability/i.test(m[3]) ? 'any' : /ability/i.test(m[3]) ? 'ability' : 'aura', ctrl: m[4] ? (/opponent/i.test(m[4]) ? 'opp' : 'you') : null, first: /first time/i.test(m[0]) }; }),
  S(new RegExp(`^${WHO} gains? life(?: for the first time each turn)?$`, 'i'), m => ({ on: ['gainLife'], who: who(m[1]), first: /first/i.test(m[0]) })),
  S(new RegExp(`^${WHO} loses? life(?: during (your|their) turn)?(?: for the first time each turn)?$`, 'i'), m => ({ on: ['loseLife'], who: who(m[1]), during: m[2] ? 'yours' : null, first: /first/i.test(m[0]) })),
  S(new RegExp(`^${WHO} draws? (?:their|your) (first|second|third) card (?:each|in a) turn$`, 'i'), m => ({ on: ['draw'], who: who(m[1]), nth: { first: 1, second: 2, third: 3 }[m[2].toLowerCase()] })),
  S(new RegExp(`^${WHO} draws? a card(?:, except .+| except .+)?$`, 'i'), m => /except/i.test(m[0]) && !/except the first (?:card|one) (?:you|they) draw in each of (?:your|their) draw steps/i.test(m[0]) ? null : { on: ['draw'], who: who(m[1]), notFirstInDrawStep: /except/i.test(m[0]) }),
  S(new RegExp(`^${WHO} discards? (a card|one or more cards|(?:a|an) .+? card)$`, 'i'), m => { const any = /^(?:a card|one or more cards)$/i.test(m[2]), f = any ? null : parseFilter(m[2]); return any || f ? { on: ['discard'], who: who(m[1]), filter: f, batch: /one or more/i.test(m[2]) } : null; }),
  S(/^you discard ~$/i, () => ({ on: ['discard'], who: 'you', self: true })),
  S(new RegExp(`^${WHO} cycles? or discards? (a|another) card$`, 'i'), m => ({ on: ['discard'], who: who(m[1]) })),
  S(new RegExp(`^${WHO} cycles? (~|a card|another card|this card)$`, 'i'), m => ({ on: ['cycle'], who: who(m[1]), self: /~|this/i.test(m[2]) })),
  S(new RegExp(`^${WHO} sacrifices? (.+)$`, 'i'), m => { const s = subject(m[2]); return s && { on: ['sacrifice'], who: who(m[1]), s }; }),
  S(/^one or more (\S+) counters are put on (.+)$|^you put one or more (\S+) counters on (.+)$/i, m => { const s = subject(m[2] || m[4]); return s && { on: ['countersPut'], s, kind: (m[1] || m[3]).toLowerCase(), byYou: !!m[4] }; }),
  S(/^an? (\S+) counter is put on (.+)$/i, m => { const s = subject(m[2]); return s && { on: ['countersPut'], s, kind: m[1].toLowerCase(), eachOne: true }; }),
  S(/^one or more (.*?)cards? (?:is |are )?put into (your|a|an opponent's) graveyard from (anywhere|your library|anywhere other than the battlefield)$/i, m => { const f = m[1].trim() ? parseFilter(m[1] + 'card') : null; return m[1].trim() && !f ? null : { on: ['toGraveyard'], filter: f, batch: true, whose: /your/i.test(m[2]) ? 'you' : /opp/i.test(m[2]) ? 'opp' : 'any', from: /library/i.test(m[3]) ? 'library' : /other/i.test(m[3]) ? 'notBattlefield' : 'any' }; }),
  S(/^(?:a|an) (.*?)card is put into (your|a|an opponent's) graveyard from (anywhere|your library|anywhere other than the battlefield)$/i, m => { const f = m[1].trim() ? parseFilter(m[1] + 'card') : null; return m[1].trim() && !f ? null : { on: ['toGraveyard'], filter: f, whose: /your/i.test(m[2]) ? 'you' : /opp/i.test(m[2]) ? 'opp' : 'any', from: /library/i.test(m[3]) ? 'library' : /other/i.test(m[3]) ? 'notBattlefield' : 'any' }; }),
  S(/^one or more (.*?)cards? leaves? your graveyard$/i, m => { const f = m[1].trim() ? parseFilter(m[1] + 'card') : null; return m[1].trim() && !f ? null : { on: ['leftGraveyard'], filter: f, batch: true, whose: 'you' }; }),
  S(/^~ is put into a graveyard from anywhere$/i, () => ({ on: ['toGraveyard'], self: true, whose: 'any', from: 'any' })),
  S(/^you (scry|surveil|proliferate|investigate)$/i, m => ({ on: [m[1].toLowerCase()], who: 'you' })),
  S(/^you scry or surveil$/i, () => ({ on: ['scry', 'surveil'], who: 'you' })),
  S(/^you play a land$|^a player plays a land$|^an opponent plays a land$/i, m => ({ on: ['playLand'], who: /^you/i.test(m[0]) ? 'you' : /opponent/i.test(m[0]) ? 'opp' : 'any' })),
  S(/^you create (?:one or more|a) (.*?)tokens?$/i, m => { const f = parseFilter(m[1] + 'token'); return f && { on: ['tokenMade'], who: 'you', filter: f, batch: /one or more/i.test(m[0]) }; }),
  S(new RegExp(`^${WHO} search(?:es)? (?:their|your) library$`, 'i'), m => ({ on: ['search'], who: who(m[1]) })),
  S(new RegExp(`^${WHO} shuffles? (?:their|your) library$`, 'i'), m => ({ on: ['shuffle'], who: who(m[1]) })),
  S(/^(.+?) transforms into ~$|^(.+?) transforms$/i, m => ({ on: ['transforms'], s: { self: true } })),
  S(/^you unlock this door$/i, () => ({ on: ['unlock'], self: true })),
  S(/^(.+?) is turned face up$/i, m => { const s = subject(m[1]); return s && { on: ['faceUp'], s }; }),
  S(new RegExp(`^${WHO} activates? an ability(?: of (.+?))?(?: that isn't a mana ability|, if it isn't a mana ability)?$`, 'i'), m => { const s = m[2] ? subject(m[2]) : null; return m[2] && !s ? null : { on: ['activate'], who: who(m[1]), s }; }),
  S(/^(?:a creature you control|~) explores$/i, m => ({ on: ['explores'], s: subject(m[0].replace(/ explores$/i, '')) })),
  S(/^you become the monarch$/i, () => ({ on: ['monarch'], who: 'you' })),
  S(/^you commit a crime$/i, () => ({ on: ['crime'], who: 'you' })),
  S(/^another player loses the game$|^a player loses the game$|^an opponent loses the game$/i, m => ({ on: ['playerLost'], who: /a player/i.test(m[0]) ? 'any' : 'opp' })),
  // state triggers (603.8)
  S(/^you control no (.+)$/i, m => { const f = parseFilter(m[1]); return f && { state: { c: 'count', filter: withYou(f), op: '<=', n: 0 } }; }),
  S(/^~ has no (\S+) counters on it$/i, m => ({ state: { c: 'noCounter', kind: m[1].toLowerCase() } })),
  S(/^you have no cards in hand$/i, () => ({ state: { c: 'hand', op: '<=', n: 0 } })),
  S(/^there are no (.+) on the battlefield$/i, m => { const f = parseFilter(m[1]); return f && { state: { c: 'count', filter: f, op: '<=', n: 0 } }; }),
];
const STEPS = { upkeep: 'upkeep', 'draw step': 'draw', 'end step': 'end', 'precombat main phase': 'main1', 'first main phase': 'main1', 'main phase': 'main1', 'second main phase': 'main2', 'postcombat main phase': 'main2' };

function atTrigger(s) {
  let m;
  if ((m = s.match(/^the beginning of (your|each|each player's|each opponent's|each other player's|the|enchanted player's|that player's) (upkeep|draw step|end step|precombat main phase|first main phase|second main phase|postcombat main phase|main phase)$/i)))
    return { step: STEPS[m[2].toLowerCase()], whose: /^your$/i.test(m[1]) ? 'you' : /opponent|other/i.test(m[1]) ? 'opp' : /enchanted|that/i.test(m[1]) ? null : 'any' };
  if (/^the beginning of combat on your turn$/i.test(s)) return { step: 'beginCombat', whose: 'you' };
  if (/^the beginning of (?:each )?combat(?: on each player's turn)?$/i.test(s)) return { step: 'beginCombat', whose: 'any' };
  if (/^the beginning of combat on each opponent's turn$/i.test(s)) return { step: 'beginCombat', whose: 'opp' };
  if (/^(?:the )?end of combat$/i.test(s)) return { step: 'endCombat', whose: 'any' };
  if (/^the beginning of (?:the|each of your) (?:upkeep|end step)s? of enchanted (?:creature|permanent|land|artifact)'s controller$/i.test(s) || /^the beginning of the (upkeep|end step) of enchanted \w+'s controller$/i.test(s)) return { step: /upkeep/i.test(s) ? 'upkeep' : 'end', whose: 'attachedController' };
  if (/^the beginning of each of your main phases$/i.test(s)) return { step: 'main', whose: 'you' };
  return null;
}
/** The part between "whenever" and the comma -> trigger, or null */
export function parseTrigger(word, cond) {
  let c = cond.trim(), once = false;
  if (/^at$/i.test(word)) { const t = atTrigger(c) || moreStep(c); return t && t.whose ? { on: ['step'], ...t } : null; }
  for (const [re, fn] of [...deepTriggers, ...TRIGGERS, ...TRIGGERS2]) { const m = c.match(re); if (m) { const t = fn(m); if (t) return t; } }
  // "Whenever A or whenever B"
  const two = c.split(/ (?:and|or) (?:when|whenever) /i);
  if (two.length === 2) { const a = parseTrigger(word, two[0]), b = parseTrigger(word, two[1]); if (a && b) return { any: [a, b] }; }
  return null;
}

// ---------- costs of activated abilities ----------

export function parseCost(s) {
  const c = {};
  for (const raw of s.split(/,\s*(?![^{]*\})/)) {
    const t = raw.trim().replace(/^and /i, ''); let m;
    if (!t) continue;
    if (/^(?:\{[^}]+\})+$/.test(t)) {
      for (const y of symbols(t)) { if (y === 'T') c.tap = true; else if (y === 'Q') c.untap = true; else if (y === 'E') c.energy = (c.energy || 0) + 1; else c.mana = (c.mana || '') + `{${y}}`; }
    } else if ((m = t.match(/^([+−–-])?(\d+|X)$/))) { if (m[2] === 'X') c.loyaltyX = m[1] === '+' ? 1 : -1; else c.loyalty = (m[1] && m[1] !== '+' ? -1 : 1) * m[2]; }
    else if (/^sacrifice ~$/i.test(t)) c.sacSelf = true;
    else if ((m = t.match(/^remove all (\S+) counters from ~$/i))) c.removeAll = m[1].toLowerCase();
    else if ((m = t.match(/^exile an? (.+ you control)$/i))) { const f = parseFilter(m[1]); if (!f || f.card || f.spell) return null; c.exilePerm = f; }
    else if ((m = t.match(/^sacrifice (\w+) (.+)$/i)) && toNumber(m[1]) != null) { const f = parseFilter((/^another$/i.test(m[1]) ? 'another ' : '') + m[2]); if (!f) return null; (c.sac ||= []).push({ n: toNumber(m[1]), filter: f, text: t }); }
    else if ((m = t.match(/^sacrifice another (.+)$/i))) { const f = parseFilter('another ' + m[1]); if (!f) return null; (c.sac ||= []).push({ n: 1, filter: f, text: t }); }
    else if ((m = t.match(/^pay (\d+|X) life$/i))) c.life = m[1] === 'X' ? 'x' : +m[1];
    else if (/^pay half your life, rounded up$/i.test(t)) c.life = 'half';
    else if (/^discard (?:this card|~)$/i.test(t)) c.discardSelf = true;
    else if (/^discard your hand$/i.test(t)) c.discardHand = true;
    else if ((m = t.match(/^discard (\w+) (.*?)cards?$/i)) && toNumber(m[1]) != null) { const f = m[2].trim() ? parseFilter(m[2] + 'card') : null; if (m[2].trim() && !f) return null; c.discard = { n: toNumber(m[1]), filter: f }; }
    else if ((m = t.match(/^remove (\w+|x) (\S+) counters? from ~$/i)) && (toNumber(m[1]) != null || /^x$/i.test(m[1]))) c.removeCounters = { n: /^x$/i.test(m[1]) ? 'x' : toNumber(m[1]), kind: m[2].toLowerCase() };
    else if ((m = t.match(/^put (\w+) (\S+) counters? on ~$/i)) && toNumber(m[1]) != null) c.putCounters = { n: toNumber(m[1]), kind: m[2].toLowerCase() };
    else if ((m = t.match(/^tap (\w+) (untapped .+)$/i)) && toNumber(m[1]) != null) { const f = parseFilter(m[2]); if (!f) return null; c.tapOther = { n: toNumber(m[1]), filter: f }; }
    else if ((m = t.match(/^tap another (untapped .+)$/i))) { const f = parseFilter('another ' + m[1]); if (!f) return null; c.tapOther = { n: 1, filter: f }; }
    else if (/^exile ~ from your graveyard$/i.test(t)) c.exileSelfGrave = true;
    else if ((m = t.match(/^exile (\w+) (.+? )?cards? from your hand$/i)) && toNumber(m[1]) != null) { const f = m[2] ? parseFilter(m[2] + 'card') : null; if (m[2] && !f) return null; c.exileHand = { n: toNumber(m[1]), filter: f }; }
    else if ((m = t.match(/^return (\w+) (.+?) to (?:its|their) owner's hand$/i)) && toNumber(m[1]) != null) { const f = parseFilter((/^another$/i.test(m[1]) ? 'another ' : '') + m[2]); if (!f || f.card) return null; c.returnOther = { n: toNumber(m[1]), filter: f }; }
    else if (/^exile ~ from your hand$/i.test(t)) c.exileSelfHand = true;
    else if ((m = t.match(/^pay life equal to (.+)$/i))) { const n = bigAmount(m[1]); if (n == null || n.x || n.event) return null; c.lifeNum = n; }
    else if (/^exile ~$/i.test(t)) c.exileSelf = true;
    else if (/^return ~ to its owner's hand$/i.test(t)) c.returnSelf = true;
    else if ((m = t.match(/^exile (\w+) (.*?)cards? from your graveyard$/i)) && toNumber(m[1]) != null) { const f = m[2].trim() ? parseFilter(m[2] + 'card') : null; if (m[2].trim() && !f) return null; c.exileGrave = { n: toNumber(m[1]), filter: f }; }
    else if ((m = t.match(/^mill (\w+) cards?$/i)) && toNumber(m[1]) != null) c.mill = toNumber(m[1]);
    else return null;
  }
  return c;
}

// ---------- static abilities ----------

const PTs = '([+-]\\d+)/([+-]\\d+)';
export function affected(s) {
  s = s.trim();
  if (/^~$/.test(s)) return 'self';
  if (/^(?:enchanted|equipped) (?:creature|permanent|land|artifact|planeswalker)$/i.test(s)) return 'attached';
  const f = parseFilter(s); return f && !f.spell && !f.card ? f : null;
}
const plus = v => ({ layer: '7c', p: v[0], t: v[1] });
const RULES = ["can't be blocked", "can't block", "can't attack", "can't attack or block", "doesn't untap during your untap step", "doesn't untap during its controller's untap step", "don't untap during their controllers' untap steps", "attacks each combat if able", "attack each combat if able", "can't be countered", "can't be the target of spells or abilities your opponents control", "can block an additional creature each combat", "can block any number of creatures", "can attack as though it didn't have defender", "can attack as though they didn't have defender", "must be blocked if able", "can't be sacrificed", "can't be regenerated"];
const RULE_RE = RULES.map(r => r.replace(/'/g, "['’]")).sort((a, b) => b.length - a.length).join('|');

const STATICS = [
  S(new RegExp(`^(.+?) gets? ${PTs} for each (.+)$`, 'i'), m => { const a = affected(m[1]), n = forEach(m[4]); return a && n && { affects: a, mods: [{ layer: '7c', p: { times: +m[2], of: n }, t: { times: +m[3], of: n } }] }; }),
  S(/^(.+?) (?:each )?gets? ([+-])x\/([+-])x, where x is (.+)$/i, m => { const f = m[1].match(/^~ and ((?:enchanted|equipped) creature)$/i), n = bigAmount(m[4]); if (n == null) return null; const v = q => q === '-' ? { minus: n } : n, mods = [{ layer: '7c', p: v(m[2]), t: v(m[3]) }]; if (f) return [{ affects: 'self', mods }, { affects: 'attached', mods }]; const a = affected(m[1]); return a && { affects: a, mods }; }),
  S(new RegExp(`^(.+?) gets? ${PTs}(?:,? and (?:has|have) (.+))?$`, 'i'), m => { const a = affected(m[1]); if (!a) return null; const mods = [plus([+m[2], +m[3]])]; if (m[4]) { const g = grants(m[4]); if (!g) return null; mods.push(...g); } return { affects: a, mods }; }),
  S(/^(.+?) (?:has|have) (.+)$/i, m => { const a = affected(m[1]); if (!a) return null; if (/^base power and toughness (\d+)\/(\d+)$/i.test(m[2])) { const q = m[2].match(/(\d+)\/(\d+)/); return { affects: a, mods: [{ layer: '7b', p: +q[1], t: +q[2] }] }; } const g = grants(m[2]); return g && { affects: a, mods: g }; }),
  S(/^(.+?) loses? all abilities(?: and (?:has|have) base power and toughness (\d+)\/(\d+))?$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 6, loseAll: true }, ...(m[2] ? [{ layer: '7b', p: +m[2], t: +m[3] }] : [])] }; }),
  S(/^~'s power and toughness are each equal to (.+)$/i, m => { const n = bigAmount(m[1]); return n != null && { affects: 'self', cda: true, mods: [{ layer: '7a', p: n, t: n }] }; }),
  S(/^~'s power is equal to (.+?) and its toughness is equal to that number plus (\d+)$/i, m => { const n = bigAmount(m[1]); return n != null && { affects: 'self', cda: true, mods: [{ layer: '7a', p: n, t: { plus: +m[2], of: n } }] }; }),
  S(/^~'s power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1$/i, () => ({ affects: 'self', cda: true, mods: [{ layer: '7a', p: { typesInGraves: true }, t: { plus: 1, of: { typesInGraves: true } } }] })),
  S(/^~'s power is equal to (.+)$/i, m => { const n = bigAmount(m[1]); return n != null && { affects: 'self', cda: true, mods: [{ layer: '7a', p: n }] }; }),
  S(/^(.+?) (?:are|is) (Plains|Islands?|Swamps?|Mountains?|Forests?|an? (?:Plains|Island|Swamp|Mountain|Forest))( in addition to (?:its|their) other(?: land)? types)?$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 4, [m[3] ? 'addSubs' : 'landType']: m[3] ? [singular(m[2].replace(/^an? /i, ''))] : singular(m[2].replace(/^an? /i, '')) }] }; }),
  S(/^(.+?) (?:are|is) every basic land type(?: in addition to (?:its|their) other(?: land)? types)?$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 4, addSubs: Object.keys(BASIC_MANA) }] }; }),
  S(/^each other non-Aura enchantment is a creature in addition to its other types and has base power and base toughness each equal to its mana value$/i, () => ({ affects: parseFilter('other non-Aura enchantment'), mods: [{ layer: 4, addTypes: ['creature'] }, { layer: '7b', mvPT: true }] })),
  S(/^each noncreature artifact is an artifact creature with power and toughness each equal to its mana value$/i, () => ({ affects: parseFilter('noncreature artifact'), mods: [{ layer: 4, addTypes: ['creature'] }, { layer: '7b', mvPT: true }] })),
  S(/^(.+?) (?:are|is) (\d+)\/(\d+) (?:(white|blue|black|red|green) )?((?:[A-Z][a-z]+ )*)creatures?(?: with (.+?))? (?:that are still lands|in addition to their other types)$/i, m => { const a = affected(m[1]), k = m[6] ? grants(m[6]) : []; return a && k && { affects: a, mods: [{ layer: 4, addTypes: ['creature'], addSubs: m[5].trim().split(' ').filter(Boolean) }, ...(m[4] ? [{ layer: 5, colors: [COLOR_NAMES[m[4].toLowerCase()]] }] : []), ...k, { layer: '7b', p: +m[2], t: +m[3] }] }; }),
  S(/^(.+?) (?:are|is) (artifacts?|enchantments?|creatures?|[A-Z][a-z]+s?) in addition to (?:its|their) other(?: creature)? types$/i, m => { const a = affected(m[1]), w = singular(m[2].replace(/^an? /, '')); return a && { affects: a, mods: [{ layer: 4, [TYPES.includes(w.toLowerCase()) ? 'addTypes' : 'addSubs']: [TYPES.includes(w.toLowerCase()) ? w.toLowerCase() : w] }] }; }),
  S(/^(.+?) (?:are|is) (white|blue|black|red|green|colorless|all colors)( in addition to (?:its|their) other colors)?$/i, m => { const a = affected(m[1]), c = /all/i.test(m[2]) ? ['W', 'U', 'B', 'R', 'G'] : /colorless/i.test(m[2]) ? [] : [COLOR_NAMES[m[2].toLowerCase()]]; return a && { affects: a, mods: [{ layer: 5, [m[3] ? 'addColors' : 'colors']: c }] }; }),
  S(/^each creature you control is the chosen type in addition to its other types$/i, () => ({ affects: parseFilter('creature you control'), mods: [{ layer: 4, addChosenSub: true }] })),
  S(/^all Forests and all Saprolings are 1\/1 green Saproling creatures and Forest lands in addition to their other types$/i, () => ({ affects: parseFilter('Forest or Saproling'), mods: [{ layer: 4, addTypes: ['creature', 'land'], addSubs: ['Saproling', 'Forest'] }, { layer: 5, colors: ['G'] }, { layer: '7b', p: 1, t: 1 }] })),
  S(/^you control enchanted (?:creature|permanent|land|artifact|planeswalker)$/i, () => ({ affects: 'attached', mods: [{ layer: 2, control: 'you' }] })),
  S(/^cards in graveyards lose all abilities$/i, () => ({ zones: 'graveyard', mods: [{ layer: 6, loseAll: true }] })),
  S(/^all cards that aren't on the battlefield, spells, and permanents are (colorless|the chosen color in addition to their other colors)$/i, m => ({ zones: 'all', affects: parseFilter('permanent'), mods: [{ layer: 5, ...(/less/i.test(m[1]) ? { colors: [] } : { addChosenColor: true }) }] })),
  S(/^activated abilities of (.+?) can't be activated( unless they're mana abilities)?$/i, m => { const f = parseFilter(m[1]); return f && { affects: f, mods: [{ layer: 6, rule: m[2] ? 'no abilities but mana' : 'no abilities' }] }; }),
  S(/^creatures with power greater than the number of cards in your hand can't attack$/i, () => ({ affects: parseFilter('creature'), mods: [{ layer: 6, rule: 'attacks only up to hand' }] })),
  S(/^~ can only attack alone$/i, () => ({ affects: 'self', mods: [{ layer: 6, rule: 'only attacks alone' }] })),
  S(/^(.+?) can't have (.+?) counters put on them$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 6, rule: 'no counters', by: m[2].toLowerCase() }] }; }),
  S(/^counters can't be put on (.+)$/i, m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 6, rule: 'no counters', by: '*' }] }; }),
  S(new RegExp(`^(.+?) loses? (${KW_LIST})$`, 'i'), m => { const a = affected(m[1]); return a && { affects: a, mods: [{ layer: 6, lose: m[2].toLowerCase() }] }; }),
  S(/^switch each creature's power and toughness$/i, () => ({ affects: parseFilter('creature'), mods: [{ layer: '7d', switch: true }] })),
  S(new RegExp(`^(.+?) (${RULE_RE})(?: except by (.+))?$`, 'i'), m => { const a = affected(m[1]); if (!a) return null; let ex = null; if (m[3]) { ex = parseFilter(m[3]) || (/two or more creatures/i.test(m[3]) ? 'two' : null); if (!ex) return null; } return { affects: a, mods: [{ layer: 6, rule: m[2].toLowerCase().replace(/’/g, "'"), except: ex }] }; }),
  S(/^(.+?) can't be blocked by (.+)$/i, m => { const a = affected(m[1]); const f = /more than one creature/i.test(m[2]) ? 'one' : parseFilter(m[2]); return a && f && { affects: a, mods: [{ layer: 6, rule: "can't be blocked by", by: f }] }; }),
  S(/^~ can block only creatures with flying$/i, () => ({ affects: 'self', mods: [{ layer: 6, rule: 'blocks only flying' }] })),
];
export function grants(s) {
  const quoted = []; const rest = s.replace(/"([^"]+)"/g, (_, q) => { quoted.push(q); return '"'; }).replace(/,? and "$/, '').replace(/^"$/, '').trim();
  const mods = [];
  if (rest) { if (rest.includes('"')) return null; const k = allKw(rest); if (!k) return null; for (const x of k) mods.push({ layer: 6, add: keyword(x) }); }
  for (const q of quoted) { const ab = parseText(cap(q).replace(/\bthis (?:creature|permanent|land|artifact|token|enchantment)\b/gi, '~'), { types: ['creature'], subtypes: [] }); if (ab.some(a => a.unknown)) return null; mods.push(...ab.map(a => ({ layer: 6, add: a }))); }
  return mods.length ? mods : null;
}
export const keyword = k => ({ kind: 'keyword', k: k.toLowerCase(), text: cap(k), ...(/^bands with other /i.test(k) ? { bands: parseFilter(k.slice(17)) } : {}) });

/** Things that change how something enters, or change other events (614). */
const REPLACEMENTS = [
  S(/^~ enters tapped$/i, () => ({ r: 'enters', self: true, tapped: true })),
  S(/^~ enters tapped unless (.+)$/i, m => { const c = parseCond(m[1].replace(/^you control two or (more|fewer) other lands$/i, 'you control two or $1 other lands')); return c && { r: 'enters', self: true, tapped: true, unless: c }; }),
  S(/^if (.+?), ~ enters tapped$/i, m => { const c = parseCond(m[1]); return c && { r: 'enters', self: true, tapped: true, onlyIf: c }; }),
  S(/^as ~ enters, you may pay (\d+) life\. if you don't, it enters tapped$/i, m => ({ r: 'enters', self: true, tapped: true, payLife: +m[1] })),
  S(/^~ enters with (x|\w+) (?:additional )?(\S+) counters? on it(?: for each (.+)| if (.+))?$/i, m => { let a = amount(m[1]); if (a == null) return null; if (m[3]) { const n = forEach(m[3]); if (!n) return null; a = { times: a, of: n }; } const c = m[4] ? parseCond(m[4]) : null; if (m[4] && !c) return null; return { r: 'enters', self: true, counters: { kind: m[2].toLowerCase(), amount: a }, onlyIf: c }; }),
  S(/^~ escapes with (\w+) (\S+) counters? on it$/i, m => ({ r: 'enters', self: true, counters: { kind: m[2].toLowerCase(), amount: toNumber(m[1]) }, onlyIf: { c: 'escaped' } })),
  S(/^~ enters with a number of (\S+) counters on it equal to (.+)$/i, m => { const a = bigAmount(m[2]); return a != null && { r: 'enters', self: true, counters: { kind: m[1].toLowerCase(), amount: a } }; }),
  S(/^(each .+?|.+?) enters? with an additional (\S+) counter on (?:it|them)(?: for each (.+))?$/i, m => { const f = parseFilter(m[1]); if (!f) return null; let a = 1; if (m[3]) { a = forEach(m[3]); if (!a) return null; } return { r: 'enters', filter: f, counters: { kind: m[2].toLowerCase(), amount: a } }; }),
  S(/^(.+?) enter(?:s)? tapped$/i, m => { const f = parseFilter(m[1]); return f && { r: 'enters', filter: f, tapped: true }; }),
  S(/^as ~ enters, choose (a color|a creature type|an opponent|a card name|a basic land type)$/i, m => ({ r: 'enters', self: true, choose: m[1].toLowerCase() })),
  S(/^you may have ~ enter(?: the battlefield)? as a copy of any (.+?)(?:, except (.+))?$/i, m => { const f = parseFilter(m[1]); if (!f) return null; let ex = null; if (m[2]) { const q = m[2].match(/^it's an? (artifact|enchantment) in addition to its other types$/i); if (!q) return null; ex = { addTypes: [q[1].toLowerCase()] }; } return { r: 'enters', self: true, copy: f, except: ex }; }),
  S(/^if you would gain life, you gain (twice that much life|that much life plus (\d+)) instead$/i, m => ({ r: 'gainLife', who: 'you', times: m[2] ? 1 : 2, plus: +(m[2] || 0) })),
  S(/^if you would draw a card, draw two cards instead$/i, () => ({ r: 'draw', who: 'you', times: 2 })),
  S(/^if you would draw a card while your library has no cards in it, you win the game instead$/i, () => ({ r: 'draw', who: 'you', emptyWin: true })),
  S(/^if one or more counters would be put on (an? .+?), that many plus one of each of those kinds of counters are put on that permanent instead$/i, m => { const s = subject(m[1]); return s && { r: 'counters', counter: '*', s, plus: 1, times: 1 }; }),
  S(/^if you would get one or more counters, you get that many plus one of each of those kinds of counters instead$/i, () => ({ r: 'counters', player: true, plus: 1, times: 1 })),
  S(/^if you would put one or more counters on a permanent or player, put twice that many of each of those kinds of counters on that permanent or player instead$/i, () => ({ r: 'counters', counter: '*', s: { filter: parseFilter('permanent') }, player: true, by: 'you', plus: 0, times: 2 })),
  S(/^if an opponent would put one or more counters on a permanent or player, they put half that many of each of those kinds of counters on that permanent or player instead, rounded down$/i, () => ({ r: 'counters', counter: '*', s: { filter: parseFilter('permanent') }, player: true, by: 'opp', plus: 0, times: 0.5 })),
  S(/^if a player would draw a card except the first one they draw in each of their draw steps, that player discards a card instead\. if the player discards a card this way, they draw a card\. if the player doesn't discard a card this way, they mill a card$/i, () => ({ r: 'draw', who: 'any', chains: true, notFirst: true })),
  S(/^if an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card$/i, () => ({ r: 'draw', who: 'opp', steal: true, notFirst: true })),
  S(/^if you would draw a card except the first one you draw in each of your draw steps, draw two cards instead$/i, () => ({ r: 'draw', who: 'you', times: 2, notFirst: true })),
  S(/^if an opponent would draw two or more cards, instead you and that player each draw a card$/i, () => ({ r: 'drawMany' })),
  S(/^if you would gain life, draw that many cards instead$/i, () => ({ r: 'gainLife', who: 'you', draw: true, times: 1, plus: 0 })),
  S(/^as ~ enters, you lose life equal to your life total$/i, () => ({ r: 'enters', self: true, loseAllLife: true })),
  S(/^as ~ enters, turn all other nontoken creatures face down$/i, () => ({ r: 'enters', self: true, turnDown: true })),
  S(/^each other creature you control enters with a number of additional (\S+) counters on it equal to ~'s power and as an? ([A-Z]\w+) in addition to its other types$/i, m => ({ r: 'enters', filter: parseFilter('other creature you control'), counters: { kind: m[1].toLowerCase(), amount: { stat: 'power', of: { ref: 'self' } } }, addSub: m[2] })),
  S(/^you may have ~ enter tapped as a copy of any land card in a graveyard, except it's a Cave in addition to its other types$/i, () => ({ r: 'enters', self: true, copy: parseFilter('land card'), grave: true, copyTapped: true, except: { addSubs: ['Cave'] } })),
  S(/^you may have ~ enter as a copy of any creature card in a graveyard$/i, () => ({ r: 'enters', self: true, copy: parseFilter('creature card'), grave: true })),
  S(/^you may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it's legendary in addition to its other types, and it has "(.+)"$/i, m => { const g = grants(`"${m[1]}"`); return g && { r: 'enters', self: true, copy: parseFilter('creature'), except: { sakashima: true, abilities: g.map(x => x.add) } }; }),
  S(/^if one or more (\S+) counters would be put on (a .+?|~), (that many plus one|twice that many)(?: \S+ counters)? are put on (?:it|that creature|that permanent) instead$/i, m => { const s = subject(m[2]); return s && { r: 'counters', counter: m[1].toLowerCase(), s, plus: /plus/i.test(m[3]) ? 1 : 0, times: /twice/i.test(m[3]) ? 2 : 1 }; }),
  S(/^if an effect would put one or more counters on a permanent you control, it puts twice that many of those counters on that permanent instead$/i, () => ({ r: 'counters', counter: '*', s: { filter: parseFilter('permanent you control') }, times: 2, plus: 0, effectOnly: true })),
  S(/^if an effect would create one or more (?:(creature) )?tokens under your control, it creates twice that many of those tokens instead$/i, m => ({ r: 'tokens', who: 'you', times: 2, creature: !!m[1] })),
  S(/^if one or more tokens would be created under your control, twice that many of those tokens are created instead$/i, () => ({ r: 'tokens', who: 'you', times: 2 })),
  S(/^if a card or token would be put into a graveyard from anywhere, exile it instead$|^if a card would be put into a graveyard from anywhere, exile it instead$/i, () => ({ r: 'toGraveyard', whose: 'any', exile: true })),
  S(/^if a card (?:or token )?would be put into an opponent's graveyard from anywhere, exile it instead$/i, () => ({ r: 'toGraveyard', whose: 'opp', exile: true })),
  S(/^if ~ would be put into a graveyard from anywhere, (exile it|reveal ~ and shuffle it into its owner's library) instead$/i, m => ({ r: 'toGraveyard', self: true, exile: /exile/i.test(m[1]), shuffle: /shuffle/i.test(m[1]), everywhere: true })),
  S(/^if (~|a .+?) would die, exile it instead$/i, m => { const s = subject(m[1]); return s && { r: 'dies', s, exile: true }; }),
  S(/^if a (?:(red|white|blue|black|green) )?source you control would deal damage to a permanent or player, it deals (double|that much|triple) (?:that )?damage(?: plus (\d+))? (?:to that permanent or player )?instead$/i, m => ({ r: 'damage', mine: true, color: m[1] ? COLOR_NAMES[m[1].toLowerCase()] : null, times: { double: 2, triple: 3 }[m[2].toLowerCase()] || 1, plus: +(m[3] || 0) })),
  S(/^if a source would deal damage to a permanent or player, it deals double that damage to that permanent or player instead$/i, () => ({ r: 'damage', times: 2, plus: 0 })),
  S(/^prevent all (combat )?damage that would be dealt to ~$/i, m => ({ r: 'damage', toSelf: true, prevent: true, combat: !!m[1] })),
  S(/^prevent all (combat )?damage that would be dealt by ~$/i, m => ({ r: 'damage', bySelf: true, prevent: true, combat: !!m[1] })),
];

const PLAYER_RULES = [
  S(/^you have no maximum hand size$/i, () => ({ q: 'noMaxHand' })),
  S(/^you may play an additional land on each of your turns$/i, () => ({ q: 'extraLand', n: 1 })),
  S(/^you may play two additional lands on each of your turns$/i, () => ({ q: 'extraLand', n: 2 })),
  S(/^(players|your opponents|you|each player) can't gain life$/i, m => ({ q: 'noLifeGain', who: /opp/i.test(m[1]) ? 'opp' : /^you$/i.test(m[1]) ? 'you' : 'any' })),
  S(/^(.*?spells?) (?:you cast |your opponents cast )?costs? \{(\d+)\} (less|more) to cast$/i, m => { const f = parseFilter(m[1].replace(/^(.*) spells$/i, '$1 spell')); return f && { q: 'cost', filter: f, who: /you cast/i.test(m[0]) ? 'you' : /opponents cast/i.test(m[0]) ? 'opp' : 'any', n: (/less/i.test(m[3]) ? -1 : 1) * m[2] }; }),
  S(/^each player can't cast more than one spell each turn$/i, () => ({ q: 'oneSpell', who: 'any' })),
  S(/^each opponent can't cast more than one spell each turn$/i, () => ({ q: 'oneSpell', who: 'opp' })),
  S(/^each player can cast spells only any time they could cast a sorcery$|^your opponents can cast spells only any time they could cast a sorcery$|^each opponent can cast spells only any time they could cast a sorcery$/i, m => ({ q: 'sorcerySpeed', who: /^each player/i.test(m[0]) ? 'any' : 'opp' })),
  S(/^you may cast (.*?spells) as though they had flash$/i, m => { const f = parseFilter(m[1]); return f && { q: 'flash', filter: f }; }),
  S(/^creatures entering don't cause abilities to trigger$/i, () => ({ q: 'noEnterTriggers', filter: parseFilter('creature') })),
  S(/^if a creature attacking causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time$/i, () => ({ q: 'double', on: 'attacks', filter: parseFilter('creature') })),
  S(/^if (.+?) entering causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time$/i, m => { const f = parseFilter(m[1]); return f && { q: 'double', on: 'enters', filter: f }; }),
  S(/^permanents entering don't cause abilities of permanents your opponents control to trigger$/i, () => ({ q: 'noEnterTriggers', foes: true, filter: parseFilter('permanent') })),
  S(/^if a creature dying causes a triggered ability of a permanent you control to trigger, that ability triggers an additional time$/i, () => ({ q: 'double', on: 'dies', filter: parseFilter('creature') })),
  S(/^while you're searching your library, you may cast ~ from your library$/i, () => ({ q: 'castWhileSearching', zone: 'library' })),
  S(/^creature cards in graveyards and libraries can't enter the battlefield$/i, () => ({ q: 'noCreaturesBack', who: 'any' })),
  S(/^players can't cast spells from graveyards or libraries$/i, () => ({ q: 'noCastBack', who: 'any' })),
  S(/^players can't search libraries$|^players can't search their libraries$/i, () => ({ q: 'noSearch', who: 'any' })),
  S(/^you may cast ~ from your graveyard$/i, () => ({ q: 'castFromGrave', zone: 'graveyard' })),
  S(/^damage can't be prevented$/i, () => ({ q: 'noPrevent' })),
  S(/^skip your draw step$/i, () => ({ q: 'skipDraw', who: 'you' })),
  S(/^play with the top card of your library revealed$/i, () => ({ q: 'topRevealed', who: 'you' })),
  S(/^you may play lands from your graveyard$/i, () => ({ q: 'landsFromGrave' })),
  S(/^the "legend rule" doesn't apply to (?:permanents you control|~)$/i, () => ({ q: 'noLegendRule' })),
  S(/^you can't lose the game and your opponents can't win the game$/i, () => [{ q: 'cantLose', who: 'you' }, { q: 'cantWin', who: 'opp' }]),
  S(/^you don't lose the game for having 0 or less life$/i, () => ({ q: 'zeroLifeOk', who: 'you' })),
  S(/^as long as you have 0 or less life, all damage is dealt to you as though its source had infect$/i, () => ({ q: 'infectAtZero', who: 'you' })),
  S(/^(you|players|your opponents) can't get (?:(poison|energy) )?counters$/i, m => ({ q: 'noPlayerCounters', who: /^you$/i.test(m[1]) ? 'you' : /opp/i.test(m[1]) ? 'opp' : 'any', kind: m[2] })),
  S(/^as long as ~ is untapped, each spell that would cost less than three mana to cast costs three mana to cast$/i, () => ({ q: 'atLeast3', who: 'any', cond: { c: 'self', filter: parseFilter('untapped permanent') } })),
  S(/^you may cast (.*?spells)(?: from your hand)?( with mana value less than or equal to the number of lands you control)? without paying their mana costs$/i, m => { const f = parseFilter(m[1]); return f && { q: 'free', who: 'you', filter: f, lands: !!m[2] }; }),
  S(/^any player may cast (.*?spells(?: with .+?)?) without paying their mana costs and as though they had flash$/i, m => { const f = spellPhrase(m[1]); return f && { q: 'free', who: 'any', filter: f, flash: true }; }),
  S(/^you can cast spells only during your turn(?: and you can cast no more than two spells each turn)?$/i, m => ({ q: 'spellLimit', who: 'you', yours: true, most: /two/i.test(m[0]) ? 2 : null })),
  S(/^each player can't draw more than one card each turn$/i, () => ({ q: 'drawLimit', who: 'any', most: 1 })),
  S(/^(?:each opponent|your opponents) can't draw more than one card each turn$/i, () => ({ q: 'drawLimit', who: 'opp', most: 1 })),
  S(/^creatures can't attack you(?: or planeswalkers you control)? unless their controller pays \{(\d+)\} for each (?:creature they control that's attacking you|of those creatures)$/i, m => ({ q: 'attackTax', who: 'you', tax: +m[1], walkers: /planeswalkers/i.test(m[0]) })),
  S(/^each nonland card in your graveyard has escape\. the escape cost is equal to the card's mana cost plus exile three other cards from your graveyard$/i, () => ({ q: 'escape', who: 'you', n: 1, exile: 3 })),
  S(/^players may spend mana as though it were mana of any color$/i, () => ({ q: 'anyColor', who: 'any' })),
  S(/^you may spend mana as though it were mana of any color$/i, () => ({ q: 'anyColor', who: 'you' })),
  S(/^if ~ is in your opening hand, you may begin the game with it on the battlefield$/i, () => ({ q: 'openingHand' })),
  S(/^you may choose not to untap ~ during your untap step$/i, () => ({ q: 'mayNotUntap' })),
];

/** "creature spells with mana value 3 or less" */
function spellPhrase(s) { const m = s.match(/^(.*?spells)( with .+)$/i); if (!m) return parseFilter(s); const a = parseFilter(m[1]), b = parseFilter('permanent' + m[2]); return a && b && { ...b, ...a, alts: a.alts }; }
// ---------- the whole card ----------

const ABILITY_WORD = /^(?:[A-Z][A-Za-z'’!?, -]{2,40}) — (?=When|Whenever|At |As |If |You |\{|~ |[A-Z])/;
const KW_LINE = new RegExp(`^${KW_LIST}(?:\\s*[,;]\\s*${KW_LIST})*$`, 'i');
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };

export function normalize(text, def) {
  let t = text.replace(/\([^()]*\)/g, '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"');
  const name = def.name && def.name.replace(/[’‘]/g, "'");
  if (name) {
    t = t.split(name).join('~');
    const short = name.split(',')[0], first = short.split(' ')[0];
    if (short !== name || def.supertypes?.includes('Legendary')) {
      if (short.length > 2) t = t.replace(new RegExp(`(?<![A-Za-z'-])${short.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z-])`, 'g'), '~');
      if (def.supertypes?.includes('Legendary') && first.length > 2 && !/^(?:The|Sir|Lord|Lady|King|Queen|General|Captain|Doctor|Mr|Mrs)$/.test(first) && !def.subtypes?.includes(first)) t = t.replace(new RegExp(`(?<![A-Za-z'-])${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z-])`, 'g'), '~');
    }
  }
  t = t.replace(/\bthis (?:creature|land|artifact|enchantment|permanent|Aura|Equipment|Vehicle|Saga|token|Siege|Spacecraft|Class|Case|planeswalker|Fortification|battle)\b(?! spell)/gi, '~');
  t = t.replace(/(^|[.\n"] ?)this card /gi, '$1~ ').replace(/\bthis card\b(?! from)/g, '~').replace(/this card from your/gi, '~ from your');
  if (def.types?.some(x => x === 'instant' || x === 'sorcery')) t = t.replace(/\bthis spell\b(?! costs| is cast)/g, '~').replace(/When you cast ~/g, 'When you cast this spell');
  return t.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

/** Oracle text -> list of abilities. An ability with `unknown: true` must be done by hand. */
export function parseText(raw, def) {
  const text = normalize(raw || '', def).replace(/(if you have fewer than (\w+) cards in hand, )draw cards equal to the difference/gi, '$1draw cards until you have $2 cards in hand').replace(/^(\{T\}: )(Add \{C\}\.) If (you control [^.]+?), add ((?:\{C\})+) instead\.$/gm, '$1$2 Activate only if it isn\'t true that $3.\n$1Add $4. Activate only if $3.').replace(/(spell)( with mana value \d+ or (?:greater|less))( from your hand)/gi, '$1$3$2'), out = [], isSpell = def.types.includes('instant') || def.types.includes('sorcery');
  // join bullet lists to the line that starts them
  const lines = [];
  let all = text.split('\n').filter(Boolean); const station = readStation(all, def, WITH_COND); if (station) { all = station[0]; out.push(...station[1]); }
  for (const l of all) { if ((l.startsWith('•') || /^\+ \{/.test(l)) && lines.length) lines[lines.length - 1] += '\n' + l; else lines.push(l); }
  const spellLines = []; let level = 0;
  for (let line of lines) {
    let m;
    const shown = line; if (/^spree\n/i.test(line)) { const e = readSpree(line); out.push({ kind: 'spell', text: line, effect: e, effectText: line, unknown: !e || e.bad }); continue; }
    if ((m = line.match(/^((?:I|II|III|IV|V|VI)(?:, (?:I|II|III|IV|V|VI))*) — ([^]+)$/)) && def.subtypes.includes('Saga')) {
      const e = parseEffect(m[2]); out.push({ kind: 'triggered', text: shown, trig: { on: ['chapter'], chapters: m[1].split(', ').map(r => ROMAN[r]) }, effect: e, effectText: m[2], unknown: !e }); continue;
    }
    if (def.subtypes.includes('Class') && (m = line.match(/^((?:\{[^}]+\})+): Level (\d)$/))) { level = +m[2]; out.push({ kind: 'activated', cost: { mana: m[1] }, sorcery: true, cond: { c: 'level', n: level - 1 }, text: shown, effectText: line, effect: { targets: [], steps: [{ do: 'special', fn: 'levelUp', n: level }] } }); continue; }
    if (level) { const before = out.length; const l = parseText(line, { ...def, name: '', subtypes: [] }); for (const a of l) { const c = { c: 'level', n: level, up: true }; if (a.kind === 'playerRule' && !WITH_COND.has(a.q) || a.kind === 'replacement') a.unknown = true; out.push({ ...a, cond: a.cond ? { c: 'and', list: [c, a.cond] } : c }); } if (out.length > before) continue; }
    if (KW_LINE.test(line)) { for (const k of line.split(/\s*[,;]\s*/)) addKeyword(k, out, def); continue; }
    const single = oddKeyword(line, def); if (single) { out.push(...single); continue; }
    if (new RegExp(`^${KW_LIST}$`, 'i').test(line)) { addKeyword(line, out, def); continue; }
    if (ABILITY_WORD.test(line) && !/^[^—]*:/.test(line)) line = line.replace(ABILITY_WORD, '');
    if (line !== shown) { const odd = oddKeyword(line, def); if (odd) { out.push(...odd.map(a => ({ ...a, text: shown }))); continue; } }
    const ab = ability(line, def, isSpell);
    if (ab) { for (const a of [ab].flat()) { a.text = a.text || shown; out.push(a); } continue; }
    if (isSpell) { spellLines.push(line); continue; }
    out.push({ kind: 'static', text: shown, unknown: true });
  }
  if (spellLines.length) {
    const t = spellLines.join('\n'), e = parseEffect(t);
    out.push({ kind: 'spell', text: t, effect: e, effectText: t, unknown: !e });
  }
  return out;
}
/** Keywords the engine knows by name but doesn't carry out yet. */
const NOT_YET = new Set(['decayed', 'affinity', 'provoke', 'soulbond', 'daybound', 'nightbound', 'enlist', 'read ahead', 'landwalk']);
function addKeyword(k, out, def) {
  k = k.trim(); const whole = deepKeyword(cap(k.toLowerCase().replace(/\bx\b/g, 'X')), { subtypes: [], ...def }); if (whole) { out.push(keyword(k), ...whole.map(x => ({ ...x, text: k, from: k.toLowerCase() }))); return; }
  out.push(NOT_YET.has(k.toLowerCase()) ? { ...keyword(k), unknown: true } : keyword(k));
  for (const [re, fn] of EXPAND) { const m = k.match(re); if (m) for (const l of fn(m).split(/\n(?!•)/)) { const a = ability(l, def, false); if (a) out.push(...[a].flat().map(x => ({ ...x, text: k, from: k.toLowerCase() }))); else out.push({ kind: 'static', text: k, unknown: true }); } }
}
/** A keyword that is given to something brings its longer text along: a creature that gains undying really comes back. */
const FULL = new Map();
export function fullKeyword(a) {
  if (a.kind !== 'keyword') return [a];
  if (!FULL.has(a.k)) { const out = []; addKeyword(a.k, out, { types: ['creature'], subtypes: [] }); if (/^protection from/.test(a.k)) out[0] = oddKeyword(a.text, {})?.[0] || out[0]; FULL.set(a.k, out); }
  const [first, ...rest] = FULL.get(a.k); return [{ ...first, ...a }, ...rest];
}
function oddKeyword(line, def) {
  let m;
  const line0 = line.replace(/\.$/, '');
  for (const [re] of EXPAND) if (re.test(line0) && !KEYWORDS.includes(line0.toLowerCase())) { const out = []; addKeyword(line0, out, def); return out; }
  if (/^enchant creature card in a graveyard$/i.test(line0)) return [{ kind: 'enchant', grave: true, filter: parseFilter('creature'), text: line }];
  if ((m = line0.match(/^enchant (.+)$/i))) { const pl = /^(player|opponent)$/i.test(m[1]), f = pl ? null : parseFilter(m[1]); return [{ kind: 'enchant', filter: f, player: pl ? (/opp/i.test(m[1]) ? 'opp' : 'any') : null, text: line, unknown: !f && !pl }]; }
  if ((m = line0.match(/^equip(?: ([A-Z][a-z]+|legendary creature))?(?: |—)((?:\{[^}]+\})+)$/i))) { const f = parseFilter(`${m[1] ? m[1].replace(/ creature/i, '') + ' ' : ''}creature you control`); return f ? [{ kind: 'activated', equip: true, sorcery: true, cost: { mana: m[2] }, text: line, effectText: 'Attach to target creature you control', effect: { targets: [{ min: 1, max: 1, filter: f, zone: 'battlefield', text: 'target creature you control' }], steps: [{ do: 'attach', to: { ref: 'target', i: 0 } }] } }] : null; }
  if ((m = line0.match(/^(kicker|multikicker)(?: |—)((?:\{[^}]+\})+)$/i))) return [{ kind: 'kicker', cost: m[2], multi: /multi/i.test(m[1]), text: line }];
  if ((m = line0.match(/^flashback(?: |—)(.+)$/i))) { const c = parseCost(m[1]); if (!c) return [{ kind: 'flashback', cost: '', text: line, unknown: true }]; const { mana, ...other } = c; return [{ kind: 'flashback', cost: mana || '', other: Object.keys(other).length ? other : null, text: line }]; }
  if ((m = line0.match(/^suspend (\d+)—((?:\{[^}]+\})+)$/i))) return [{ kind: 'suspend', n: +m[1], cost: m[2], text: line }];
  if ((m = line0.match(/^dredge (\d+)$/i))) return [{ kind: 'dredge', n: +m[1], text: line }];
  if ((m = line0.match(/^evoke(?: |—)(.+)$/i))) { const c = parseCost(m[1]); return [{ kind: 'altcost', name: 'evoke', label: 'evoke', flag: 'evoked', cost: c, text: line, unknown: !c }, { ...ability('When ~ enters, if its evoke cost was paid, sacrifice it.', def, false), text: line }]; }
  if ((m = line0.match(/^dash ((?:\{[^}]+\})+)$/i))) return [{ kind: 'altcost', name: 'dash', label: 'dash', flag: 'dashed', cost: { mana: m[1] }, text: line }];
  if ((m = line0.match(/^bestow ((?:\{[^}]+\})+)$/i))) return [{ kind: 'altcost', name: 'bestow', label: 'bestow', cost: { mana: m[1] }, text: line }];
  if ((m = line0.match(/^echo(?: |—)(.+)$/i))) { const c = parseCost(m[1]); return [{ kind: 'triggered', trig: { on: ['step'], step: 'upkeep', whose: 'you' }, cond: { c: 'echoDue' }, effect: { targets: [], steps: [{ do: 'mark', mark: 'echo' }, { do: 'special', fn: 'unlessPay', cost: c, steps: [{ do: 'sacrificeIt', what: { ref: 'self' } }], text: `Pay the echo cost ${m[1]}` }] }, effectText: line, text: line, unknown: !c }]; }
  if ((m = line0.match(/^(?:(basic land|plains|island|swamp|mountain|forest|[A-Z][a-z]+))cycling ((?:\{[^}]+\})+)$/i))) return [{ kind: 'activated', zone: 'hand', cycling: true, cost: { mana: m[2], discardSelf: true }, text: line, effect: { targets: [], steps: [{ do: 'search', filter: parseFilter((/basic/i.test(m[1]) ? 'basic land' : cap(m[1].toLowerCase())) + ' card'), amount: 1, to: 'hand', reveal: true }] } }];
  if ((m = line0.match(/^crew (\d+)$/i))) return [{ kind: 'activated', crew: +m[1], cost: { crew: +m[1] }, text: line, effect: { targets: [], steps: [{ do: 'become', what: { ref: 'self' }, addTypes: ['creature'], keepColor: true, eot: true }] } }];
  if ((m = line0.match(/^(morph|megamorph|disguise)(?: |—)(.+)$/i))) { const c = parseCost(m[2]); return [{ kind: 'morph', how: m[1].toLowerCase(), cost: c, text: line, unknown: !c }]; }
  if ((m = line0.match(/^(disturb|escape|unearth|embalm|eternalize|encore|foretell|plot)(?: |—)(.+)$/i))) {
    const how = m[1].toLowerCase(), c = parseCost(m[2]), act = (steps, own) => [{ kind: 'activated', zone: 'graveyard', sorcery: true, how, cost: c && { ...c, ...own }, text: line, effectText: line, unknown: !c, effect: { targets: [], steps } }];
    if (how === 'disturb' || how === 'escape') return [{ kind: 'altcost', name: how, label: how, from: 'graveyard', flag: how === 'escape' ? 'escaped' : undefined, back: how === 'disturb', cost: c, text: line, unknown: !c }];
    if (how === 'foretell') return [{ kind: 'altcost', name: how, label: 'foretold', from: 'exile', needs: 'foretold', cost: c, text: line, unknown: !c }];
    if (how === 'plot') return [{ kind: 'altcost', name: how, label: 'plotted', from: 'exile', needs: 'plotted', sorcery: true, cost: {}, plot: c, text: line, unknown: !c }];
    if (how === 'unearth') return act([{ do: 'special', fn: 'unearth' }]);
    return act([{ do: 'special', fn: how === 'encore' ? 'encore' : 'embalm', how }], { exileSelfGrave: true });
  }
  if ((m = line0.match(/^devour (\d+)$/i))) return [{ kind: 'replacement', r: 'enters', self: true, devour: +m[1], text: line }];
  if ((m = line0.match(/^you may exert ~ as it attacks\. when you do, (.+)$/i))) { const e = parseEffect(cap(m[1])); return [{ kind: 'exert', effect: e, effectText: m[1], text: line, unknown: !e }]; }
  if (/^(?:fuse|aftermath)$/i.test(line0)) return [{ kind: line0.toLowerCase(), text: line }];
  if ((m = line0.match(/^bands with other (.+)$/i))) { const f = parseFilter(m[1]); return f ? [keyword(line0)] : null; }
  if ((m = line0.match(/^as ~ is turned face up, put (\w+) (\S+) counters? on it$/i)) && toNumber(m[1]) != null) return [{ kind: 'turnUp', counters: { kind: m[2].toLowerCase(), n: toNumber(m[1]) }, text: line }];
  if ((m = line0.match(/^as an additional cost to cast (?:this spell|~), (.+)$/i)) && / or /.test(line0)) { const e = moreKeyword(line, def); if (e) return e; }
  if ((m = line0.match(/^as an additional cost to cast (?:this spell|~), (.+)$/i))) { const c = parseCost(cap(m[1])); return [{ kind: 'addcost', cost: c, text: line, unknown: !c }]; }
  if ((m = line0.match(/^protection from (.+)$/i))) { const f = parseFilter(m[1].replace(/s$/, '')); return f || /^everything$/i.test(m[1]) ? [{ ...keyword(line0), prot: f || 'everything' }] : null; }
  if (/^changeling$/i.test(line0)) return [keyword(line0)];
  if ((m = line0.match(/^(?:choose a background|doctor's companion|friends forever)$/i))) return [{ ...keyword(line0) }];
  if (/^(?:~|this spell) can't be countered$/i.test(line0)) return [{ kind: 'cantCounter', text: line }];
  if ((m = line0.match(/^this spell costs ((?:\{[^}]+\})+) more to cast for each target beyond the first$/i))) return [{ kind: 'strive', cost: m[1], text: line }];
  if ((m = line0.match(/^this spell costs \{(\d+|X)\} less to cast(?: for each (.+)|, where X is (.+)| if (.+))?$/i))) { const a = m[2] ? forEach(m[2]) : m[3] ? bigAmount(m[3]) : 1, c = m[4] ? parseCond(m[4]) : null; return a != null && (!m[4] || c) ? [{ kind: 'selfCost', times: m[1] === 'X' ? 1 : +m[1], amount: a, cond: c, text: line }] : null; }
  return deepKeyword(line, def) || manyKeyword(line) || moreKeyword(line, def);
}
export function ability(line, def, isSpell) {
  let m;
  const bare = line.replace(/\.$/, '');
  // triggered
  if (isSpell && /^At the beginning of (?:your|the) next /.test(line)) return null; // part of what the spell does
  if ((m = line.match(/^(When|Whenever|At) ([^]+)$/i))) {
    const cut = splitTrigger(m[1], m[2]);
    if (cut) {
      let { trig, rest } = cut, cond = null, limit = null, q;
      if ((q = rest.match(/ (?:This ability triggers only once each turn|Do this only once each turn)\.?$/i))) { limit = 1; rest = rest.slice(0, q.index); }
      const whole = SPECIALS.some(([re]) => re.test(rest));
      if (trig.each && trig.s?.self && trig.on.some(x => /lock/.test(x))) rest = rest.replace(/^it /i, '~ '); // "blocks a creature, it gets": the one with the ability, not that creature
      if (!whole && (q = rest.match(/^if ([^,]+), ([^]+)$/i))) { cond = parseCond(q[1]); const e = cond && parseEffect(cap(q[2])); return { kind: 'triggered', zone: cond?.c === 'inGraveyard' ? 'graveyard' : undefined, eminence: cond?.c === 'eminence' || undefined, trig, cond, limit, condText: q[1], effect: e, effectText: q[2], text: line, unknown: !e || !cond }; }
      if (trig.s?.self && /^it deals .*that creature/i.test(rest)) rest = '~' + rest.slice(2); // "it" and "that creature" are two different ones
      if (trig.targets?.self) rest = rest.replace(/ counters? on it\b/i, x => x.slice(0, -2) + '~'); // it was the spell that was cast
      if (trig.on?.includes('targeted') && /\bcounter (?:it|that)\b|that (?:spell|ability)/i.test(rest)) trig.ofSpell = true;
      const e = parseEffect(cap(rest));
      const grave = trig.self && trig.from === 'library' ? false : /~ from your graveyard/i.test(rest) && !trig.on?.some(o => ['dies', 'leaves'].includes(o)) || trig.on?.includes('cycle') && trig.self;
      return { kind: 'triggered', trig, limit, effect: e, effectText: rest, text: line, zone: grave ? 'graveyard' : trig.on?.includes('cast') && trig.self ? 'stack' : undefined, unknown: !e };
    }
    const i = line.indexOf(', ');
    return { kind: 'triggered', trig: null, effect: null, effectText: i > 0 ? line.slice(i + 2) : line, text: line, unknown: true, unknownTrigger: true };
  }
  // activated
  const colon = topColon(line);
  if (colon > 0 && !isSpell || colon > 0 && /^\{|Discard|Exile ~ from/i.test(line)) {
    const cost = parseCost(line.slice(0, colon).replace(/^[A-Z][A-Za-z' -]{2,30} — /, ''));
    let rest = line.slice(colon + 1).trim(), sorcery = false, once = false, cond = null, q;
    if ((q = rest.match(/ Activate only (as a sorcery|during your turn|once each turn|as a sorcery and only once each turn|during your upkeep)\.$/i))) { rest = rest.slice(0, q.index); sorcery = /sorcery/i.test(q[1]); once = /once/i.test(q[1]); if (/your turn/i.test(q[1])) cond = { c: 'yourTurn' }; if (/upkeep/i.test(q[1])) cond = { c: 'step', step: 'upkeep' }; }
    let less = null; if ((q = rest.match(/ This ability costs \{(\d+)\} less to activate (?:for each (.+?)|if (.+?))\.$/i))) { const n = q[2] ? forEach(q[2]) : 1, c = q[3] ? parseCond(q[3]) : null; if (n && (!q[3] || c)) { less = { n: +q[1], each: n, cond: c }; rest = rest.slice(0, q.index); } }
    let instantOnly = false; if ((q = rest.match(/ Activate only as an instant\.$/i))) { instantOnly = true; rest = rest.slice(0, q.index); }
    if ((q = rest.match(/ Activate only if (.+?)\.$/i))) { cond = parseCond(q[1]); if (!cond) return { kind: 'activated', cost, effect: null, effectText: rest, text: line, unknown: true }; rest = rest.slice(0, q.index); }
    const strings = rest.match(/ ((?:Spend this mana only|This mana can't be spent|If that mana is spent) .+)$/), only = strings && spendRule(strings[1]); if (only) rest = rest.slice(0, strings.index);
    const e = parseEffect(cap(rest)); if (only && e) for (const s of e.steps) if (s.do === 'mana') s.only = only;
    if (only) rest += strings[0];
    const a = { kind: 'activated', cost, effect: e, effectText: rest, text: line, sorcery, once, instantOnly, cond, less, unknown: !cost || !e, zone: cost?.discardSelf || cost?.exileSelfHand ? 'hand' : cost?.exileSelfGrave || /^return ~ from your graveyard/i.test(rest) ? 'graveyard' : undefined };
    if (cost?.discardSelf) a.cycling = /^draw a card\.?$/i.test(rest);
    if (cost && ('loyalty' in cost || 'loyaltyX' in cost)) { a.loyalty = true; a.sorcery = true; }
    // 605.1a: no target, makes mana, not loyalty, moves nothing to or from a library
    a.mana = !!e && !e.modes && !a.loyalty && !e.targets.length && e.steps.some(s => s.do === 'mana') && !e.steps.some(s => ['draw', 'mill', 'scry', 'surveil', 'search', 'exileTop'].includes(s.do)) && !cost?.mill;
    return a;
  }
  // replacement effects, player rules, static abilities
  for (const [re, fn] of [...REPLACEMENTS, ...REPLACEMENTS2, ...deepReplacements]) if ((m = bare.match(re))) { const r = fn(m); if (r) return [r].flat().map(x => ({ kind: 'replacement', ...x, text: line })); }
  const rules = playerRules(bare, line); if (rules) return rules;
  if ((m = bare.match(/^(?:as long as ([^,]+), (.+)|(during your turn), (.+))$/i))) { const c = m[3] ? { c: 'yourTurn' } : parseCond(m[1]), l = c && playerRules(cap(m[2] || m[4]), line); if (l && l.every(a => WITH_COND.has(a.q))) return l.map(a => ({ ...a, cond: c })); }
  if (!isSpell || /^~ (?:can't be countered)/.test(line)) {
    const st = staticText(bare); if (st) return st.map(s => ({ kind: 'static', ...s, text: line }));
  }
  return null;
}
const WITH_COND = new Set(['noCast', 'noActivate', 'playerHexproof', 'fromTop', 'noMaxHand', 'extraLand', 'cost', 'flash', 'untapOthers', 'abilityCost', 'noCounter']);
function playerRules(bare, line) {
  for (const [re, fn] of [...PLAYER_RULES, ...RULES2, ...manyRules, ...deepRules]) { const m = bare.match(re), r = m && fn(m); if (!r) continue; const l = [r].flat().map(x => x.static ? staticText(x.static)?.map(a => ({ kind: 'static', ...a, text: line })) : { kind: 'playerRule', ...x, text: line }); if (l.every(Boolean)) return l.flat(); }
  return null;
}
/** What mana may be spent on (106.6). Null when the sentence isn't understood. */
function spendRule(s) {
  let m; const spell = t => { const f = parseFilter(t) || spellPhrase(t); return f?.spell ? f : null; };
  if ((m = s.match(/^This mana can't be spent to cast (.+)\.$/i))) { const f = spell(m[1]); return f && { cant: f }; }
  if ((m = s.match(/^If that mana is spent on (.+), that spell can't be countered\.$/i))) { const f = spell(m[1]); return f && { bonus: f, noCounter: true }; }
  if (!(m = s.match(/^Spend this mana only to (?:cast (.+?))??(?:(?:^| or | )(?:to )?activate (?:an ability|abilities)(?: of (.+?))?)?(, and that spell can't be countered)?\.$/i)) || !m[1] && !/activate/i.test(s)) return null;
  const f = m[1] ? spell(m[1]) : null, of = m[2] ? parseFilter(m[2]) : null; if (m[1] && !f || m[2] && !of) return null;
  return { spell: f, ability: /activate/i.test(s) ? of || 'any' : null, noCounter: !!m[3] };
}
function staticText(s) {
  let cond = null, m;
  if ((m = s.match(/^as long as ([^,]+), (.+)$/i)) || (m = s.match(/^(during your turn), (.+)$/i))) { cond = /^during/i.test(m[1]) ? { c: 'yourTurn' } : parseCond(m[1]); if (!cond) return null; s = m[2]; }
  else if ((m = s.match(/^(.+?) as long as (.+)$/i))) { cond = parseCond(m[2]); if (!cond) return null; s = m[1]; }
  s = s.replace(/^it (?=gets|has|can)/i, cond?.c === 'attached' ? 'equipped creature ' : '~ ');
  const parts = [];
  for (const one of s.split(/\.\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
    let hit = null;
    for (const [re, fn] of [...STATICS, ...STATICS2, ...deepStatics]) { if ((m = one.match(re))) { const r = fn(m); if (r) { hit = r; break; } } }
    if (!hit) { const two = one.match(/^(.+?) (gets? .+?|has .+?|have .+?) and (can't .+|attacks .+)$/i); if (two) { const a = staticText(`${two[1]} ${two[2]}`), b = staticText(`${two[1]} ${two[3]}`); if (a && b) { parts.push(...a, ...b); continue; } }
      const both = one.match(/^(~ gets? \S+) and ((?:other )?creatures you control (?:have|get) .+)$/i); if (both) { const a = staticText(both[1]), b = staticText(both[2]); if (a && b) { parts.push(...a, ...b); continue; } } return null; }
    parts.push(...[hit].flat());
  }
  return cond ? parts.map(p => ({ ...p, cond })) : parts;
}
function splitTrigger(word, rest) {
  for (const [at] of positions(rest, /, /)) { const t = parseTrigger(word, rest.slice(0, at)); if (t) return { trig: t, rest: rest.slice(at + 2) }; }
  return null;
}
function topColon(line) { let q = false; for (let i = 0; i < line.length; i++) { if (line[i] === '"') q = !q; else if (line[i] === ':' && !q) return i; else if (line[i] === '\n' || line[i] === '.' && !q) return -1; } return -1; }

// ---------- card data -> definition ----------

const cache = new WeakMap();
/** card: a record from the data files. Returns one definition for each face or half. */
export function makeDefs(card) {
  let d = cache.get(card);
  if (!d) {
    d = card.f.map((f, i) => {
      const tl = parseTypeLine(f.t), stat = v => v === undefined || v === '' ? undefined : /^-?\d+$/.test(v) ? +v : 0;
      const [pw, to] = /\//.test(f.p) ? f.p.split('/') : [];
      if (/^Cleave /m.test(f.x || '')) f = { ...f, x: f.x.replace(/[[\]]/g, '') };
      const def = { name: f.n, cost: f.c, colors: f.k ? [...f.k] : costColors(f.c), ...tl, text: f.x, power: stat(pw), toughness: stat(to), star: /[*]/.test(f.p), loyalty: /loyalty/.test(f.p) ? stat(f.p.slice(8)) : undefined, defense: /defense/.test(f.p) ? stat(f.p.slice(8)) : undefined, face: i, layout: card.l, card, identity: card.i };
      def.abilities = parseText(def.text, def);
      if (def.abilities.some(a => a.kind === 'keyword' && a.k === 'devoid')) def.colors = [];
      if (def.subtypes.includes('Room')) for (const a of def.abilities) if (a.trig?.on?.includes('unlock')) a.trig = { ...a.trig, door: i };
      return def;
    });
    cache.set(card, d);
  }
  return d;
}
const joined = (list, extra) => { const all = k => [...new Set(list.flatMap(d => d[k]))]; return { ...list[0], name: list.map(d => d.name).join(' // '), names: list.map(d => d.name), cost: list.map(d => d.cost).join(''), text: list.map(d => d.text).join('\n'), colors: all('colors'), supertypes: all('supertypes'), types: all('types'), subtypes: all('subtypes'), abilities: list.flatMap(d => d.abilities), ...extra }; };
const halves = new WeakMap(), kept = (defs, k, make) => { let m = halves.get(defs[0]); if (!m) halves.set(defs[0], m = {}); return m[k] ||= make(); };
/** Everywhere but on the stack a split card has both halves' characteristics together (709.4). */
export const offDef = o => o.defs?.[0]?.layout === 'split' && !['stack', 'battlefield'].includes(o.zone) ? kept(o.defs, 'whole', () => joined(o.defs)) : o.def;
/** A Room on the battlefield has only what's behind its unlocked doors (709.5). */
export const roomDef = (defs, doors) => kept(defs, 'room' + doors.map(Number).join(''), () => { const open = defs.filter((_, i) => doors[i]); return open.length ? joined(open) : { ...defs[0], name: '', names: [], cost: '', colors: [], text: '', abilities: [] }; });
/** Both halves cast as one spell (702.102): the left one's instructions first. */
export const fuseDef = defs => kept(defs, 'fused', () => {
  const [a, b] = defs.map(d => d.abilities.find(x => x.kind === 'spell')), ok = a?.effect && b?.effect && !a.effect.modes && !b.effect.modes, text = `${a?.text}\n${b?.text}`;
  return joined(defs, { layout: 'fused', abilities: [...defs.flatMap(d => d.abilities.filter(x => x.kind !== 'spell' && x.kind !== 'fuse')), { kind: 'spell', text, effectText: text, effect: ok ? { targets: [...a.effect.targets, ...b.effect.targets], steps: [...a.effect.steps, ...shift(b.effect.steps, a.effect.targets.length)] } : null, unknown: !ok }] });
});
/** Same step, but its target numbers moved up by k (used when several modes or halves are joined). */
export function shift(v, k) {
  if (Array.isArray(v)) return v.map(x => shift(x, k));
  if (!v || typeof v !== 'object') return v;
  const r = {}; for (const key in v) r[key] = key === 'token' ? v[key] : shift(v[key], k);
  if (v.ref === 'target' || v.do === 'damageDivided') r.i = v.i + k;
  return r;
}
/** Lines of a definition the engine can't carry out by itself. */
export const byHand = def => def.abilities.filter(a => a.unknown).map(a => a.text);
export { BASIC_MANA };
