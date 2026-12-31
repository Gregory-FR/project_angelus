// The traps of part 11 and the table arguments of part 13 of the guide that had no test yet.
// Already elsewhere: arguments 1 (more-rules), 2, 3 and 5 (hard); casting during a resolution (hard, harder); a face-down copy (facedown).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table, lands as L, card } from './helper.mjs';
import { autoAnswer } from '../engine/auto.js';
import { parseFilter, matches } from '../engine/filter.js';
import { Game } from '../engine/game.js';
const eq = assert.equal, no = (t, a, re) => assert.throws(() => t.act(a), re), flow = (t, stop) => { for (let k = 0; k < 400 && !stop(t); k++) t.act(t.q.kind === 'priority' ? { do: 'pass' } : t.q.kind === 'attack' ? { attacks: {} } : autoAnswer(t.g, () => 0.1)); return t; };

// ---------- part 13 ----------
const isamaru = step => table([{ commanders: ['Isamaru, Hound of Konda'], field: L(4, 'Plains') }, { field: ['Mountain'], hand: ['Lightning Bolt'] }], { format: 'commander', step });
const bolted = t => { while (t.q.player !== 1) t.pass(); t.cast('Lightning Bolt', [t.id('Isamaru, Hound of Konda')]).resolve(); if (t.q.what === 'may' || t.q.kind === 'choose') t.say('yes'); eq(t.where('Isamaru, Hound of Konda'), 'command'); return t; };
test('Table argument 4: the commander dies in the main phase, so it may be cast again before combat (500.2, 117.3b)', () => {
  const t = isamaru('main1').cast('Isamaru, Hound of Konda').resolve(); bolted(t); eq(t.g.s.step, 'main1'); eq(t.q.player, 0); assert.ok(t.can(`cast:${t.id('Isamaru, Hound of Konda')}`)); t.cast('Isamaru, Hound of Konda').resolve(); eq(t.where('Isamaru, Hound of Konda'), 'battlefield');
});
test('Table argument 4: killed in the beginning of combat, not before the second main phase', () => {
  const t = isamaru('main1').cast('Isamaru, Hound of Konda').resolve(); while (t.g.s.step === 'main1') t.pass(); eq(t.g.s.step, 'beginCombat'); bolted(t); const key = `cast:${t.id('Isamaru, Hound of Konda')}`; assert.ok(!t.can(key)); no(t, { do: key }, /main phase/); flow(t, t => t.g.s.step === 'main2' && t.q.player === 0); assert.ok(t.can(key));
});
test('Table argument 6: everybody gets priority before attackers, nobody between the start of that step and the attack (507.2, 508.1)', () => {
  const t = table([{ field: ['Grizzly Bears'] }, { field: ['Icy Manipulator', 'Wastes'] }, {}]); while (t.g.s.step === 'main1') t.pass(); eq(t.g.s.step, 'beginCombat'); eq(t.q.player, 0); t.pass(); eq(t.q.player, 1); t.use('Icy Manipulator', 0, 'Grizzly Bears').resolve(); assert.ok(t.g.obj(t.id('Grizzly Bears')).tapped);
  const u = table([{ field: ['Grizzly Bears'] }, {}, {}]); while (u.g.s.step === 'main1') u.pass(); const asked = []; while (u.q.kind === 'priority') { asked.push([u.g.s.step, u.q.player]); u.pass(); } assert.deepEqual(asked, [['beginCombat', 0], ['beginCombat', 1], ['beginCombat', 2]]); eq(u.q.kind, 'attack');
});

