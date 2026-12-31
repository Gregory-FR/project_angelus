// What only comes up with more than two players: votes, tempting offers, joining forces, "for each opponent", and who
// was attacked. The first half reads the wording, the second half carries it out. Never "the opponent": always which one.
import { parseFilter, toNumber } from './filter.js';
import { ref, readToken, parseCond, parseCost, sentence, clause, cap, isPlayers } from './oracle.js';
const R = (re, fn) => [re, fn], sp = (fn, more = {}) => [{ do: 'special', fn, ...more }], isPlayer = k => typeof k === 'string' && /^p\d+$/.test(k), pk = i => 'p' + i;
const lines = s => s.split(/(?<=\.)\s+|\n+/).map(x => x.trim().replace(/\.$/, '')).filter(Boolean);

// ---------- reading ----------
/** "they may return a creature card from their graveyard" -> the same said to that player: "return a creature card from your graveyard" */
const asYou = s => s.replace(/\bthey control\b/gi, 'you control').replace(/\bthey own\b/gi, 'you own').replace(/\btheir\b/g, 'your').replace(/\bthey\b/g, 'you');
/** Instructions one other player carries out. Null when they'd need targets, which only the one who cast it chooses. */
function asPlayer(s) { const q = { targets: [] }, st = sentence(cap(asYou(s)), q, []); return st && !q.targets.length ? st : null; }
const doAll = (list, p, before = []) => { const out = []; for (const s of list) { const st = sentence(s, p, [...before, ...out]); if (!st) return null; out.push(...st); } return out; };

