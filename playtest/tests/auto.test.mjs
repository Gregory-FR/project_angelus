// The computer player in positions where there's one sensible thing to do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table, lands, card, Game } from './helper.mjs';
import { autoAnswer, randomAnswer } from '../engine/auto.js';
import { rng } from '../tools/rng.mjs';
const eq = assert.equal, L = lands;
autoAnswer.trouble = e => { throw e; };
/** Everybody plays by themselves until `stop` says so, or a step comes up. */
const run = (t, stop, most = 300) => { const r = rng(1); while (t.g.decision && !stop(t.g.decision, t.g) && most--) t.g.answer(autoAnswer(t.g, r)); assert.ok(most > 0, 'it goes on and on'); return t; };
const until = step => (q, g) => g.s.step === step || g.s.over, answer = t => autoAnswer(t.g, rng(1));
const attacks = (t, who = 0) => { run(t, q => q.kind === 'attack' && q.player === who); return Object.keys(answer(t).attacks).map(k => t.g.name(+k)).sort(); };
const blocks = (t, map) => { t.attack(map); while (t.q.kind === 'priority') t.act({ do: 'pass' }); eq(t.q.kind, 'block'); return Object.entries(answer(t).blocks).map(([b, a]) => `${t.g.name(+b)} > ${a.map(k => t.g.name(k))}`).sort(); };
const targets = (t, name) => { run(t, (q, g) => g.s.zones.stack.length && g.name(g.s.zones.stack.at(-1)) === name && q.kind === 'priority' && g.obj(g.s.zones.stack.at(-1)).targets); return t.g.obj(t.g.s.zones.stack.at(-1)).targets.flat().map(k => t.g.name(k)).join(); };

test('lethal on the table is taken', () => {
  const t = table([{ field: ['Grizzly Bears', 'Hill Giant', 'Air Elemental'] }, { life: 6, field: ['Colossal Dreadmaw'] }]);
  run(t, (q, g) => g.s.over || g.s.turn > 1); eq(t.g.s.over?.winner, 0);
});
test('burn to the face when it wins, not at a creature', () => {
  const t = table([{ field: ['Mountain'], hand: ['Lightning Bolt'] }, { life: 3, field: ['Serra Angel'] }]); run(t, (q, g) => g.s.over || g.s.turn > 1); eq(t.g.s.over?.winner, 0);
});
test('a 2/2 doesn\'t attack into a 4/4', () => { assert.deepEqual(attacks(table([{ field: ['Grizzly Bears'] }, { field: ['Air Elemental'] }])), []); });
test('a 4/4 flyer attacks past creatures that can\'t block it', () => { assert.deepEqual(attacks(table([{ field: ['Air Elemental', 'Giant Spider'] }, { field: ['Hill Giant'] }])), ['Air Elemental']); });
test('nobody stays home when the others have no creatures', () => { assert.deepEqual(attacks(table([{ field: ['Grizzly Bears', 'Hill Giant'] }, {}])), ['Grizzly Bears', 'Hill Giant']); });
test('it doesn\'t attack with everything when the swing back would kill it', () => { assert.deepEqual(attacks(table([{ life: 3, field: ['Colossal Dreadmaw'] }, { life: 20, field: ['Hill Giant'] }])), []); });
test('several opponents: the one that can be finished is attacked', () => {
  const t = table([{ field: ['Hill Giant', 'Grizzly Bears'] }, { life: 20 }, { life: 5 }, { life: 20 }]); run(t, q => q.kind === 'attack'); assert.deepEqual([...new Set(Object.values(answer(t).attacks))], ['p2']);
});
test('several opponents: a creature goes where nobody can block it well', () => { const t = table([{ field: ['Hill Giant'] }, { field: ['Colossal Dreadmaw'] }, {}, { field: ['Colossal Dreadmaw'] }]); run(t, q => q.kind === 'attack'); assert.deepEqual(Object.values(answer(t).attacks), ['p2']); });