// ---------- part 11, timing ----------
test('Trap: "after this main phase" does nothing outside a main phase', () => {
  const run = step => { const t = table([{ field: ['Vedalken Orrery', 'Grizzly Bears', ...L(4, 'Mountain')], hand: ['Seize the Day'] }, {}]); while (t.g.s.step !== step) t.pass(); t.cast('Seize the Day', [t.id('Grizzly Bears')]).resolve(); let n = 0, was = ''; flow(t, t => { if (t.g.s.step === 'beginCombat' && was !== 'beginCombat') n++; was = t.g.s.step; return t.g.s.turn > 1; }); return n; };
  eq(run('main1'), 2); eq(run('beginCombat'), 1);
});
test('Trap: flash doesn\'t let anybody play a land in another player\'s turn (305.3)', () => { const t = table([{}, { field: ['Vedalken Orrery'], hand: ['Forest'] }]).pass(); eq(t.q.player, 1); no(t, { do: `play:${t.id('Forest')}` }, /turn/); });
test('Trap: opening hands go round once, starting player first (103.6)', () => {
  const deck = n => [...Array(n).fill('Leyline of the Void'), ...Array(9).fill('Wastes')].map(card), g = new Game({ players: [{ name: 'A', deck: deck(1) }, { name: 'B', deck: deck(1) }, { name: 'C', deck: deck(1) }], first: 1, mulligans: false, shuffle: false, setup(g) { for (const p of [0, 1, 2]) g.rawDraw(p, 7); } });
  const asked = []; while (g.decision.what === 'opening') { asked.push(g.decision.player); g.answer({ pick: [] }); } assert.deepEqual(asked, [1, 2, 0]);
});
test('Trap: a creature that arrives after the turn began can\'t attack this turn (302.6)', () => { const t = table([{ hand: ['Grizzly Bears'], field: ['Hill Giant'] }, {}], { step: 'upkeep' }); t.hand({ op: 'move', id: t.id('Grizzly Bears'), to: 'battlefield', controller: 0 }); while (t.q.kind !== 'attack') t.pass(); assert.deepEqual(t.q.attackers.map(a => a.label), ['Hill Giant']); });

// ---------- part 11, reading ----------
test('Trap: a token is a creature, but not a creature card', () => { const t = table([{ field: L(2, 'Mountain'), hand: ['Dragon Fodder'] }, {}]).cast('Dragon Fodder').resolve(), c = t.ch('Goblin Token'); assert.ok(matches(parseFilter('creature'), c, { you: 0 })); assert.ok(!matches(parseFilter('creature card'), c, { you: 0 })); });
test('Trap: "that creature" is the one it blocks, "it" is the blocker itself', () => {
  const t = table([{ field: ['Craw Wurm'] }, { field: ['Wall of Frost'] }]).attack({ 'Craw Wurm': 'p1' }).block({ 'Wall of Frost': 'Craw Wurm' }).resolve(); flow(t, t => t.g.s.turn === 3 && t.g.s.step === 'main1'); assert.ok(t.g.obj(t.id('Craw Wurm')).tapped); assert.ok(!t.g.obj(t.id('Wall of Frost')).tapped);
});
test('Trap: Grafdigger\'s Cage stops creature cards, not a land that becomes a copy of one as it enters', () => {
  const t = table([{ field: ["Grafdigger's Cage", 'Crucible of Worlds', 'Swamp'], hand: ['Reanimate'], graveyard: ['Echoing Deeps', 'Dryad Arbor', 'Grizzly Bears'] }, {}]); const deeps = t.id('Echoing Deeps');
  t.act({ do: `play:${deeps}` }); while (t.q.kind !== 'priority') { const o = t.q.options.find(o => /Arbor|Yes/.test(o.label)); t.act({ pick: [o.key] }); } const c = t.g.permanents().find(c => c.name === 'Dryad Arbor'); assert.ok(c?.types.includes('creature')); assert.ok(c.subtypes.includes('Cave')); t.cast('Reanimate', [t.id('Grizzly Bears')]).resolve(); eq(t.where('Grizzly Bears'), 'graveyard');
});