function votes(m, p) {
  const secret = !!m[1], what = m[2], rest = lines(m[3]), steps = []; let options = null, filter = null; if (secret !== /votes are revealed$/i.test(m[0].slice(0, m[0].length - m[3].length).replace(/\.\s*$/, ''))) return null;
  if (/^[a-z]+(?:, [a-z]+)*,? or [a-z]+$/.test(what)) options = what.split(/, or |, | or /); else { const f = what.match(/^an? (.+)$/i), g = f && parseFilter(f[1]); if (!g || g.spell || g.card) return null; filter = g; }
  for (let s of rest) {
    let q; s = s.replace(/^then /i, '');
    if ((q = s.match(/^if ([a-z]+) gets more votes( or the vote is tied)?, (.+)$/i)) && options?.includes(q[1].toLowerCase())) { const st = sentence(cap(q[3]), p, steps); if (!st) return null; steps.push(...sp('ifVoted', { option: q[1].toLowerCase(), others: options.filter(o => o !== q[1].toLowerCase()), tied: !!q[2], steps: st })); continue; }
    if ((q = s.match(/^for each ([a-z]+) vote, choose a permanent owned by the voter and gain control of it$/i))) { steps.push(...sp('takeFromVoters', { option: q[1].toLowerCase() })); continue; }
    if ((q = s.match(/^((?:each opponent|you) )?(.+? for each [a-z]+ vote) and (.+? for each [a-z]+ vote)$/i))) { const a = sentence(cap((q[1] || '') + q[2]), p, steps), b = a && sentence(cap((q[1] || '') + q[3]), p, steps); if (b) { steps.push(...a, ...b); continue; } }
    if ((q = s.match(/^for each ([a-z]+) vote, (.+)$/i)) && options?.includes(q[1].toLowerCase())) { const st = sentence(cap(q[2]), p, steps); if (!st || /"ref":"it"/.test(JSON.stringify(st))) return null; steps.push(...sp('repeat', { n: { votes: q[1].toLowerCase() }, steps: st })); continue; }
    if (filter) s = s.replace(/\beach (?:permanent|creature|artifact) with the most votes(?: or tied for most votes)?/i, 'them');
    const st = sentence(cap(s), p, steps); if (!st) return null; steps.push(...st);
  }
  return sp('vote', { options, filter, say: what, secret, steps });
}
/** Whole texts. Each gives steps, or null when a part isn't understood. */
export const WHOLE = [
  R(/^(?:starting with you, )?each player (secretly )?votes? for (.+?)(?:, then those votes are revealed)?\.\s+([^]+)$/i, votes),
  // tempting offer (it has no rule of its own; the text says it all)
  R(/^([^]+?)\.\s+(?:then )?each opponent may (.+?)\. for each opponent who (?:does|searches a library this way), (.+?)\.?$/i, (m, p) => { const a = doAll(lines(m[1]), p); if (!a || p.targets.length) return null; const b = asPlayer(m[2]), c = b && doAll([cap(m[3])], p, a); return c && !p.targets.length ? [...a, ...sp('offer', { who: { ref: 'opponents' }, text: m[2], steps: b, then: c })] : null; }),
  // join forces
  R(/^(?:starting with you, each player|each player,? starting with you,?) may pay any amount of mana\. (.+?), where x is the total amount of mana paid this way(,.+)?\.?$/i, (m, p) => { const st = sentence(m[1] + (m[2] || ''), p, [{ do: 'x' }]); return st && /"x":true|"X"/.test(JSON.stringify(st)) ? sp('joinForces', { steps: st }) : null; }),
];
/** "for each opponent, destroy up to one target creature that player controls": one target for each of them at most. */
export function forOpponents(s, p) {
  let m;
  if ((m = s.match(/\b(up to one )?target ((?:(?!target).)+?) (that (?:player|opponent) controls|from that (?:player|opponent)'s graveyard)/i))) {
    const grave = /graveyard/i.test(m[3]), f = parseFilter(m[2] + (grave ? '' : ' an opponent controls')); if (!f || f.spell || !!f.card !== grave) return null;
    const rest = s.slice(0, m.index) + 'them' + s.slice(m.index + m[0].length); if (/\btarget\b|that (?:player|opponent)|\bits?\b/i.test(rest)) return null;
    const n = p.targets.length, st = clause(rest, p); if (!st || p.targets.length !== n) return null;
    p.targets.push({ min: m[1] ? 0 : 'each', max: 99, apart: true, filter: f, zone: grave ? 'graveyard' : 'battlefield', whose: grave ? 'opp' : null, text: `${m[1] ? 'up to ' : ''}one target ${m[2]} for each opponent` });
    const put = v => Array.isArray(v) ? v.map(put) : !v || typeof v !== 'object' ? v : v.ref === 'it' && v.many ? { ref: 'target', i: n } : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'token' ? x : put(x)]));
    const out = put(st), many = x => ['destroy', 'exile', 'exileUntil', 'control', 'tap', 'untap', 'toHand', 'toLibrary', 'putOnto', 'damage'].includes(x.do) || x.fn === 'goad'; if (out.every(many)) return out;
    return out.every(x => x.do === 'tokenCopy') ? sp('oneByOne', { i: n, steps: out }) : null;
  }
  if (/\btarget\b/i.test(s)) return null;
  // one after the other, with "that player" for the one whose turn it is
  if ((m = s.match(/^(?:you )?create (a|an|one|two) (.+?) that(?:'s| are) (tapped and )?attacking that (?:player|opponent)(?: or a planeswalker they control)?$/i))) { const t = readToken(m[2]); return t && sp('eachOther', { steps: sp('attackToken', { token: t, n: toNumber(m[1]) ?? 1, tapped: !!m[3], walkers: /planeswalker/i.test(m[0]) }) }); }
  if ((m = s.match(/^(.+?) unless that (?:player|opponent) (pays|sacrifices|discards) (.+)$/i)) && !/, then |, and | and /i.test(m[1])) { const c = parseCost(cap(`${m[2].replace(/s$/, '')} ${m[3]}`.replace(/^pay (?=\{)/i, '').replace(/ of their choice$/i, ''))), a = sentence(cap(m[1]), p, []); return a && c ? sp('eachOther', { steps: sp('theyPay', { who: { ref: 'thatPlayer' }, cost: c, text: cap(`${m[2].replace(/s$/, '')} ${m[3]}`), no: a }) }) : null; }
  if (/ unless /i.test(s)) return null; const n = p.targets.length, st = sentence(cap(s), p, []); if (!st || p.targets.length !== n) return null; return sp('eachOther', { steps: st });
}
/** What somebody is like, said about them: "has two or fewer cards in hand", "controls more lands than you". */
function likeThis(s) {
  let m; if ((m = s.match(/^(?:has|have) (more|less|fewer) (life|cards in (?:their )?hand) than you$/i))) return { than: /life/i.test(m[2]) ? 'life' : 'hand', more: /more/i.test(m[1]) };
  if ((m = s.match(/^controls (more|fewer) (.+?) than you$/i))) { const f = parseFilter(m[2]); return f && !f.card && !f.spell ? { than: 'field', filter: f, more: /more/i.test(m[1]) } : null; }
  const c = parseCond(s.replace(/^has\b/i, 'you have').replace(/^controls\b/i, 'you control').replace(/ in their hand$/i, ' in hand').replace(/^you have one or fewer cards/i, 'you have 1 or fewer cards')); return c && { cond: c };
}
export function manyEach(s) {
  let m;
  if ((m = s.match(/^time you've cast (your|a) commander from the command zone this game$/i))) return { cmdCasts: true };
  if ((m = s.match(/^([a-z]+) vote$/))) return { votes: m[1] };
  if ((m = s.match(/^opponent you attacked(?: with a creature)? this (combat|turn)$/i))) return { attacked: m[1].toLowerCase() };
  if (/^(?:opponent you're attacking|player being attacked|player you're attacking)$/i.test(s)) return { attacked: 'now' };
  if ((m = s.match(/^(opponent|player) (?:who |that )(.+)$/i))) { const w = likeThis(m[2]); return w && { players: /opp/i.test(m[1]) ? 'opp' : 'any', like: w }; }
  return null;
}
export const manyCond = [
  R(/^there is no monarch$/i, () => ({ c: 'noMonarch' })),
  R(/^~ is in the command zone or on the battlefield$/i, () => ({ c: 'eminence' })),
];
export const manyClauses = [
  R(/^each other player (?!may )(.+)$/i, (m, p) => clause('each opponent ' + m[1], p)), // everybody is everybody else's opponent here (102.3)
  R(/^each player returns (?:each|all) creature cards? from their graveyard to the battlefield$/i, () => sp('allReturn')),
  R(/^copy (?:it|this spell|~) for (each time you've cast your commander from the command zone this game)$/i, () => [{ do: 'copySpell', what: { ref: 'self' }, amount: { cmdCasts: true } }]),
  R(/^each (opponent|other player|player) may (.+)$/i, (m, p) => { const st = asPlayer(m[2]); return st && sp('offer', { who: { ref: /^player/i.test(m[1]) ? 'players' : 'opponents' }, text: m[2], steps: st, then: [] }); }),
  R(/^(target opponent|target player|that player|defending player|its controller) becomes the monarch$/i, (m, p) => { const r = ref(m[1], p); return r && sp('makeMonarch', { who: r }); }),
  R(/^the (?:player|opponent) to your (left|right) gains control of (~|it|that creature|target .+)$/i, (m, p) => { const r = ref(m[2], p); return r && !isPlayers(r) ? sp('passOn', { side: m[1].toLowerCase(), what: r }) : null; }),
  R(/^(that player|its controller|they) gains? control of (~|it|target .+)$/i, (m, p) => { const w = ref(/^they$/i.test(m[1]) ? 'that player' : m[1], p), r = ref(m[2], p); return w && r && !isPlayers(r) ? sp('handOver', { who: w, what: r }) : null; }),
];
/** "Do this. If that's so, do something else instead." Only one of the two happens (614.15). */
export const manyJoined = [
  R(/^([^]+?)\.\s+if ([^,]+), (?:instead (.+?)|(.+?) instead)\.?$/i, (m, p) => {
    if (/ instead\b/i.test(m[1]) || /^if |\n/i.test(m[1]) || lines(m[1]).length > 1) return null; const c = parseCond(m[2]); if (!c) return null; const n = p.targets.length, no = sentence(m[1], p, []); if (!no || no.some(x => x.do === 'mana')) return null; const k = p.targets.length;
    let s = m[3] || m[4]; if (/\btarget\b/i.test(s)) return null;
    if (k > n) { const it = no.length === 1 && no[0].do === 'damage' && s.match(/^(?:it|~) deals (\w+) damage$/i), a = it && toNumber(it[1]); if (a == null || a === undefined || it === null || it === false) return null; return sp('either', { cond: c, yes: [{ ...no[0], amount: a }], no }); }
    const yes = sentence(cap(s), p, []); return yes && p.targets.length === k && !/"ref":"it"/.test(JSON.stringify(yes)) ? sp('either', { cond: c, yes, no }) : null;
  }),
];
export const manyRules = [
  R(/^while voting, you (?:get an additional vote|may vote an additional time)$/i, () => ({ q: 'extraVote', who: 'you' })),
];
export function manyKeyword(line) {
  let m; const text = line; line = line.replace(/\.$/, '');
  if (/^undaunted$/i.test(line)) return [{ kind: 'selfCost', times: 1, amount: { opponents: true }, text }]; // 702.125
  if (/^~ can be your commander$/i.test(line)) return [{ kind: 'keyword', k: 'can be your commander', text }]; // 903.3: for building a deck
  if (/^partner—[A-Z][A-Za-z' &-]+$/i.test(line)) return [{ kind: 'keyword', k: 'partner', text }]; // 702.124: for building a deck
  if ((m = line.match(/^partner with (.+)$/i))) { const a = [{ kind: 'keyword', k: 'partner', text }], t = { min: 1, max: 1, player: 'any', text: 'target player' }; // 702.124j
    return [...a, { kind: 'triggered', trig: { on: ['enters'], s: { self: true } }, text, effectText: `Target player may search their library for a card named ${m[1]}, reveal it, put it into their hand, then shuffle.`, effect: { targets: [t], steps: sp('findPartner', { name: m[1], who: { ref: 'target', i: 0 } }) } }]; }
  return null;
}

// ---------- doing ----------
export const manySteps = {
  /** Who this player attacked: in this combat, this turn, or who is under attack now. Attacking a planeswalker isn't attacking its player. */
  attackedBy(p, when) {
    if (when === 'combat') return this.s.combat?.hit?.by === p ? this.s.combat.hit.who : []; if (when === 'turn') return this.s.did[p]?.hit || [];
    return [...new Set([...this.field().values()].filter(c => isPlayer(c.attacking)).map(c => +c.attacking.slice(1)))];
  },
  /** The candidates for "one for each opponent", by the player they belong to. */
  byOwner(keys) { const g = new Map(); for (const k of keys) { const o = this.obj(k), w = isPlayer(k) ? +k.slice(1) : o.zone === 'battlefield' ? this.ch(k).controller : o.owner; g.set(w, [...(g.get(w) || []), k]); } return g; },
  isLike(l, p, ctx) {
    if (l.cond) return this.cond(l.cond, { ...ctx, you: p }); const you = ctx.you, n = i => l.than === 'life' ? this.player(i).life : l.than === 'hand' ? this.player(i).hand.length : this.permanents(l.filter, { you: i }).filter(c => c.controller === i).length; return l.more ? n(p) > n(you) : n(p) < n(you);
  },
  manyNum(a, ctx) {
    if (a.cmdCasts) return Object.values(this.player(ctx.you).cmdCasts).reduce((x, y) => x + y, 0);
    if (a.votes) return ctx.votes?.[a.votes] || 0; if (a.attacked) return this.attackedBy(ctx.you, a.attacked).length;
    if (a.players) return (a.players === 'opp' ? this.opponents(ctx.you) : this.order()).filter(p => this.isLike(a.like, p, ctx)).length; return null;
  },
  /** 701.38: everybody votes in turn order, starting with this ability's controller. Secret votes are shown when all are in. */
  *vote(st, ctx) {
    const you = ctx.you, cast = [], n = {}; const options = () => st.options ? st.options.map(o => ({ key: o, label: cap(o) })) : this.permanents(st.filter, ctx).map(c => this.opt(c.id)); if (!options().length) return;
    for (const p of this.order(you)) for (let k = 1 + this.playerRule('extraVote', p); k > 0; k--) {
      const so = st.secret ? '' : cast.length ? ` So far: ${cast.map(([w, v]) => `${this.player(w).name} ${isNaN(v) ? v : this.name(v)}`).join(', ')}.` : '', [v] = yield* this.choose(p, 'vote', `Vote for ${st.options ? st.say : 'a permanent'}.${so}`, options(), { always: true, after: st.steps, ctx: { ...ctx, votes: { ...n } }, source: ctx.self });
      cast.push([p, v]); n[v] = (n[v] || 0) + 1; if (!st.secret) this.log(`${this.player(p).name} votes for ${st.options ? v : this.name(v)}.`, { player: p, rule: '701.38a' });
    }
    if (st.secret) this.log(`The votes: ${cast.map(([w, v]) => `${this.player(w).name} ${st.options ? v : this.name(v)}`).join(', ')}.`);
    const top = Math.max(...Object.values(n)); ctx.votes = n; ctx.cast = cast; if (!st.options) ctx.it = Object.keys(n).filter(k => n[k] === top).map(Number); yield* this.steps(st.steps, ctx);
  },
  *ifVoted(st, ctx) { if (this.voted(st, ctx.votes)) yield* this.steps(st.steps, ctx); },
  voted(st, v = {}) { const mine = v[st.option] || 0, best = Math.max(0, ...st.others.map(o => v[o] || 0)); return mine > best || st.tied && mine === best; },
  *repeat(st, ctx) { for (let k = Math.max(0, this.num(st.n, ctx)); k > 0; k--) yield* this.steps(st.steps, ctx); },
  /** All answer first, in turn order; then those who said yes do it. */
  *offer(st, ctx) {
    const ps = this.playersOf(st.who, ctx).filter(p => !this.player(p).lost), yes = []; for (const p of ps) if (yield* this.yes(p, `${cap(asYou(st.text))}?`, { source: ctx.self, step: { do: 'may', steps: st.steps, then: [] }, ctx: { ...ctx, you: p, that: p, it: [] } })) yes.push(p); else this.log(`${this.player(p).name} says no.`);
    for (const p of yes) yield* this.steps(st.steps, { ...ctx, you: p, that: p, it: [], targets: undefined }); for (const _ of yes) { void _; yield* this.steps(st.then, ctx); }
  },
  *joinForces(st, ctx) {
    let all = 0; for (const p of this.order(ctx.you)) {
      let max = 0; const can = n => this.affordable(p, { pips: [], generic: n, phyrexian: [], life: 0 }, null, true); while (max < 60 && can(max + 1)) max++; if (!max) continue;
      const a = yield* this.ask({ kind: 'number', what: 'join', player: p, title: `Pay how much mana? Paid so far: ${all}.`, min: 0, max }); if (!a?.n) continue;
      if (yield* this.payMana(p, { pips: [], generic: a.n, phyrexian: [], life: 0 }, `Pay {${a.n}}`)) { all += a.n; this.log(`${this.player(p).name} pays ${a.n}.`, { player: p }); }
    }
    yield* this.steps(st.steps, { ...ctx, x: all });
  },
  *eachOther(st, ctx) { for (const p of this.opponents(ctx.you)) { ctx.that = p; yield* this.steps(st.steps, ctx); } },
  *attackToken(st, ctx) {
    const d = this.sized(st.token.def, ctx.x ?? 0), walkers = st.walkers ? this.permanents(parseFilter('planeswalker'), ctx).filter(c => c.controller === ctx.that).map(c => this.opt(c.id)) : []; let at = this.s.combat && this.s.active === ctx.you ? pk(ctx.that) : null;
    if (at && walkers.length) [at] = yield* this.choose(ctx.you, 'attackWhat', 'What does the token attack?', [this.opt(at), ...walkers]); ctx.it = yield* this.makeTokens(ctx.you, d, st.n, { tapped: st.tapped || st.token.tapped, attacking: at });
  },
  *oneByOne(st, ctx) { for (const k of ctx.targets?.[st.i] || []) { const targets = [...ctx.targets]; targets[st.i] = [k]; yield* this.steps(st.steps, { ...ctx, targets }); } },
  /** For each vote, with "the voter" for whoever cast it: choose something that player owns and take it. */
  *takeFromVoters(st, ctx) { for (const [w, v] of ctx.cast || []) if (v === st.option) { const l = [...this.field().values()].filter(c => c.owner === w); if (!l.length) continue; const [k] = yield* this.choose(ctx.you, 'pick', `Gain control of which permanent that ${this.player(w).name} owns?`, l.map(c => this.opt(c.id))); if (k != null) this.giveTo(ctx.you, [k], ctx); } },
  /** Everybody's creature cards come back together. */
  *allReturn(st, ctx) { const l = this.order().flatMap(p => this.player(p).graveyard.filter(i => this.ch(i).types.includes('creature')).map(id => ({ id, to: 'battlefield', controller: p }))); if (l.length) yield* this.moveAll(l, ctx); },
  *either(st, ctx) { yield* this.steps(this.cond(st.cond, ctx) ? st.yes : st.no, ctx); },
  *makeMonarch(st, ctx) { for (const p of this.playersOf(st.who, ctx)) this.becomeMonarch(p); },
  *passOn(st, ctx) { const l = this.order(ctx.you).filter(p => p !== ctx.you), to = st.side === 'left' ? l[0] : l.at(-1); if (to !== undefined) this.giveTo(to, this.objsOf(st.what, ctx), ctx); },
  *handOver(st, ctx) { const [to] = this.playersOf(st.who, ctx); if (to !== undefined) this.giveTo(to, this.objsOf(st.what, ctx), ctx); },
  giveTo(to, ids, ctx) { const l = ids.filter(i => this.obj(i)?.zone === 'battlefield'); if (!l.length) return; this.addFx(to, ctx.self, l, [{ layer: 2, control: to }], null); this.field(); for (const i of l) this.log(`${this.player(to).name} gains control of ${this.name(i)}.`); },
  *findPartner(st, ctx) { for (const p of this.playersOf(st.who, ctx)) if (yield* this.yes(p, `Search your library for ${st.name}?`)) yield* this.search(p, { do: 'search', say: `for ${st.name}`, filter: { alts: [{ types: [], subs: [] }], name: st.name }, amount: 1, to: 'hand', reveal: true }, ctx); },
};