test('no chump block at a healthy life total', () => { assert.deepEqual(blocks(table([{ field: ['Colossal Dreadmaw', 'Hill Giant'] }, { field: ['Grizzly Bears'] }]), { 'Hill Giant': 'p1' }), []); });
test('a chump block when it would die otherwise', () => { assert.deepEqual(blocks(table([{ field: ['Hill Giant'] }, { life: 3, field: ['Grizzly Bears'] }]), { 'Hill Giant': 'p1' }), ['Grizzly Bears > Hill Giant']); });
test('two chump blocks when one isn\'t enough', () => { const t = table([{ field: ['Hill Giant', 'Centaur Courser'] }, { life: 3, field: ['Llanowar Elves', 'Grizzly Bears'] }]); eq(blocks(t, { 'Hill Giant': 'p1', 'Centaur Courser': 'p1' }).length, 2); });
test('a good block is made: the attacker dies, the blocker lives', () => { assert.deepEqual(blocks(table([{ field: ['Grizzly Bears'] }, { field: ['Llanowar Elves', 'Hill Giant'] }]), { 'Grizzly Bears': 'p1' }), ['Hill Giant > Grizzly Bears']); });
test('menace gets two blockers or none', () => { const b = blocks(table([{ field: ['Boggart Brute'] }, { life: 3, field: ['Grizzly Bears', 'Llanowar Elves'] }]), { 'Boggart Brute': 'p1' }); eq(b.length, 2); });

test('removal goes to the best creature of an opponent', () => { eq(targets(table([{ field: [...L(3, 'Swamp'), 'Shivan Dragon'], hand: ['Murder'] }, { field: ['Grizzly Bears', 'Serra Angel', 'Llanowar Elves'] }]), 'Murder'), 'Serra Angel'); });
test('damage goes to something it kills', () => { eq(targets(table([{ field: ['Mountain'], hand: ['Lightning Bolt'] }, { field: ['Colossal Dreadmaw', 'Hill Giant', 'Llanowar Elves'] }]), 'Lightning Bolt'), 'Hill Giant'); });
test('a forced trigger picks an opponent\'s creature; and it isn\'t played just to kill itself', () => {
  eq(targets(table([{ field: L(4, 'Mountain'), hand: ['Flametongue Kavu'] }, { field: ['Hill Giant', 'Llanowar Elves'] }]), 'Flametongue Kavu'), 'Hill Giant');
  const t = run(table([{ field: L(4, 'Mountain'), hand: ['Flametongue Kavu'] }, {}]), (q, g) => g.s.turn > 1); eq(t.where('Flametongue Kavu'), 'hand');
});
test('it never aims its own damage at itself', () => {
  for (let seed = 1; seed < 9; seed++) { const t = table([{ field: [...L(6, 'Mountain'), 'Prodigal Pyromancer'], hand: ['Lightning Bolt', 'Shock', 'Lightning Strike'] }, { field: seed % 2 ? ['Colossal Dreadmaw'] : [] }], { seed }); run(t, (q, g) => g.s.turn > 6 || g.s.over, 900); assert.doesNotMatch(t.log(), /Ana (casts|uses).*targeting Ana/); eq(t.life(0) > 0, true); }
});
test('Pacifism on theirs, Rancor on its own', () => {
  eq(targets(table([{ field: [...L(2, 'Plains'), 'Grizzly Bears'], hand: ['Pacifism'] }, { field: ['Serra Angel', 'Llanowar Elves'] }]), 'Pacifism'), 'Serra Angel');
  eq(targets(table([{ field: ['Forest', 'Grizzly Bears'], hand: ['Rancor'] }, { field: ['Serra Angel'] }]), 'Rancor'), 'Grizzly Bears');
});
test('Giant Growth waits for blocks and then wins the fight', () => {
  const t = table([{ field: ['Forest', 'Grizzly Bears'], hand: ['Giant Growth'] }, { field: ['Centaur Courser'] }]); t.attack({ 'Grizzly Bears': 'p1' }); t.block({ 'Centaur Courser': 'Grizzly Bears' }); run(t, (q, g) => g.s.turn > 1 || g.s.step === 'main2');
  eq(t.where('Centaur Courser'), 'graveyard'); eq(t.where('Grizzly Bears'), 'battlefield');
});
test('a boost saves its creature from damage on the stack', () => { const t = table([{ field: ['Mountain'], hand: ['Shock'] }, { field: ['Forest', 'Grizzly Bears'], hand: ['Giant Growth'] }]).cast('Shock', 'Grizzly Bears'); t.pass(); run(t, (q, g) => !g.s.zones.stack.length); eq(t.where('Grizzly Bears'), 'battlefield'); });