// ---------- part 11, numbers ----------
test('Trap: counters cancel in pairs before anything counts them (704.5q)', () => {
  const t = table([{ field: ['Blight Mamba', 'Forest'] }, { field: ['Grizzly Bears'] }]); t.hand({ op: 'counters', id: t.id('Grizzly Bears'), kind: '+1/+1', n: 3 }); const id = t.id('Grizzly Bears'); if (!t.g.obj(id).counters['+1/+1']) t.g.obj(id).counters['+1/+1'] = 3; t.g.dirty(); t.attack({ 'Blight Mamba': 'p1' }).block({ 'Grizzly Bears': 'Blight Mamba' }); flow(t, t => t.g.s.step === 'main2'); eq(t.g.obj(id).counters['+1/+1'], 2); eq(t.g.obj(id).counters['-1/-1'] || 0, 0); eq(t.pt(id), '4/4');
});
test('Trap: making no mana isn\'t tapping for mana (106.12a)', () => {
  const t = table([{ field: ["Gaea's Cradle", 'Forest'], hand: ['Wild Growth'] }, {}]).cast('Wild Growth', ["Gaea's Cradle"]).resolve().use("Gaea's Cradle"); eq(t.g.player(0).mana.length, 0);
  const u = table([{ field: ["Gaea's Cradle", 'Forest', 'Grizzly Bears'], hand: ['Wild Growth'] }, {}]).use('Forest').cast('Wild Growth', ["Gaea's Cradle"]).resolve().use("Gaea's Cradle"); eq(u.g.player(0).mana.length, 2);
});
test('Trap: "could produce" asks what the ability would make now (106.7)', () => {
  const made = (mine, theirs, name) => { const t = table([{ field: [name, ...mine] }, { field: theirs }]); return t.g.manaSources(0).find(s => s.key === t.id(name))?.options.flat().sort().join('') || ''; };
  eq(made(["Gaea's Cradle"], [], 'Reflecting Pool'), ''); eq(made(["Gaea's Cradle", 'Grizzly Bears'], [], 'Reflecting Pool'), 'G'); eq(made(['Reflecting Pool'], [], 'Reflecting Pool'), ''); eq(made(['Wastes', 'Island'], [], 'Reflecting Pool'), 'CU'); eq(made(['Island'], ['Wastes', 'Swamp'], 'Exotic Orchard'), 'B');
});
test('Trap: something without power counts as power 0 (107.2)', () => { const t = table([{ field: ['Island'] }, {}]); eq(t.g.num({ stat: 'power', of: { ref: 'it' } }, { you: 0, it: [t.id('Island')] }), 0); });

// ---------- part 11, combining ----------
test('Trap: dependency isn\'t a chain (613.8): look only at what applying the other one now would change', () => {
  const build = land => { const t = table([{ field: ['Xenograft', 'Life and Limb', 'Prismatic Omen', land] }, {}]); t.g.obj(t.id('Xenograft')).chosen = { type: 'Elf' }; t.g.dirty(); return t.ch(land); };
  const forest = build('Forest'), island = build('Island'); assert.ok(forest.types.includes('creature') && forest.subtypes.includes('Elf')); // Life and Limb changes what Xenograft applies to: it waits
  assert.ok(island.types.includes('creature')); assert.ok(island.subtypes.includes('Forest')); assert.ok(!island.subtypes.includes('Elf')); // right now Life and Limb would change nothing for it, so the oldest goes first
});
test('Trap: a face-down card in exile has no characteristics (406.3a)', () => { const t = table([{ field: L(2, 'Island'), hand: ['Behold the Multiverse'] }, {}]).special('foretell', 'Behold the Multiverse'), c = t.ch(t.g.s.zones.exile[0]); eq(c.name, ''); eq(c.abilities.length, 0); eq(c.types.length, 0); eq(c.mv, 0); });
test('Trap: an exerted creature stays tapped in its next untap step (701.43)', () => {
  const t = table([{ field: ['Glorybringer'] }, { field: ['Hill Giant'] }]).attack({ Glorybringer: 'p1' }).say('yes'); if (t.q.what === 'target') t.say('Hill Giant'); t.resolve(); eq(t.where('Hill Giant'), 'graveyard'); flow(t, t => t.g.s.turn === 3 && t.g.s.step === 'main1'); assert.ok(t.g.obj(t.id('Glorybringer')).tapped); flow(t, t => t.g.s.turn === 5 && t.g.s.step === 'main1'); assert.ok(!t.g.obj(t.id('Glorybringer')).tapped);
});
test('Trap: a ban on counters still counts when its creature is devoured by what enters (614.17a)', () => {
  const run = extra => { const t = table([{ field: ['Opalescence', extra, ...L(6, 'Mountain')], hand: ['Preyseizer Dragon'] }, {}]).cast('Preyseizer Dragon').resolve(); eq(t.q.what, 'sacrifice'); t.say([extra]); eq(t.where(extra), 'graveyard'); return t.pt('Preyseizer Dragon'); };
  eq(run('Glorious Anthem'), '6/6'); eq(run('Solemnity'), '4/4');
});
test('Trap: "spend it only as though it were colourless" isn\'t supported, and the card says so', () => { const t = table([{ field: ['Celestial Dawn'] }, {}]); assert.ok(t.ch('Celestial Dawn').abilities.some(a => a.unknown && /spend white mana/.test(a.text))); });
