// Whole mechanics that many cards share: other ways to cast (warp, blitz, sneak, emerge, prototype ...), costs on top (buyback,
// replicate, squad, spree, escalate), counters on arrival (modular, graft, sunburst ...), stations, hideaway and prepared
// spells. The first half reads them, the second half carries them out. The numbers are the rules they follow.
import { parseFilter, toNumber, matches } from './filter.js';
import { ref, sentence, readToken, parseCond, parseCost, parseEffect, parseText, ability, bigAmount, keyword, grants, subject, cap, isPlayers, manaValue, symbols, costColors, makeDefs, affected } from './oracle.js';
const R = (re, fn) => [re, fn], sp = (fn, more = {}) => [{ do: 'special', fn, ...more }], self = { ref: 'self' }, you = { ref: 'you' }, isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k);
const MANA = '((?:\\{[^}]+\\})+)', K = (name, rest = '') => new RegExp(`^${name}${rest}$`, 'i');
const enters = { on: ['enters'], s: { self: true } }, attacks = { on: ['attacks'], s: { self: true } }, T = (text, extra) => ({ min: 1, max: 1, zone: 'battlefield', text, ...extra });
const trig = (trig, effect, text, more = {}) => ({ kind: 'triggered', trig, effect: { targets: [], ...effect }, text, effectText: text, ...more });
const comes = (text, more) => ({ kind: 'replacement', r: 'enters', self: true, text, ...more }), plus = n => ({ kind: '+1/+1', amount: n });
/** "Kicker—Return a creature you control to its owner's hand": the part in mana, and the rest. */
const split = c => { const { mana, ...other } = c; return { cost: mana || '', other: Object.keys(other).length ? other : null }; };