test('counterspells are kept for real threats', () => {
  const field = [{ field: [...L(6, 'Plains')], hand: ['Serra Angel', 'Savannah Lions'] }, { field: L(2, 'Island'), hand: ['Counterspell'] }];
  let t = table(field).cast('Savannah Lions').pass(); eq(answer(t).do, 'pass'); t = table(field).cast('Serra Angel').pass(); assert.match(answer(t).do, /^cast:/);
});
test('it doesn\'t counter a friend of nobody: its own spells are left alone', () => { const t = run(table([{ field: L(5, 'Island'), hand: ['Cloudkin Seer', 'Counterspell'] }, {}]), (q, g) => g.s.turn > 1); eq(t.where('Cloudkin Seer'), 'battlefield'); eq(t.where('Counterspell'), 'hand'); });
test('a land every turn, in the colour it needs', () => {
  const t = run(table([{ field: ['Forest'], hand: ['Forest', 'Mountain', 'Lightning Bolt', 'Goblin Piker', 'Hill Giant'] }, {}]), (q, g) => g.s.step !== 'main1'); assert.match(t.log(), /Ana plays Mountain/); eq(t.where('Goblin Piker'), 'battlefield');
});
test('it spends its mana well: the five-drop, not the two-drop', () => { const t = run(table([{ field: L(5, 'Island'), hand: ['Wind Drake', 'Air Elemental'] }, {}]), (q, g) => g.s.turn > 1); eq(t.where('Air Elemental'), 'battlefield'); eq(t.where('Wind Drake'), 'hand'); });
test('mulligans: no lands and all lands go back, a normal hand stays', () => {
  const hand = names => { const g = new Game({ players: [{ name: 'Ana', deck: names.map(card) }, { name: 'Ben', deck: Array(7).fill(card('Forest')) }], seed: 1, first: 0 }); return autoAnswer(g).pick[0]; };
  eq(hand([...L(7)]), 'mulligan'); eq(hand(Array(7).fill('Grizzly Bears')), 'mulligan'); eq(hand([...L(3), 'Grizzly Bears', 'Centaur Courser', 'Giant Growth', 'Colossal Dreadmaw']), 'keep'); eq(hand(['Forest', ...Array(6).fill('Colossal Dreadmaw')]), 'mulligan');
});
test('discarding: the spare lands first', () => {
  const t = table([{ field: L(3, 'Swamp'), hand: ['Mind Rot'] }, { field: L(6), hand: ['Forest', 'Forest', 'Colossal Dreadmaw', 'Grizzly Bears'] }]).cast('Mind Rot', 'p1').resolve(); eq(t.q.what, 'discard'); assert.deepEqual(answer(t).pick.map(k => t.g.name(k)), ['Forest', 'Forest']);
});
test('free actions don\'t go on forever', () => {
  const t = table([{ field: ['Lightning Greaves', 'Grizzly Bears', 'Hill Giant', 'Viscera Seer', 'Aetherflux Reservoir', 'Mothdust Changeling'] }, { field: ['Hill Giant'] }]); run(t, (q, g) => g.s.turn > 4 || g.s.over, 1200);
});
test('it knows only what it may know: other hands and the order of libraries change nothing', () => {
  const play = (hand, library) => { const t = table([{ field: [...L(4, 'Mountain'), 'Hill Giant', 'Grizzly Bears'], hand: ['Lightning Bolt', 'Goblin Piker'] }, { field: ['Air Elemental', 'Island', 'Island'], hand, library }]), out = [], r = rng(4); while (t.g.decision && t.g.s.turn === 1) { const a = t.q.player === 0 ? autoAnswer(t.g, r) : { do: 'pass' }; if (t.q.player === 0) out.push(JSON.stringify(a)); t.g.answer(t.q.kind === 'block' ? { blocks: {} } : a); } return out.join('\n'); };
  eq(play(['Counterspell', 'Island'], L(10, 'Island')), play(['Air Elemental', 'Fog'], L(10, 'Swamp')));
});
test('the old careless player is still there, for finding bugs', () => { const g = new Game({ players: [0, 1].map(i => ({ name: 'P' + i, deck: [...L(16), ...Array(24).fill('Grizzly Bears')].map(card) })), seed: 3 }), r = rng(3); let n = 0; while (g.decision && n++ < 4000) g.answer(randomAnswer(g, r)); assert.ok(g.s.over); });
test('a goaded creature goes for somebody else, even when that player looks weaker', () => {
  const t = table([{ field: ['Grizzly Bears'] }, { life: 2, field: ['Mountain', 'Mountain', 'Mountain', 'Mountain'], hand: ['Disrupt Decorum'] }, { field: ['Wall of Wood'] }], { active: 1 }); t.cast('Disrupt Decorum').resolve();
  run(t, q => q.kind === 'attack' && q.player === 0); assert.deepEqual(Object.values(answer(t).attacks), ['p2']);
});
