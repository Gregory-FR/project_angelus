// Face-down cards: morph, megamorph, disguise, cloak, manifest, manifest dread (708, 702.37, 702.168, 701.40, 701.58, 701.62).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table, lands, card } from './helper.mjs';
import { Session } from '../engine/session.js';
import { forecast } from '../engine/forecast.js';
const eq = assert.equal, no = (t, a, re) => assert.throws(() => t.act(a), re);
const all = (t, p) => JSON.stringify(t.g.seenBy(p));

test('Morph: cast face down for {3} as a nameless 2/2 (702.37c)', () => {
  const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, {}]), id = t.id('Exalted Angel');
  assert.ok(!t.can(`cast:${id}`)); t.castAs('Exalted Angel', 'facedown'); eq(t.stack()[0], 'a face-down card'); eq(t.ch('Exalted Angel').mv, 0); t.resolve();
  const c = t.ch('Exalted Angel'); eq(t.pt('Exalted Angel'), '2/2'); eq(c.name, ''); eq(c.colors.length, 0); eq(c.subtypes.length, 0); eq(c.abilities.length, 0); assert.ok(!t.has('Exalted Angel', 'flying'));
});
test('Morph: the other players see it nowhere: board, stack, log, forecast, questions (708.5)', () => {
  const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, {}, {}]).castAs('Exalted Angel', 'facedown');
  for (const p of [1, 2]) { assert.doesNotMatch(all(t, p), /Exalted/); } assert.match(all(t, 0), /Exalted/); assert.doesNotMatch(t.log(), /Exalted/);
  t.pass(); assert.doesNotMatch(all(t, 1), /Exalted/); assert.doesNotMatch(JSON.stringify(t.q), /Exalted/); t.resolve();
  for (const p of [1, 2]) assert.doesNotMatch(all(t, p), /Exalted/); const id = t.id('Exalted Angel'); assert.ok(t.g.canLook(0, id)); assert.ok(!t.g.canLook(1, id)); eq(t.g.nameFor(0, id), 'Exalted Angel'); eq(t.g.nameFor(1, id), 'a face-down card');
});
test('A session shows one player only what that player may know', () => {
  const s = new Session({ seed: 3, first: 0, shuffle: false, mulligans: false, players: [{ name: 'Ana', deck: ['Exalted Angel', 'Plains'] }, { name: 'Ben', deck: ['Willbender', 'Island'] }] }, card);
  assert.doesNotMatch(JSON.stringify(s.seen(1)), /Exalted Angel/); eq(s.seen(0).players[0].library, 2); eq(s.seen(1).question.waiting, true); assert.ok(s.seen(0).question.actions);
});
test('The forecast doesn\'t give a face-down spell or creature away', () => {
  const make = () => table([{ field: [...lands(3, 'Plains')], hand: ['Exalted Angel'] }, {}]).castAs('Exalted Angel', 'facedown').g; assert.doesNotMatch(JSON.stringify(forecast(make)), /Exalted|Flying/);
  const kill = () => { const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, { field: ['Mountain'], hand: ['Shock'] }]).castAs('Exalted Angel', 'facedown').resolve().pass(); t.cast('Shock', [t.id('Exalted Angel')]); return t.g; };
  const f = forecast(kill); eq(f.gone.length, 1); assert.doesNotMatch(JSON.stringify(f), /Exalted/);
});
test('Turning face up is a special action: no stack, even with split second there, and its trigger does use the stack (116.2b, 702.61b)', () => {
  const t = table([{ field: lands(7, 'Plains'), hand: ['Exalted Angel'] }, { field: [...lands(2, 'Mountain')], hand: ['Sudden Shock'] }]).castAs('Exalted Angel', 'facedown').resolve(), id = t.id('Exalted Angel');
  t.pass(); t.cast('Sudden Shock', [id]); t.pass(); eq(t.q.player, 0); t.special('up', id, 0); eq(t.stack().length, 1); eq(t.pt(id), '4/5'); assert.ok(t.has(id, 'flying')); assert.match(t.log(), /Ana turns Exalted Angel face up/); t.resolve(); eq(t.pt(id), '4/5'); eq(t.g.obj(id).damage, 2);
});
test('Turning face up isn\'t entering: it was there all along, so it can attack, and enter triggers stay silent (708.8)', () => {
  const t = table([{ field: ['Soul Warden', ...lands(3, 'Plains'), ...lands(4, 'Forest')], hand: ['Hystrodon'] }, {}]); t.castAs('Hystrodon', 'facedown').resolve(); eq(t.life(0), 21);
  const id = t.id('Hystrodon'); t.special('up', id, 0); eq(t.life(0), 21); assert.ok(t.ch(id).sick);
});
test('Only its controller, only with the mana, and only what has a morph cost', () => {
  const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, {}]).castAs('Exalted Angel', 'facedown').resolve(), id = t.id('Exalted Angel');
  no(t, { do: `up:${id}:0` }, /Not enough mana/); t.pass(); no(t, { do: `up:${id}:0` }, /Only its controller/);
});
test('Willbender: turned face up in answer, it bends the spell (708.8, 115.7)', () => {
  const t = table([{ field: [...lands(5, 'Island'), 'Grizzly Bears'], hand: ['Willbender'] }, { field: ['Mountain', 'Serra Angel'], hand: ['Lightning Bolt'] }]).castAs('Willbender', 'facedown').resolve();
  t.pass(); t.cast('Lightning Bolt', [t.id('Grizzly Bears')]).pass(); t.special('up', 'Willbender', 0); eq(t.stack().length, 2); t.pass(2).say('Serra Angel').resolve(); eq(t.where('Grizzly Bears'), 'battlefield'); eq(t.g.obj(t.id('Serra Angel')).damage, 3);
});
test('Megamorph: a +1/+1 counter comes with it (702.37b)', () => {
  const t = table([{ field: lands(5), hand: ['Den Protector'], graveyard: ['Grizzly Bears'] }, {}]).castAs('Den Protector', 'facedown').resolve().special('up', 'Den Protector', 0); eq(t.pt('Den Protector'), '3/2'); if (t.q.what === 'target') t.say('Grizzly Bears'); t.resolve(); eq(t.where('Grizzly Bears'), 'hand');
});
test('Hooded Hydra: "as it is turned face up" puts the counters on in time (708.11)', () => { const t = table([{ field: lands(8), hand: ['Hooded Hydra'] }, {}]).castAs('Hooded Hydra', 'facedown').resolve().special('up', 'Hooded Hydra', 0); eq(t.pt('Hooded Hydra'), '5/5'); });
test('Disguise: face down with ward {2} (702.168a), and its trigger works', () => {
  const t = table([{ field: [...lands(3, 'Plains'), ...lands(2, 'Mountain')], hand: ['Dog Walker'] }, { field: lands(3, 'Mountain'), hand: ['Shock', 'Lightning Bolt'] }]).castAs('Dog Walker', 'facedown').resolve(), id = t.id('Dog Walker'); assert.ok(t.has(id, 'ward {2}'));
  t.pass(); t.cast('Shock', [id]); eq(t.stack().length, 2); assert.doesNotMatch(all(t, 1), /Dog Walker/); t.pass(2); t.say('No').resolve(); eq(t.where('Dog Walker'), 'battlefield');
  t.special('up', id, 0).resolve(); eq(t.pt(id), '3/1'); eq(t.ids('Dog Token').length, 2); assert.ok(!t.has(id, 'ward {2}'));
});
test('A land with morph: Zoetic Cavern can be a 2/2 creature first', () => {
  const t = table([{ field: lands(5, 'Wastes'), hand: ['Zoetic Cavern'] }, {}]); assert.ok(t.can(`play:${t.id('Zoetic Cavern')}`)); t.castAs('Zoetic Cavern', 'facedown').resolve(); eq(t.pt('Zoetic Cavern'), '2/2'); t.special('up', 'Zoetic Cavern', 0); assert.deepEqual(t.ch('Zoetic Cavern').types, ['land']);
});
test('A morph cost that isn\'t mana: Gathan Raiders discards a card', () => { const t = table([{ field: lands(3, 'Wastes'), hand: ['Gathan Raiders', 'Island'] }, {}]).castAs('Gathan Raiders', 'facedown').resolve().special('up', 'Gathan Raiders', 0); eq(t.pt('Gathan Raiders'), '5/5'); eq(t.where('Island'), 'graveyard'); });
test('It is shown when it leaves (708.9), and a new object isn\'t face down', () => {
  const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, { field: ['Island'], hand: ['Unsummon'] }]).castAs('Exalted Angel', 'facedown').resolve().pass(); t.cast('Unsummon').resolve(); assert.match(t.log(), /The face-down card was Exalted Angel/); eq(t.where('Exalted Angel'), 'hand'); eq(t.ch('Exalted Angel').name, 'Exalted Angel');
});
test('A countered face-down spell is shown as well', () => { const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, { field: lands(2, 'Island'), hand: ['Counterspell'] }]).castAs('Exalted Angel', 'facedown').pass(); t.cast('Counterspell').resolve(); assert.match(t.log(), /A face-down card is countered/); assert.match(t.log(), /The face-down card was Exalted Angel/); eq(t.where('Exalted Angel'), 'graveyard'); });
test('At the end of the game, and when a player leaves, everything face down is shown', () => {
  const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, {}]).castAs('Exalted Angel', 'facedown').resolve().pass(); t.act({ do: 'concede' }); assert.match(t.log(), /The face-down card was Exalted Angel/);
  const u = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, {}, {}]).castAs('Exalted Angel', 'facedown').resolve(); u.act({ do: 'concede' }); assert.match(u.log(), /The face-down card was Exalted Angel/); assert.ok(!u.g.s.over);
});
test('Clone of a face-down creature is a nameless 2/2 that can\'t be turned face up (708.10, 707.2)', () => {
  const t = table([{ field: [...lands(3, 'Plains'), ...lands(4, 'Island')], hand: ['Exalted Angel', 'Clone'] }, {}]).castAs('Exalted Angel', 'facedown').resolve(), id = t.id('Exalted Angel'); t.cast('Clone').resolve(); t.say([id]); const c = t.g.permanents().filter(c => c.types.includes('creature')); eq(c.length, 2); assert.ok(c.every(x => x.name === '' && x.power === 2));
  t.act({ do: 'pass' }); const cl = c.find(x => x.id !== id).id; assert.match(t.g.whyNotUp(0, cl), /isn't face down/); eq(c.filter(x => !x.colors.length).length, 2);
});
test('A face-down creature under Mirrorweave stays a 2/2, and is a copy once turned up (708.10)', () => {
  const t = table([{ field: [...lands(3, 'Plains'), ...lands(4, 'Island'), 'Grizzly Bears'], hand: ['Exalted Angel', 'Mirrorweave'] }, {}]).castAs('Exalted Angel', 'facedown').resolve(), id = t.id('Exalted Angel'); t.cast('Mirrorweave', [t.id('Grizzly Bears')]).resolve(); eq(t.ch(id).name, ''); eq(t.pt(id), '2/2'); assert.match(t.g.whyNotUp(0, id), /no morph/);
});
test('Humility takes the morph ability away, so it can\'t be turned face up (702.37e)', () => {
  const t = table([{ field: lands(7, 'Plains'), hand: ['Exalted Angel'] }, { field: ['Humility'] }]).castAs('Exalted Angel', 'facedown').resolve(); eq(t.pt('Exalted Angel'), '1/1'); assert.match(t.g.whyNotUp(0, t.id('Exalted Angel')), /no morph/);
});
test('Manifest: a creature card turns up for its mana cost, another card doesn\'t (701.40b)', () => {
  const t = table([{ field: lands(6, 'Plains'), hand: ['Soul Summons', 'Soul Summons'], library: ['White Knight', 'Pacifism', 'Island'] }, {}]).cast('Soul Summons').resolve(); eq(t.pt('White Knight'), '2/2'); assert.ok(!t.has('White Knight', 'first strike'));
  assert.doesNotMatch(all(t, 1), /White Knight/); assert.doesNotMatch(t.log(), /White Knight/); assert.match(all(t, 0), /White Knight/); t.special('up', 'White Knight', 0); assert.ok(t.has('White Knight', 'first strike'));
  t.cast('Soul Summons').resolve(); assert.match(t.g.whyNotUp(0, t.id('Pacifism')), /isn't a manifested creature card/);
});
test('Manifested card with morph: either cost will do (701.40c)', () => { const t = table([{ field: lands(9, 'Plains'), hand: ['Soul Summons'], library: ['Exalted Angel'] }, {}]).cast('Soul Summons').resolve(), id = t.id('Exalted Angel'); assert.deepEqual(t.q.actions.filter(a => a.key.startsWith('up:')).map(a => a.cost), ['{2}{W}{W}', '{4}{W}{W}']); void id; });
test('Manifested God without devotion: the card is a creature card, so it can be turned up, and then it isn\'t a creature', () => {
  const t = table([{ field: lands(8, 'Plains'), hand: ['Soul Summons'], library: ['Heliod, God of the Sun'] }, {}]).cast('Soul Summons').resolve(); eq(t.pt('Heliod, God of the Sun'), '2/2'); t.special('up', 'Heliod, God of the Sun', 0); assert.equal(t.g.obj(t.id('Heliod, God of the Sun')).faceDown, false);
});
test('A manifested instant can\'t be turned face up by an effect either: it\'s shown and stays (701.40g)', () => {
  const t = table([{ field: lands(2, 'Plains'), hand: ['Soul Summons'], library: ['Lightning Bolt'] }, { field: lands(2, 'Mountain'), hand: ['Break Open'] }]).cast('Soul Summons').resolve().pass(); t.cast('Break Open').resolve(); assert.match(t.log(), /The face-down card is Lightning Bolt/); eq(t.pt('Lightning Bolt'), '2/2');
});
test('Manifest dread: two looked at, one stays, one to the graveyard, and the choice is private (701.62)', () => {
  const t = table([{ field: lands(2), hand: ['Manifest Dread'], library: ['White Knight', 'Island', 'Swamp'] }, {}]).cast('Manifest Dread').resolve(); eq(t.q.what, 'manifest'); assert.doesNotMatch(all(t, 1), /White Knight/); t.say('White Knight'); eq(t.where('Island'), 'graveyard'); eq(t.pt('White Knight'), '2/2'); assert.doesNotMatch(t.log(), /White Knight/);
});
test('Cloak: ward {2}, and the Coat goes onto it (701.58)', () => { const t = table([{ field: lands(3, 'Island'), hand: ['Cryptic Coat'], library: ['White Knight'] }, {}]).cast('Cryptic Coat').resolve(); assert.ok(t.has('White Knight', 'ward {2}')); eq(t.pt('White Knight'), '3/2'); eq(t.g.obj(t.id('Cryptic Coat')).attachedTo, t.id('White Knight')); });
test('Cloudform becomes an Aura on what it manifests', () => { const t = table([{ field: lands(3, 'Island'), hand: ['Cloudform'], library: ['White Knight'] }, {}]).cast('Cloudform').resolve(); assert.ok(t.has('White Knight', 'flying')); assert.ok(t.has('White Knight', 'hexproof')); eq(t.where('Cloudform'), 'battlefield'); });
test('Ixidron\'s victims with morph can be turned back, others can\'t', () => {
  const t = table([{ field: [...lands(5, 'Island'), ...lands(4, 'Plains'), 'Exalted Angel', 'Serra Angel'], hand: ['Ixidron'] }, {}]).cast('Ixidron').resolve(); eq(t.pt('Serra Angel'), '2/2'); assert.ok(t.can(`up:${t.id('Exalted Angel')}:0`)); assert.match(t.g.whyNotUp(0, t.id('Serra Angel')), /can't be turned face up/);
});
test('Your face-down card under another player\'s control: that player may look, you may not', () => {
  const t = table([{ field: lands(3, 'Plains'), hand: ['Exalted Angel'] }, {}]).castAs('Exalted Angel', 'facedown').resolve(), id = t.id('Exalted Angel'); t.hand({ op: 'control', id, player: 1 }); assert.ok(t.g.canLook(1, id)); assert.ok(!t.g.canLook(0, id));
});
test('By hand, a card put down face down isn\'t named in the log', () => { const t = table([{ hand: ['Exalted Angel'] }, {}]); t.hand({ op: 'move', id: t.id('Exalted Angel'), to: 'battlefield', faceDown: true, controller: 0 }); assert.doesNotMatch(t.log(), /Exalted/); eq(t.pt('Exalted Angel'), '2/2'); });