// ---------- reading ----------
export function deepKeyword(line, def) {
  let m; const text = line; line = line.replace(/\.$/, ''); const N = v => /^x$/i.test(v) ? { x: true } : +v, alt = (name, cost, more = {}) => ({ kind: 'altcost', name, label: name, cost, text, unknown: !cost, ...more });
  const cost = s => parseCost(cap(s)), read = s => [ability(s, def, false)].flat().map(a => a && { ...a, text });
  // counters on arrival
  if (K('riot').test(line)) return [comes(text, { riot: true })]; // 702.136
  if (K('unleash').test(line)) return [comes(text, { mayCounter: true }), { kind: 'static', affects: 'self', cond: { c: 'selfCounter', kind: '+1/+1' }, mods: [{ layer: 6, rule: "can't block" }], text }]; // 702.98
  if (K('sunburst').test(line)) return [comes(text, { counters: { kind: def.types.includes('creature') ? '+1/+1' : 'charge', amount: { paidColors: true } } })]; // 702.44
  if ((m = line.match(K('bloodthirst', ' (\\d+|X)')))) return [comes(text, { counters: plus(/x/i.test(m[1]) ? { oppHurt: true } : +m[1]), onlyIf: { c: 'oppHurt' } })]; // 702.54
  if ((m = line.match(/^modular(?: (\d+)|—(sunburst))$/i))) return [comes(text, { counters: plus(m[1] ? +m[1] : { paidColors: true }) }), trig({ on: ['dies'], s: { self: true } }, { targets: [T('target artifact creature', { filter: parseFilter('artifact creature') })], steps: [{ do: 'may', text: 'Put its +1/+1 counters on that creature?', steps: [{ do: 'counters', what: { ref: 'target', i: 0 }, kind: '+1/+1', amount: { counters: '+1/+1', on: self } }], then: [] }] }, text)]; // 702.43
  if ((m = line.match(K('graft', ' (\\d+)')))) return [comes(text, { counters: plus(+m[1]) }), trig({ on: ['enters'], s: { filter: parseFilter('another creature') } }, { steps: sp('graft') }, text, { cond: { c: 'selfCounter', kind: '+1/+1' } })]; // 702.58
  if (K('ravenous').test(line)) return [comes(text, { counters: plus({ x: true }) }), trig(enters, { steps: [{ do: 'draw', who: you, amount: 1 }] }, text, { cond: { c: 'xAtLeast', n: 5 } })]; // 702.156
  if ((m = line.match(K('amplify', ' (\\d+)')))) return [comes(text, { amplify: +m[1] })]; // 702.38
  // what happens on arriving, attacking, being blocked
  if (K('exploit').test(line)) return [trig(enters, { steps: sp('exploit') }, text)]; // 702.110
  if ((m = line.match(/^mobilize (?:(\d+)|X, where X is (.+))$/i))) { const n = m[1] ? +m[1] : bigAmount(m[2]); return n != null && [trig(attacks, { steps: sp('mobilize', { n }) }, text)]; } // 702.181
  if ((m = line.match(K('afflict', ' (\\d+)')))) return read(`Whenever ~ becomes blocked, defending player loses ${m[1]} life.`); // 702.130
  if ((m = line.match(K('rampage', ' (\\d+)')))) return [trig({ on: ['becomesBlocked'], s: { self: true } }, { steps: sp('rampage', { n: +m[1] }) }, text)]; // 702.23
  if ((m = line.match(K('backup', ' (\\d+)')))) return [trig(enters, { targets: [T('target creature', { filter: parseFilter('creature') })], steps: sp('backup', { n: +m[1] }) }, text)]; // 702.165
  if (K('increment').test(line)) return [trig({ on: ['cast'], who: 'you' }, { steps: [{ do: 'counters', what: self, kind: '+1/+1', amount: 1 }] }, text, { cond: { c: 'increment' } })]; // 702.191
  if ((m = line.match(K('hideaway', ' (\\d+)')))) return [trig(enters, { steps: sp('hideaway', { n: +m[1] }) }, text)]; // 702.75
  if (/^hideaway \d+, hideaway \d+$/i.test(line)) return line.split(', ').flatMap(l => deepKeyword(cap(l), def)); // each works separately, and each hides a card
  // from the hand or the graveyard
  if ((m = line.match(K('ninjutsu', ` ${MANA}`)))) return [{ kind: 'activated', zone: 'hand', cost: { mana: m[1], ninja: true }, text, effectText: line, effect: { targets: [], steps: sp('ninja') } }]; // 702.49
  if ((m = line.match(K('scavenge', ` ${MANA}`)))) return [{ kind: 'activated', zone: 'graveyard', sorcery: true, cost: { mana: m[1], exileSelfGrave: true }, text, effectText: line, effect: { targets: [T('target creature', { filter: parseFilter('creature') })], steps: [{ do: 'counters', what: { ref: 'target', i: 0 }, kind: '+1/+1', amount: { stat: 'power', of: self } }] } }]; // 702.97
  // other ways to cast
  if ((m = line.match(/^madness(?: |—)(.+)$/i))) return [{ ...alt('madness', cost(m[1]), { from: 'exile', needs: 'madNow' }) }, { kind: 'madness', text }]; // 702.35
  if ((m = line.match(/^sneak(?: |—)(.+)$/i))) { const c = cost(m[1]); return [alt('sneak', c && { ...c, ninja: true }, { flash: true, cond: { c: 'step', step: 'blockers' } })]; } // 702.190
  if ((m = line.match(/^warp(?: |—)(.+)$/i))) return [alt('warp', cost(m[1]))]; // 702.185
  if ((m = line.match(/^blitz(?: |—)(.+)$/i))) return [alt('blitz', cost(m[1])), trig({ on: ['dies'], s: { self: true } }, { steps: [{ do: 'draw', who: you, amount: 1 }] }, text, { cond: { c: 'paid', how: 'blitz' } })]; // 702.152
  if ((m = line.match(/^mayhem(?: |—)(.+)$/i))) return [alt('mayhem', cost(m[1]), { from: 'graveyard', cond: { c: 'discardedNow' } })]; // 702.187
  if ((m = line.match(/^(spectacle|surge|prowl|freerunning)(?: |—)(.+)$/i))) { const k = m[1].toLowerCase(); return [alt(k, cost(m[2]), { wide: true, cond: k === 'spectacle' ? { c: 'did', what: 'oppLostLife' } : { c: k, subs: def.subtypes } })]; } // 702.137, 117, 76, 173
  if ((m = line.match(new RegExp(`^emerge(?: from (\\w+))? ${MANA}$`, 'i')))) return [alt('emerge', { mana: m[2], emerge: parseFilter(m[1] || 'creature') })]; // 702.119
  if ((m = line.match(new RegExp(`^prototype ${MANA} — (\\d+)/(\\d+)$`, 'i')))) return [alt('prototype', { mana: m[1] }, { proto: { cost: m[1], colors: costColors(m[1]), power: +m[2], toughness: +m[3] } })]; // 702.160, 719
  if ((m = line.match(new RegExp(`^cleave ${MANA}$`, 'i')))) return [alt('cleave', { mana: m[1] }, { cleave: true })]; // 702.148
  // costs on top
  if ((m = line.match(/^(buyback|kicker)—(.+)$/i))) { const c = cost(m[2]); return c && [{ kind: 'kicker', name: m[1].toLowerCase(), ...split(c), text }]; } // 702.27, 702.33
  if ((m = line.match(K('buyback', ` ${MANA}`)))) return [{ kind: 'kicker', name: 'buyback', cost: m[1], text }];
  if ((m = line.match(/^replicate(?: |—)(.+)$/i))) { const c = cost(m[1]); return c?.mana && Object.keys(c).length === 1 ? [{ kind: 'kicker', name: 'replicate', multi: true, cost: c.mana, text }, trig({ on: ['cast'], self: true }, { steps: [{ do: 'copySpell', what: self, amount: { kicks: true } }] }, text, { zone: 'stack', cond: { c: 'kicked' } })] : null; } // 702.56
  if ((m = line.match(K('squad', ` ${MANA}`)))) return [{ kind: 'kicker', name: 'squad', multi: true, cost: m[1], text }, trig(enters, { steps: [{ do: 'tokenCopy', who: you, amount: { kicks: true }, of: self, kw: [] }] }, text, { cond: { c: 'kicked' } })]; // 702.157
  if ((m = line.match(/^escalate(?: |—)(.+)$/i))) { const c = cost(m[1]); return c && [{ kind: 'escalate', ...split(c), text }]; } // 702.120
  // things that are something else for a while
  if ((m = line.match(/^reconfigure(?: |—)(.+)$/i))) { const c = cost(m[1]), one = { kind: 'activated', sorcery: true, cost: c, text, unknown: !c }; return [{ ...one, effectText: 'Attach to another target creature you control', effect: { targets: [T('another target creature you control', { filter: parseFilter('another creature you control') })], steps: [{ do: 'attach', to: { ref: 'target', i: 0 } }] } }, { ...one, effectText: 'Unattach', text: text + ' (unattach)', cond: { c: 'onCreature' }, effect: { targets: [], steps: sp('unattach') } }, { kind: 'static', affects: 'self', cond: { c: 'onCreature' }, mods: [{ layer: 4, notCreature: true }], text }]; } // 702.151
  if (K('station').test(line)) return [{ kind: 'activated', sorcery: true, station: true, cost: { tapOther: { n: 1, filter: parseFilter('another untapped creature you control') } }, text, effectText: 'Put charge counters on it equal to that creature\'s power', effect: { targets: [], steps: [{ do: 'counters', what: self, kind: 'charge', amount: { tappedPower: true } }] } }]; // 702.184
  if (/^~ enters prepared$/i.test(line)) return [comes(text, { prepared: true })]; // 723.3a
  if (/^you may cast (?:~|this card) from exile$/i.test(line)) return [{ kind: 'playerRule', q: 'castFromExile', text }];
  return null;
}
/** "7+ | Flying": from that many charge counters on. A station card with a size box is a creature from its last step on (722). */
export function readStation(lines, def, more) {
  const at = lines.findIndex(l => /^\d+\+ \| /.test(l)); if (at < 0) return null; const out = []; let n = 0;
  for (const l of lines.slice(at)) {
    const m = l.match(/^(\d+)\+ \| ([^]+)$/); if (m) n = +m[1]; const c = { c: 'selfCounter', kind: 'charge', n }, line = m ? m[2] : l;
    for (const a of parseText(line, { ...def, station: true })) {
      if (a.kind === 'keyword') out.push({ kind: 'static', affects: 'self', cond: c, mods: [{ layer: 6, add: a }], text: l, unknown: a.unknown });
      else out.push({ ...a, text: a.text, cond: a.cond ? { c: 'and', list: [c, a.cond] } : c, unknown: a.unknown || !['triggered', 'activated', 'static'].includes(a.kind) && !(a.kind === 'playerRule' && more.has(a.q)) });
    }
  }
  if (def.power !== undefined) out.push({ kind: 'static', affects: 'self', cond: { c: 'selfCounter', kind: 'charge', n: +(/creature at (\d+)\+/.exec(def.text || '')?.[1] || n) }, mods: [{ layer: 4, addTypes: ['creature'] }], text: 'Station' });
  return [lines.slice(0, at), out];
}
/** Spree: one or more of these, each with a cost of its own (702.172). */
export function readSpree(text) {
  const parts = text.split(/\n\+ /).slice(1).map(l => l.match(new RegExp(`^${MANA} — ([^]+)$`))); if (!parts.length || parts.some(x => !x)) return null;
  const modes = parts.map(x => parseEffect(x[2])); return { targets: [], choose: [1, 99], modes, texts: parts.map(x => `${x[1]}: ${x[2]}`), costs: parts.map(x => x[1]), bad: modes.some(x => !x) };
}
export const protoDef = (def, p) => ({ ...def, ...p, protoOf: def });
const cleaved = new WeakMap();
export function cleaveDef(def) { let d = cleaved.get(def); if (!d) { const text = def.card.f[def.face].x.replace(/\[[^\]]*\] ?/g, ''); d = { ...def, text }; d.abilities = parseText(text, d); cleaved.set(def, d); } return d; }

export const deepConds = [
  R(/^no mana was spent to cast (?:it|that spell)$/i, () => ({ c: 'noMana' })),
  R(/^a creature died under your control this turn$/i, () => ({ c: 'mineDied' })),
  R(/^you chose a creature other than ~ as your ring-bearer$/i, () => ({ c: 'ringOther' })),
  R(/^(?:it|that creature) doesn't have the same name as another creature you control or a creature card in your graveyard$/i, () => ({ c: 'freshName' })),
  R(/^(?:it|that creature) is (\d+)\/(\d+)$/i, m => ({ c: 'isPT', p: +m[1], t: +m[2] })),
  R(/^you (don't )?control a ring-bearer$/i, m => ({ c: 'ringMine', not: !!m[1] })),
  R(/^~ is your ring-bearer$/i, () => ({ c: 'ringSelf' })),
  R(/^the ring has tempted you (two|three|four) or more times this game$/i, m => ({ c: 'ringTimes', n: toNumber(m[1]) })),
  R(/^it isn't a mana ability$/i, () => ({ c: 'and', list: [] })), // that event is only told for the others
  R(/^~ has no (\S+) counters on it$/i, m => ({ c: 'selfCounter', kind: m[1].toLowerCase(), not: true })),
  R(/^~ is prepared$/i, () => ({ c: 'prepared' })),
  R(/^its (blitz|warp|emerge|prowl|spectacle|surge|sneak|freerunning|madness|mayhem|cleave) cost was paid$/i, m => ({ c: 'paid', how: m[1].toLowerCase() })),
  R(/^(?:this spell's|~'s) (blitz|warp|emerge|prowl|spectacle|surge|sneak|freerunning|madness|mayhem) cost was paid$/i, m => ({ c: 'paid', how: m[1].toLowerCase() })),
  R(/^the buyback cost was paid$/i, () => ({ c: 'kicked' })),
  R(/^you control (\w+) or more creatures with different powers$/i, m => toNumber(m[1]) != null ? { c: 'differentPowers', n: toNumber(m[1]) } : null),
];
export const deepTriggers = [
  R(/^the ring tempts you$/i, () => ({ on: ['ringTempts'], who: 'you' })), // 701.54d
  R(/^you choose a creature as your ring-bearer$/i, () => ({ on: ['ringBearer'], who: 'you' })),
  R(/^you activate an ability$/i, () => ({ on: ['activate'], who: 'you', ability: true })),
  R(/^you activate a loyalty ability(?: of (?:a planeswalker|~))?$/i, m => ({ on: ['activate'], who: 'you', ability: true, loyalty: true, ...(/~/.test(m[0]) ? { s: { self: true } } : {}) })),
  R(/^you cast a prepared spell$/i, () => ({ on: ['cast'], who: 'you', prepared: true })),
  R(/^you create a token$/i, () => ({ on: ['tokenMade'], who: 'you', filter: parseFilter('token') })),
  R(/^you create one or more (?:(\w+) )?tokens$/i, m => { const f = parseFilter(m[1] ? `${cap(m[1])} token` : 'token'); return f && { on: ['tokenMade'], who: 'you', filter: f, batch: true }; }),
  R(/^~ has no (\S+) counters on it$/i, m => ({ state: { c: 'selfCounter', kind: m[1].toLowerCase(), not: true } })),
];
export const deepClauses = [
  R(/^pay (\d+) life$/i, m => sp('payLifeNow', { n: +m[1] })),
  R(/^(?:then )?the ring tempts you$/i, () => sp('ringTempts')), // 701.54
  R(/^copy that ability$/i, () => sp('copyAbility', { what: { ref: 'it' } })),
  R(/^(~|it|that creature|enchanted creature|target .+?|each .+?|(?:other |another )?creatures? you control|up to one target .+?) becomes? prepared$/i, (m, p) => { const f = m[1].match(/^each (.+)$/i), r = f ? { ref: 'each', filter: parseFilter(f[1]) } : ref(m[1], p); return r && !isPlayers(r) && (!f || r.filter) ? sp('prepare', { what: r }) : null; }), // 723.3a
  R(/^(~|it|that creature) becomes unprepared$/i, (m, p) => { const r = ref(m[1], p); return r && sp('unprepare', { what: r }); }),
  R(/^(?:play|cast) (?:the exiled card|the card exiled with ~|a card exiled with ~) without paying its mana cost$/i, () => sp('playHidden')),
  R(/^(target .+?|it|~) becomes? (white|blue|black|red|green|colorless) until end of turn$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? sp('recolor', { what: r, colors: /colorless/i.test(m[2]) ? [] : [{ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[m[2].toLowerCase()]] }) : null; }),
  R(/^(enchanted creature|~|target creature|it) gets ([+-]\d+)\/([+-]\d+) or ([+-]\d+)\/([+-]\d+) until end of turn$/i, (m, p) => { const r = ref(m[1], p); return r && !isPlayers(r) ? sp('pumpEither', { what: r, a: [+m[2], +m[3]], b: [+m[4], +m[5]] }) : null; }),
  R(/^you get an experience counter$/i, () => sp('getCounter', { kind: 'experience' })),
  R(/^draw cards until you have (\w+) cards in hand$/i, m => { const n = toNumber(m[1]); return n ? sp('drawUpTo', { n }) : null; }),
  R(/^~ becomes a copy of (target .+?) until end of turn$/i, (m, p) => { const r = ref(m[1], p); return r && r.ref === 'target' && p.targets.at(-1).zone !== 'graveyard' ? sp('becomeCopy', { of: r, eot: true }) : null; }),
  R(/^when you next cast (an? .*?)spell this turn, that (?:creature|permanent) enters with (an|a|one|two|three|four|five) additional (\S+) counters? on it$/i, m => { const f = parseFilter(m[1].replace(/^an? /, '').trim() || 'permanent'); return f && sp('nextCast', { filter: f, kind: m[3], n: toNumber(m[2]) || 1 }); }),
  R(/^(?:you may )?put that number of (\S+) counters on (target .+)$/i, (m, p) => { const r = ref(m[2], p); return r && [{ do: 'counters', what: r, kind: m[1], amount: { counters: '*', on: { ref: 'it' } } }]; }),
  R(/^(?:you )?recruit$/i, () => sp('recruit')), // 701.70
  R(/^exile an? (instant|sorcery|artifact|creature|nonland)( or sorcery)? card (?:with mana value (\d+) or less )?from your hand$/i, m => { const f = parseFilter(`${m[1]}${m[2] || ''} card${m[3] ? ` with mana value ${m[3]} or less` : ''}`); return f && sp('imprint', { filter: f }); }),
  R(/^cast the copy without paying its mana cost$/i, () => []),
];
export const deepJoined = [
  R(/^choose an opponent\. if that player has more cards in hand than you, draw cards equal to the difference\.?$/i, () => sp('catchUp')),
  R(/^if (target opponent) has more cards in hand than you, draw cards equal to the difference\.?$/i, (m, p) => sp('catchUp', { who: ref(m[1], p) })),
  R(/^(add .+?)\. until end of turn, you don't lose this mana as steps and phases end\.?$/i, (m, p) => { const l = sentence(cap(m[1]), p, []); return l && l.length === 1 && l[0].do === 'mana' ? [{ ...l[0], keep: true }] : null; }),
  R(/^you may copy the exiled card\. if you do, you may cast the copy without paying its mana cost\.?$/i, () => sp('castImprint')),
  R(/^create a token that's a copy of (target .+?|~|it|that creature), except it has haste and "at the beginning of the end step, exile ~\."\.?$/i, (m, p) => { const r = ref(m[1], p); return r && [{ do: 'tokenCopy', who: you, amount: 1, of: r, kw: [], except: { kw: ['haste'], quotes: ['At the beginning of the end step, exile ~.'] } }]; }),
  R(/^target player mills (\w+) cards\. if two cards that share a color were milled this way, repeat this process\.?$/i, (m, p) => { p.targets.push({ min: 1, max: 1, player: 'any', text: 'target player' }); return sp('grind', { n: toNumber(m[1]), i: p.targets.length - 1 }); }),
  R(/^target opponent mills a card, then repeats this process until a creature card or X cards have been put into their graveyard this way, whichever comes first\. if one or more creature cards were put into that graveyard this way, sacrifice ~ and put one of them onto the battlefield under your control(?:\. x can't be 0)?\.?$/i, (m, p) => { p.targets.push({ min: 1, max: 1, player: 'opp', text: 'target opponent' }); return sp('helm', { i: p.targets.length - 1 }); }),
  R(/^for each five counters removed this way, take an extra turn after this one\.?$/i, () => sp('sageTurns')),
  R(/^~ deals (\d+) damage to it\. if an? (\w+) is dealt damage this way, ~ gets \+(\d+)\/\+(\d+) until end of turn\.?$/i, m => sp('raptor', { n: +m[1], sub: m[2], p: +m[3], t: +m[4] })),
  R(/^that creature becomes prepared\.?$/i, () => sp('prepare', { what: { ref: 'it' } })),
];
export const deepRules = [
  R(/^enchanted (artifact|creature|permanent)'s activated abilities cost \{(\d+)\} less to activate(\. this effect can't reduce the mana in that cost to less than one mana)?$/i, m => ({ q: 'abilityCost', who: 'any', attached: true, n: +m[2], least: m[3] ? 1 : 0 })),
  R(/^you may play lands and cast spells from the top of your library\. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost$/i, () => ({ q: 'fromTop', who: 'you', lands: true, filter: parseFilter('spell'), forLife: true })), // Bolas's Citadel's words
];
export const deepReplacements = [
  R(/^if one or more (\S+) counters would be put on (an? .+?|~), that many \S+ counters minus one are put on (?:it|that creature) instead$/i, m => { const s = subject(m[2]); return s && { r: 'counters', counter: m[1].toLowerCase(), s, plus: -1, times: 1 }; }),
];
export const deepStatics = [
  R(/^(equipped creature|enchanted creature|~|creatures you control) gets? ([+-]\d+)\/([+-]\d+), has (.+?), and is an? (?:((?:white|blue|black|red|green)(?: and (?:white|blue|black|red|green))?) )?([A-Z][a-z]+(?: [A-Z][a-z]+)*?)( in addition to its other (?:colors and types|creature types|types|colors))?$/i, m => {
    const a = affected(m[1]), g = grants(m[4]), cs = m[5] ? m[5].split(' and ').map(c => ({ white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' }[c.toLowerCase()])) : null, subs = m[6].split(' '); if (!a || !g) return null;
    return { affects: a, mods: [{ layer: 4, ...(m[7] ? { addSubs: subs } : { creatureSubs: subs }) }, ...(cs ? [{ layer: 5, [m[7] ? 'addColors' : 'colors']: cs }] : []), ...g, { layer: '7c', p: +m[2], t: +m[3] }] };
  }),
];

// ---------- doing ----------
const bearer = { alts: [{ types: ['creature'], subs: [] }], ctrl: 'you', ringBearer: true };
/** What the emblem named The Ring says after n times (701.54c). */
const ringSays = n => [
  { kind: 'static', affects: bearer, text: "Your Ring-bearer is legendary and can't be blocked by creatures with greater power.", mods: [{ layer: 4, addSupers: ['Legendary'] }, { layer: 6, rule: "can't be blocked by", by: { alts: [{ types: ['creature'], subs: [] }], powVsSelf: '>' } }] },
  trig({ on: ['attacks'], s: { filter: bearer } }, { steps: [{ do: 'draw', who: you, amount: 1 }, { do: 'discard', who: you, amount: 1 }] }, 'Whenever your Ring-bearer attacks, draw a card, then discard a card.'),
  trig({ on: ['becomesBlocked'], s: { filter: bearer }, each: true }, { steps: [{ do: 'special', fn: 'ringLater' }] }, "Whenever your Ring-bearer becomes blocked by a creature, that creature's controller sacrifices it at end of combat."),
  trig({ on: ['damage'], s: { filter: bearer }, combat: true, to: 'player' }, { steps: [{ do: 'loseLife', who: { ref: 'opponents' }, amount: 3 }] }, 'Whenever your Ring-bearer deals combat damage to a player, each opponent loses 3 life.'),
].slice(0, n);
export const deepSteps = {
  ringBearer(p) { for (const c of this.field().values()) if (c.ringBearer === p && c.controller === p) return c.id; return null; },
  /** 701.54a: the emblem first, then the choice; without a creature the Ring still tempts (701.54d). */
  *ringTempts(st, ctx) {
    const p = ctx.you, me = this.player(p), s = this.s; me.ring = (me.ring || 0) + 1; const says = ringSays(me.ring), text = says.map(a => a.text).join('\n');
    const def = { name: 'The Ring', cost: '', colors: [], supertypes: [], types: ['emblem'], subtypes: [], text, abilities: says }, old = s.zones.command.map(i => this.obj(i)).find(o => o.emblem && o.controller === p && o.def.name === 'The Ring');
    if (old) old.def = def; else this.make({ cardId: s.nextCard++, def, owner: p, controller: p, emblem: true }, 'command');
    this.dirty(); this.log(`The Ring tempts ${me.name}${me.ring > 1 ? ` (${me.ring} times now)` : ''}.`);
    const l = [...this.field().values()].filter(c => c.controller === p && c.types.includes('creature')); let id;
    if (l.length) {
      [id] = yield* this.choose(p, 'ringBearer', 'The Ring tempts you: choose your Ring-bearer', l.map(c => this.opt(c.id)));
      for (const c of this.field().values()) { const o = this.obj(c.id); if (o.ringBearer === p) o.ringBearer = undefined; } const o = this.obj(id); o.ringBearer = p; this.dirty(); this.log(`${this.name(id)} is ${me.name}'s Ring-bearer.`);
    }
    this.fire([{ type: 'ringTempts', player: p, id }, ...(id != null ? [{ type: 'ringBearer', player: p, id }] : [])]);
  },
  *drawUpTo(st, ctx) { const n = st.n - this.player(ctx.you).hand.length; if (n > 0) yield* this.draw(ctx.you, n); },
  *catchUp(st, ctx) {
    let o; if (st.who) o = this.playersOf(st.who, ctx)[0]; else { const [k] = yield* this.choose(ctx.you, 'opponent', 'Choose an opponent', this.opponents(ctx.you).map(i => this.opt('p' + i))); o = k == null ? null : +String(k).slice(1); }
    if (o == null) return; const n = this.player(o).hand.length - this.player(ctx.you).hand.length; if (n > 0) yield* this.draw(ctx.you, n);
  },
  *payLifeNow(st, ctx) { if (this.player(ctx.you).life < st.n || this.playerRule('lifeLocked', ctx.you)) { ctx.did = false; return; } yield* this.loseLife([{ player: ctx.you, n: st.n }]); }, // 119.4
  *ringLater(st, ctx) { const id = ctx.it?.[0]; if (this.obj(id)) this.s.delayed.push({ at: 'endCombat', made: null, controller: ctx.you, source: ctx.self, name: 'The Ring', ch: ctx.src, ability: { text: "At end of combat, that creature's controller sacrifices it.", effect: { targets: [], steps: [{ do: 'special', fn: 'ringSac' }] } }, ctx: { ...ctx, it: [id] } }); },
  *ringSac(st, ctx) { const id = ctx.it?.[0], c = this.field().get(id); if (c) yield* this.sacrificeThese(c.controller, [id]); },
  deepNum(a, ctx) {
    const o = this.obj(ctx.self);
    if (a.paidColors) return new Set((o?.paidMana || []).filter(c => 'WUBRG'.includes(c))).size; // 702.44b: only when it was cast
    if (a.oppHurt) return this.opponents(ctx.you).reduce((n, i) => n + this.didThis(i, 'hurt'), 0);
    if (a.tappedPower) return (ctx.tappedFor || []).reduce((n, id) => n + Math.max(0, (this.field().get(id) || this.s.lki[id])?.power ?? 0), 0);
    if (a.playerCounters) return this.player(ctx.you)[a.playerCounters] || 0;
    return null;
  },
  deepCond(c, ctx) {
    const o = this.obj(ctx.self), was = o || this.s.gone?.[ctx.self], by = this.s.did?.all?.hitBy || [];
    switch (c.c) {
      case 'nope': return !this.cond(c.of, ctx);
      case 'noMana': { const x = this.obj(ctx.it?.[0]); return !!x && !(x.paidMana || []).length; }
      case 'mineDied': return this.didThis(ctx.you, 'creatureDied') > 0;
      case 'ringOther': { const b = ctx.it?.[0]; return b != null && b !== ctx.self; } // the creature chosen that time
      case 'freshName': { const id = ctx.it?.[0], v = this.field().get(id) || this.s.lki[id], names = c => c?.names || (c?.name && !c.faceDown ? [c.name] : []), mine = v?.faceDown ? [] : names(v), like = c => c.types.includes('creature') && names(c).some(n => mine.includes(n)); return ![...this.field().values()].some(c => c.id !== id && c.controller === ctx.you && like(c)) && !this.player(ctx.you).graveyard.some(i => like(this.ch(i))); } // a card that has left and come back is another object (400.7)
      case 'isPT': { const v = this.field().get(ctx.it?.[0]) || this.s.lki[ctx.it?.[0]]; return !!v && v.power === c.p && v.toughness === c.t; }
      case 'ringMine': return (this.ringBearer(ctx.you) != null) !== !!c.not;
      case 'ringSelf': return this.ringBearer(ctx.you) === ctx.self;
      case 'ringTimes': return (this.player(ctx.you).ring || 0) >= c.n;
      case 'selfCounter': { const n = (o?.zone === 'battlefield' ? o.counters : (this.s.lki[ctx.self] || o)?.counters)?.[c.kind] || 0; return (n >= (c.n ?? 1)) !== !!c.not; }
      case 'oppHurt': return this.opponents(ctx.you).some(i => this.didThis(i, 'hurt') > 0);
      case 'xAtLeast': return (o?.x ?? ctx.x ?? 0) >= c.n;
      case 'paid': return (was?.paid ?? was?.castAs ?? ctx.src?.paid) === c.how;
      case 'discardedNow': return o?.discardedOn === this.s.turn;
      case 'surge': return this.didThis(ctx.you, 'cast') > 0;
      case 'prowl': return by.some(h => h.by === ctx.you && (h.all || h.subs.some(x => c.subs.includes(x))));
      case 'freerunning': return by.some(h => h.by === ctx.you && (h.commander || h.all || h.subs.includes('Assassin')));
      case 'onCreature': return o?.attachedTo != null;
      case 'prepared': return !!o?.prepared;
      case 'differentPowers': return new Set([...this.field().values()].filter(v => v.controller === ctx.you && v.types.includes('creature')).map(v => v.power)).size >= c.n;
      case 'increment': { const v = this.ch(ctx.self), n = this.obj(ctx.it?.[0])?.paidMana?.length ?? this.s.gone?.[ctx.it?.[0]]?.paidMana?.length ?? 0; return !!v?.types.includes('creature') && (n > v.power || n > v.toughness); }
    }
    return null;
  },
  // ---------- casting another way ----------
  /** Unblocked attackers of this player, once blockers have been declared. */
  unblocked(p) { return !this.s.combat || !['blockers', 'firstDamage', 'damage', 'endCombat'].includes(this.s.step) ? [] : [...this.field().values()].filter(c => c.controller === p && c.attacking && !this.s.combat.blocked[c.id]).map(c => c.id); },
  emergeFood(p, f) { return this.permanents(f, { you: p }).filter(c => c.controller === p && !c.rules.some(r => r.rule === "can't be sacrificed")); },
  deepWhyNotPay(p, id, c) { if (c.ninja && !this.unblocked(p).length) return 'You have no unblocked attacker to return.'; if (c.emerge && !this.emergeFood(p, c.emerge).length) return 'Nothing to sacrifice.'; if (c.exilePerm && !this.costChoices(p, id, c.exilePerm).length) return 'Nothing to exile.'; return null; },
  *deepPay(p, id, c, stackObj) {
    if (c.ninja) { const r = yield* this.choose(p, 'return', 'Return which unblocked attacker to its owner\'s hand?', this.unblocked(p).map(i => this.opt(i)), { cancel: true }); if (!r) return false; const at = this.obj(r[0]).attacking; yield* this.moveAll([{ id: r[0], to: 'hand' }]); if (stackObj) { stackObj.sneakAt = at; if (stackObj.ctx) stackObj.ctx.ninja = at; } }
    if (c.emerge) { const k = stackObj?.emergeId; if (this.obj(k)?.zone !== 'battlefield') return false; yield* this.sacrificeThese(p, [k]); }
    if (c.removeAll) { const o = this.obj(id), n = o?.counters[c.removeAll] || 0; if (n) { o.counters[c.removeAll] = 0; this.dirty(); } if (stackObj?.ctx) stackObj.ctx.removed = n; }
    if (c.exilePerm) { const r = yield* this.choose(p, 'exile', 'Exile which one to pay the cost?', this.costChoices(p, id, c.exilePerm).map(k => this.opt(k.id)), { cancel: true }); if (!r) return false; this.s.exiledFor = this.ch(r[0]).mv; yield* this.moveAll([{ id: r[0], to: 'exile' }]); }
    return true;
  },
  /** What a permanent brings along from the way it was cast. */
  arrived(nid, how) {
    const o = this.obj(nid), end = (steps, text) => this.s.delayed.push({ at: 'end', made: `${this.s.turn}/${this.s.step}`, controller: o.controller, source: nid, name: this.name(nid), ch: this.ch(nid), ability: { text: `At the beginning of the next end step, ${text}.`, effect: { targets: [], steps } }, ctx: { you: o.controller, self: nid, it: [nid], map: {} } });
    if (how === 'dash') end([{ do: 'toHand', what: { ref: 'it' } }], 'return it to its owner\'s hand'); // 702.109
    if (how === 'blitz') end([{ do: 'sacrificeIt', what: { ref: 'it' } }], 'sacrifice it'); if (how === 'warp') end(sp('warpOut'), 'exile it');
    if (how === 'dash' || how === 'blitz') { o.suspendHaste = true; this.dirty(); }
  },
  *warpOut(st, ctx) { if (this.obj(ctx.self)?.zone !== 'battlefield') return; const m = yield* this.moveAll([{ id: ctx.self, to: 'exile' }], ctx), o = this.obj(m[ctx.self]); if (o?.zone === 'exile') { o.mayPlay = { who: o.owner, after: this.s.turn, cast: true }; o.warped = true; } },
  *ninja(st, ctx) { if (this.obj(ctx.self)?.zone !== 'hand') return; yield* this.moveAll([{ id: ctx.self, to: 'battlefield', controller: ctx.you, tapped: true, attacking: ctx.ninja }], ctx); },
  /** 702.35: exiled instead of discarded into the graveyard; then it may be cast, or it goes there after all. */
  mad(id) { const o = this.obj(id); this.s.pend.push({ controller: o.owner, source: id, name: o.def.name, ch: this.ch(id), ability: { text: 'When this card is exiled this way, you may cast it for its madness cost. If you don\'t, put it into your graveyard.', effect: { targets: [], steps: sp('madness') } }, ctx: { you: o.owner, self: id, it: [], map: {} }, cause: `${o.def.name} was discarded` }); },
  *madness(st, ctx) {
    const id = ctx.self, o = this.obj(id), p = ctx.you; if (o?.zone !== 'exile') return; o.madNow = true; o.asideTurn = -1; let done = false;
    if (!this.whyNotCast(p, id, 0, { alt: 'madness', now: true }) && (yield* this.yes(p, `Cast ${o.def.name} for its madness cost?`, { cards: [id] }))) done = yield* this.cast(p, id, { alt: 'madness', now: true });
    if (!done && this.obj(id)?.zone === 'exile') { delete this.obj(id).madNow; this.error = null; yield* this.moveAll([{ id, to: 'graveyard' }]); }
  },
  // ---------- prepared spells (723) ----------
  *prepare(st, ctx) { for (const id of st.what.ref === 'each' ? this.permanents(st.what.filter, ctx).map(c => c.id) : this.live(st.what, ctx)) this.makePrepared(id); },
  makePrepared(id) {
    const o = this.obj(id), d = o?.zone === 'battlefield' && !o.faceDown && o.def.card?.l === 'prepare' ? makeDefs(o.def.card)[1] : null; if (!d || o.prepared) return; const c = this.ch(id).controller;
    o.prepared = this.make({ cardId: this.s.nextCard++, def: d, defs: [d], owner: c, controller: c, isCopy: true, preparedBy: id }, 'exile'); this.log(`${this.name(id)} becomes prepared: ${this.player(c).name} may cast a copy of ${d.name}.`, { id, rule: '723.3c' }); this.dirty();
  },
  *unprepare(st, ctx) { for (const id of this.live(st.what, ctx)) if (this.obj(id)?.prepared) { this.obj(id).prepared = null; this.tidyPrepared(); this.log(`${this.name(id)} is no longer prepared.`); } },
  tidyPrepared() { let any = false; for (const id of [...this.s.zones.exile]) { const o = this.obj(id); if (o?.preparedBy != null && this.obj(o.preparedBy)?.prepared !== id) { this.s.zones.exile.splice(this.s.zones.exile.indexOf(id), 1); delete this.s.objs[id]; any = true; } } if (any) this.dirty(); return any; },
  // ---------- the rest ----------
  *graft(st, ctx) { const from = this.obj(ctx.self), to = ctx.it?.[0]; if (!(from?.counters['+1/+1'] > 0) || this.obj(to)?.zone !== 'battlefield' || !(yield* this.yes(ctx.you, `Move a +1/+1 counter from ${this.name(ctx.self)} onto ${this.name(to)}?`, { source: ctx.self }))) return; from.counters['+1/+1']--; this.dirty(); yield* this.addCounters([{ to, kind: '+1/+1', n: 1 }], { by: ctx.you }); },
  *exploit(st, ctx) {
    const l = this.permanents(parseFilter('creature'), ctx).filter(c => c.controller === ctx.you); if (!l.length) return; const r = yield* this.choose(ctx.you, 'sacrifice', `${ctx.src?.name || 'Exploit'}: sacrifice a creature?`, l.map(c => this.opt(c.id)), { min: 0, max: 1, always: true, source: ctx.self }); if (!r.length) return;
    const before = this.field(), gone = yield* this.sacrificeThese(ctx.you, r); if (Object.keys(gone).length) this.fire([{ type: 'exploits', id: ctx.self, ch: ctx.src, player: ctx.you }], before);
  },
  *mobilize(st, ctx) {
    const made = yield* this.makeTokens(ctx.you, readToken('1/1 red Warrior creature token').def, this.num(st.n, ctx), { tapped: true, attacking: this.obj(ctx.self)?.attacking ?? this.anyAttack(ctx.you) });
    if (made.length) this.s.delayed.push({ at: 'end', made: `${this.s.turn}/${this.s.step}`, controller: ctx.you, source: ctx.self, name: ctx.src?.name || 'Mobilize', ch: ctx.src, ability: { text: 'At the beginning of the next end step, sacrifice those tokens.', effect: { targets: [], steps: sp('sacMade', { ids: made }) } }, ctx: { you: ctx.you, self: ctx.self, it: [], map: {} } });
  },
  *sacMade(st, ctx) { yield* this.sacrificeThese(ctx.you, st.ids.filter(i => this.obj(i)?.zone === 'battlefield')); },
  *rampage(st, ctx) { const n = (([...this.field().values()].filter(c => this.obj(c.id).blocking?.includes(ctx.self)).length) - 1) * st.n; if (n > 0 && this.obj(ctx.self)?.zone === 'battlefield') this.addFx(ctx.you, ctx.self, [ctx.self], [{ layer: '7c', p: n, t: n }], 'eot'); },
  *backup(st, ctx) {
    const to = ctx.targets[0][0]; if (to == null) return; const l = (this.obj(ctx.self)?.def || ctx.src).abilities, at = l.findIndex(a => a.effect?.steps?.[0]?.fn === 'backup'); yield* this.addCounters([{ to, kind: '+1/+1', n: st.n }], { by: ctx.you });
    const more = l.slice(at + 1).filter(a => a.effect?.steps?.[0]?.fn !== 'backup' && !a.unknown); if (to !== ctx.self && more.length && this.obj(to)?.zone === 'battlefield') this.addFx(ctx.you, ctx.self, [to], more.map(a => ({ layer: 6, add: a })), 'eot');
  },
  *hideaway(st, ctx) {
    const me = this.player(ctx.you), ids = me.library.slice(0, st.n); if (!ids.length) return; const [k] = yield* this.choose(ctx.you, 'hide', 'Exile which one face down?', ids.map(i => this.opt(i)), { always: true, source: ctx.self });
    const m = yield* this.moveAll([{ id: +k, to: 'exile', faceDown: true, silent: true }]), o = this.obj(ctx.self), rest = ids.filter(i => i !== +k); this.shuffleList(rest); for (const i of rest) this.relocate(i, 'library'); this.dirty();
    if (o) (o.hidden ||= []).push(m[k]); this.log(`${me.name} hides a card away.`, { rule: '702.75a', secret: ctx.you, secretText: `You hide ${this.obj(m[k])?.def.name}.` });
  },
  *playHidden(st, ctx) {
    const src = this.obj(ctx.self), id = src?.hidden?.find(i => this.obj(i)?.zone === 'exile'), p = ctx.you; if (id == null) return; const o = this.obj(id), me = this.player(p); o.faceDown = false; this.dirty();
    if (o.def.types.includes('land')) { if (this.s.active !== p || me.landPlays >= 1 + me.extraLands + this.playerRule('extraLand', p)) { o.faceDown = true; this.dirty(); this.log('It is a land, and no land can be played now.', { rule: '305.3', secret: p, secretText: 'It is a land, and you can\'t play one now.' }); return; } yield* this.playLand(p, id, 0); return; }
    if (this.whyNotCast(p, id, 0, { free: true })) { o.faceDown = true; this.dirty(); return; } yield* this.cast(p, id, { free: true });
  },
  *unattach(st, ctx) { const o = this.obj(ctx.self); if (o?.attachedTo != null) { this.log(`${this.name(ctx.self)} comes off ${this.name(o.attachedTo)}.`); o.attachedTo = null; o.ts = this.s.ts++; this.dirty(); } },
  *recolor(st, ctx) { const l = this.live(st.what, ctx); if (l.length) this.addFx(ctx.you, ctx.self, l, [{ layer: 5, colors: st.colors }], 'eot'); },
  *pumpEither(st, ctx) { const say = x => x.map(n => (n < 0 ? '' : '+') + n).join('/'), l = this.live(st.what, ctx); if (!l.length) return; const [k] = yield* this.choose(ctx.you, 'mode', `${this.name(l[0])} gets`, [{ key: 'a', label: say(st.a) }, { key: 'b', label: say(st.b) }]); this.addFx(ctx.you, ctx.self, l, [{ layer: '7c', p: st[k][0], t: st[k][1] }], 'eot'); },
  *getCounter(st, ctx) { this.player(ctx.you)[st.kind] ||= 0; this.playerCounters(ctx.you, st.kind, 1, ctx.you); },
  *nextCast(st, ctx) { this.s.delayed.push({ nextCast: st.filter, turn: this.s.turn, controller: ctx.you, source: ctx.self, name: ctx.src?.name || '', ch: ctx.src, ability: { text: `That spell enters with ${st.n} additional ${st.kind} counters on it.`, effect: { targets: [], steps: sp('richer', { kind: st.kind, n: st.n }) } } }); },
  *richer(st, ctx) { const o = this.obj(ctx.it?.[0]); if (o) (o.richer ||= []).push({ kind: st.kind, n: st.n }); },
  *recruit(st, ctx) { yield* this.draw(ctx.you, 1); const h = this.player(ctx.you).hand; if (!h.length) return; const r = yield* this.choose(ctx.you, 'discard', 'Discard a card', h.map(i => this.opt(i))), land = this.ch(r[0]).types.includes('land'); yield* this.discard(ctx.you, r); if (!land) yield* this.makeTokens(ctx.you, readToken('1/1 white Human Soldier creature token').def, 1); },
  *imprint(st, ctx) { const l = this.player(ctx.you).hand.filter(i => matches({ ...st.filter, card: undefined }, this.ch(i), { you: ctx.you })); if (!l.length) return; const r = yield* this.choose(ctx.you, 'exile', 'Exile which card?', l.map(i => this.opt(i)), { source: ctx.self }), m = yield* this.moveAll([{ id: r[0], to: 'exile' }]), o = this.obj(ctx.self); if (o?.zone === 'battlefield') o.imprint = m[r[0]]; },
  *castImprint(st, ctx) {
    const id = (this.obj(ctx.self) || {}).imprint, c = this.obj(id), p = ctx.you; if (c?.zone !== 'exile') return; const copy = this.make({ cardId: this.s.nextCard++, def: c.def, defs: c.defs, owner: p, controller: p, isCopy: true }, 'exile'), drop = () => { if (!this.obj(copy)) return; const l = this.s.zones.exile; l.splice(l.indexOf(copy), 1); delete this.s.objs[copy]; this.dirty(); };
    if (!this.whyNotCast(p, copy, 0, { free: true }) && (yield* this.yes(p, `Cast a copy of ${c.def.name} without paying its mana cost?`, { cards: [id] }))) yield* this.cast(p, copy, { free: true }); drop();
  },
  *grind(st, ctx) { const p = ctx.targets[st.i][0], i = +String(p).slice(1); for (let k = 0; k < 500; k++) { const cs = this.player(i).library.slice(0, st.n).map(x => this.ch(x).colors); if (!cs.length) return; yield* this.mill(i, st.n); if (cs.length < 2 || !cs[0].some(c => cs[1].includes(c))) return; } },
  *helm(st, ctx) {
    const i = +String(ctx.targets[st.i][0]).slice(1), hit = []; let n = 0; if (!ctx.x) return;
    for (let guard = 0; guard < 1000 && n < ctx.x && !hit.length && this.player(i).library.length; guard++) for (const id of Object.values(yield* this.mill(i, 1))) if (this.obj(id)?.zone === 'graveyard') { n++; if (this.ch(id).types.includes('creature')) hit.push(id); }
    if (!hit.length) return; if (this.obj(ctx.self)?.zone === 'battlefield') yield* this.sacrificeThese(ctx.you, [ctx.self]); yield* this.moveAll([{ id: hit[0], to: 'battlefield', controller: ctx.you }]);
  },
  *raptor(st, ctx) { const to = ctx.it?.[0], c = this.field().get(to); if (!c) return; const n = yield* this.damage([{ source: this.ch(ctx.self) || ctx.src, to, n: st.n }]); if (n && (c.subtypes.includes(st.sub) || c.allTypes) && this.obj(ctx.self)?.zone === 'battlefield') this.addFx(ctx.you, ctx.self, [ctx.self], [{ layer: '7c', p: st.p, t: st.t }], 'eot'); },
  *sageTurns(st, ctx) { for (let k = Math.floor((ctx.removed || 0) / 5); k > 0; k--) this.s.extraTurns.push(ctx.you); },
};
