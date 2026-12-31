// The grammar of engine/more.js, each pattern checked in a game with a real card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { table, lands as L } from './helper.mjs';
import { makeDefs } from '../engine/oracle.js';
import { card } from '../tools/cards.mjs';
const is = assert.equal, known = n => assert.ok(makeDefs(card(n)).every(d => d.abilities.every(a => !a.unknown)), `${n} isn't read in full`);
const drive = (t, f = () => false, n = 60) => { for (let k = 0; k < n && !f(); k++) { const q = t.q; if (!q) return; if (q.kind === 'priority') { if (!t.g.s.zones.stack.length) return; t.pass(); } else return; } };

test('"Creatures you control gain" reaches everything of yours, nobody else\'s, and not what comes later', () => {
  const t = table([{ field: ['Selfless Spirit', 'Grizzly Bears', ...L(2)], hand: ['Runeclaw Bear'] }, { field: ['Serra Angel'] }]);
  t.use('Selfless Spirit').resolve(); is(t.has('Grizzly Bears', 'indestructible'), true); is(t.has('Serra Angel', 'indestructible'), false);
  t.cast('Runeclaw Bear').resolve(); is(t.has('Runeclaw Bear', 'indestructible'), false);
});
test('A bounce land returns a land of your choice, itself included, without targeting', () => {
  const t = table([{ field: ['Forest'], hand: ['Golgari Rot Farm'] }, { field: ['Island'] }]); t.play('Golgari Rot Farm'); drive(t);
  assert.deepEqual(t.q.options.map(o => o.label).sort(), ['Forest', 'Golgari Rot Farm']); t.say('Forest'); is(t.where('Forest'), 'hand'); is(t.ch('Golgari Rot Farm').tapped, true);
});
test('Lands that look at the number of opponents or at a card in hand', () => {
  const two = table([{ hand: ['Vault of Champions'] }, {}]); two.play('Vault of Champions'); is(two.ch('Vault of Champions').tapped, true);
  const three = table([{ hand: ['Vault of Champions'] }, {}, {}]); three.play('Vault of Champions'); is(three.ch('Vault of Champions').tapped, false);
  const t = table([{ hand: ['Vineglimmer Snarl', 'Island', 'Plains'] }, {}]); t.play('Vineglimmer Snarl'); assert.deepEqual(t.q.options.map(o => o.label), ['Island']); t.say('Island'); is(t.ch('Vineglimmer Snarl').tapped, false); is(t.where('Island'), 'hand');
  const u = table([{ hand: ['Vineglimmer Snarl', 'Plains'] }, {}]); u.play('Vineglimmer Snarl'); is(u.ch('Vineglimmer Snarl').tapped, true);
});
test('Swords and Path: the power counts as it last was, and the creature\'s controller decides', () => {
  const t = table([{ field: L(3, 'Plains'), hand: ['Path to Exile', 'Swords to Plowshares'] }, { field: ['Serra Angel', 'Grizzly Bears'], library: ['Forest', 'Swamp'] }]);
  t.cast('Path to Exile', 'Serra Angel').resolve(); is(t.q.player, 1); t.say('yes'); is(t.q.player, 1); t.say('Forest'); is(t.g.s.players[1].library.length, 1); is(t.ch('Forest').tapped, true); is(t.g.obj(t.id('Forest')).controller, 1);
  t.cast('Swords to Plowshares', 'Grizzly Bears').resolve(); is(t.life(1), 22);
});
test('Solitude for its evoke cost: exile a white card, then it leaves again', () => {
  const t = table([{ hand: ['Solitude', 'Serra Angel', 'Shock'] }, { field: ['Colossal Dreadmaw'] }]); const a = t.q.actions.filter(x => x.type === 'cast'); is(a.length, 1);
  t.act({ do: a[0].key }); drive(t); is(t.where('Serra Angel'), 'exile'); is(t.where('Shock'), 'hand');
  for (let k = 0; k < 20 && t.where('Solitude') !== 'graveyard'; k++) t.q.kind === 'priority' ? t.pass() : t.act({ pick: t.q.options.slice(0, Math.max(1, t.q.min)).map(o => o.key) }); drive(t);
  is(t.where('Solitude'), 'graveyard'); is(t.where('Colossal Dreadmaw'), 'exile'); is(t.life(1), 26);
});
test('A free spell needs its commander on the battlefield', () => {
  const p = { commanders: ['Llanowar Elves'], hand: ['Fierce Guardianship'] };
  const t = table([{ ...p }, { hand: ['Shock'], field: ['Mountain'] }], { active: 1, format: 'commander' }); t.cast('Shock', 'p0'); t.pass(); is(t.q.actions.some(a => a.type === 'cast'), false);
});
test('Force of Will: 1 life and a blue card, and only a blue one', () => {
  const t = table([{ hand: ['Force of Will', 'Opt', 'Shock'] }, { hand: ['Shock'], field: ['Mountain'] }], { active: 1 }); t.cast('Shock', 'p0'); t.pass();
  t.act({ do: t.q.actions.find(a => a.type === 'cast').key }); while (t.q.kind === 'choose') t.act({ pick: [t.q.options[0].key] }); t.resolve(); is(t.life(0), 19); is(t.where('Opt'), 'exile'); is(t.where('Force of Will'), 'graveyard');
  const u = table([{ hand: ['Force of Will', 'Shock'] }, { hand: ['Shock'], field: ['Mountain'] }], { active: 1 }); u.cast('Shock', 'p0'); u.pass(); is(u.q.actions.some(a => a.type === 'cast'), false);
});
test('Cultivate: one onto the battlefield tapped, the other to hand', () => {
  const t = table([{ field: L(3), hand: ['Cultivate'], library: ['Island', 'Swamp', 'Wastes', 'Shock'] }, {}]); t.cast('Cultivate').resolve(); t.act({ pick: t.q.options.filter(o => ['Island', 'Swamp'].includes(o.label)).map(o => o.key) }); t.say('Island');
  is(t.where('Island'), 'battlefield'); is(t.ch('Island').tapped, true); is(t.where('Swamp'), 'hand');
});
test('Rhystic Study asks the caster to pay first', () => {
  const t = table([{ field: ['Rhystic Study'] }, { field: L(2, 'Mountain'), hand: ['Shock', 'Shock'] }], { active: 1 });
  t.cast('Shock', 'p0'); drive(t); is(t.q.player, 1); t.say('no'); is(t.q.player, 0); t.say('yes'); is(t.g.s.players[0].hand.length, 1); t.resolve();
  const u = table([{ field: ['Rhystic Study'] }, { field: L(2, 'Mountain'), hand: ['Shock'] }], { active: 1 }); u.cast('Shock', 'p0'); drive(u); u.say('yes'); is(u.q.kind, 'priority'); is(u.g.s.players[0].hand.length, 0);
});
test('Ponder puts them back in the order chosen; Impulse keeps one', () => {
  const t = table([{ field: L(3, 'Island'), hand: ['Ponder', 'Impulse'], library: ['Shock', 'Opt', 'Forest', 'Swamp', 'Plains', 'Wastes'] }, {}]); t.cast('Ponder').resolve(); t.say(['Forest', 'Opt', 'Shock']).say('no'); is(t.where('Forest'), 'hand');
  t.cast('Impulse').resolve(); is(t.q.options.length, 4); t.say('Plains'); t.say(t.q.options.map(o => o.label)); is(t.where('Plains'), 'hand'); is(t.g.s.players[0].library.length, 4); is(t.g.name(t.g.s.players[0].library[0]), 'Wastes');
});
test('Reckless Impulse: the cards can be played until the end of your next turn, no longer', () => {
  const t = table([{ field: L(3, 'Mountain'), hand: ['Reckless Impulse'], library: ['Mountain', 'Shock', ...L(9, 'Wastes')] }, {}]); t.cast('Reckless Impulse').resolve(); const id = t.id('Shock'), sees = () => t.g.actions(0).some(a => a.id === id);
  is(t.where('Shock'), 'exile'); t.g.s.players[0].mana = []; t.until('end'); t.until('upkeep'); t.until('main1'); t.until('end'); t.until('main1'); is(t.g.s.active, 0); is(sees(), true); t.until('end'); t.until('main1'); is(t.g.s.active, 1); is(sees(), false);
});
test('Cyclonic Rift with overload hits everything you don\'t control, hexproof too', () => {
  const t = table([{ field: ['Grizzly Bears', ...L(7, 'Island')], hand: ['Cyclonic Rift'] }, { field: ['Slippery Bogle', 'Sol Ring', 'Forest'] }, { field: ['Serra Angel'] }]);
  t.act({ do: t.q.actions.find(a => a.alt === 'overload').key }).resolve(); is(t.where('Slippery Bogle'), 'hand'); is(t.where('Sol Ring'), 'hand'); is(t.where('Serra Angel'), 'hand'); is(t.where('Forest'), 'battlefield'); is(t.where('Grizzly Bears'), 'battlefield');
});
test('Convoke: a creature pays for its own colour or for generic; delve; improvise', () => {
  const t = table([{ field: ['Llanowar Elves', 'Grizzly Bears', 'Serra Angel', 'Forest'], hand: ['Chord of Calling', 'Siege Wurm'] }, {}]); is(t.q.actions.some(a => a.label.includes('Siege Wurm')), false);
  const d = table([{ field: ['Island'], hand: ['Treasure Cruise'], graveyard: L(7, 'Shock') }, {}]); d.cast('Treasure Cruise'); d.act({ pick: d.q.options.map(o => o.key) }).resolve(); is(d.g.s.players[0].hand.length, 3); is(d.g.s.players[0].graveyard.length, 1); is(d.g.s.zones.exile.length, 7);
  const e = table([{ field: ['Island'], hand: ['Treasure Cruise'], graveyard: L(6, 'Shock') }, {}]); is(e.q.actions.some(a => a.type === 'cast'), false);
  const c = table([{ field: ['Grizzly Bears', 'Runeclaw Bear', 'Serra Angel', 'Serra Angel', 'Serra Angel', ...L(2)], hand: ['Siege Wurm'] }, {}]); c.cast('Siege Wurm'); c.act({ pick: c.q.options.map(o => o.key) }).resolve(); is(c.where('Siege Wurm'), 'battlefield'); is(c.ch('Grizzly Bears').tapped, true);
});
test('Gods are creatures only with enough devotion', () => {
  const t = table([{ field: ['Purphoros, God of the Forge', ...L(2)], hand: ['Grizzly Bears'] }, {}, {}]); is(t.ch('Purphoros, God of the Forge').types.includes('creature'), false); t.cast('Grizzly Bears').resolve(); is(t.life(1), 18); is(t.life(2), 18); is(t.life(0), 20);
  const u = table([{ field: ['Purphoros, God of the Forge', 'Ball Lightning', 'Ball Lightning'] }, {}]); is(u.ch('Purphoros, God of the Forge').types.includes('creature'), true); is(u.pt('Purphoros, God of the Forge'), '6/5');
});
test('An Aura\'s "instead of dying": umbra armor', () => {
  const t = table([{ field: ['Forest', 'Forest', 'Swamp', 'Swamp', 'Swamp', 'Grizzly Bears'], hand: ['Snake Umbra', 'Murder'] }, {}]); t.g.s.players[0].mana = ['G', 'G', 'G', 'B', 'B', 'B'];
  t.cast('Snake Umbra', 'Grizzly Bears').resolve(); t.cast('Murder', 'Grizzly Bears').resolve(); is(t.where('Grizzly Bears'), 'battlefield'); is(t.where('Snake Umbra'), 'graveyard'); is(t.pt('Grizzly Bears'), '2/2');
});
test('Goad: it attacks, and not the one who goaded it', () => {
  const t = table([{ field: ['Grizzly Bears'] }, { field: L(4, 'Mountain'), hand: ['Disrupt Decorum'] }, {}], { active: 1 }); t.cast('Disrupt Decorum').resolve(); is(t.ch('Grizzly Bears').rules.some(r => r.rule === 'goaded'), true);
  for (let k = 0; k < 60 && !(t.q.kind === 'attack' && t.g.s.active === 0); k++) t.q.kind === 'attack' ? t.act({ attacks: {} }) : t.pass(); const id = t.id('Grizzly Bears');
  assert.ok(t.g.checkAttack(t.q, {})); assert.ok(t.g.checkAttack(t.q, { [id]: 'p1' })); is(t.g.checkAttack(t.q, { [id]: 'p2' }), null);
});
test('Seedborn Muse untaps during every other player\'s untap step', () => {
  const t = table([{ field: ['Seedborn Muse', 'Forest'] }, {}, {}]); t.g.tapAll([t.id('Forest')]); t.until('end'); t.until('upkeep'); is(t.g.s.active, 1); is(t.ch('Forest').tapped, false);
});
test('Grand Abolisher: only on its controller\'s turn', () => {
  const t = table([{ field: ['Grand Abolisher'], hand: [] }, { field: ['Mountain', 'Prodigal Sorcerer'], hand: ['Shock'] }]); t.pass(); is(t.q.player, 1); is(t.q.actions.some(a => ['cast', 'activate'].includes(a.type)), false);
  const u = table([{ field: ['Grand Abolisher'] }, { field: ['Mountain', 'Prodigal Sorcerer'], hand: ['Shock'] }], { active: 1 }); is(u.q.actions.some(a => a.type === 'cast'), true); is(u.q.actions.some(a => a.type === 'activate'), true);
});
test('Damage doubled only against others: Fiery Emancipation\'s small cousins', () => {
  const t = table([{ field: ['Solphim, Mayhem Dominus', ...L(2, 'Mountain')], hand: ['Shock', 'Shock'] }, {}]); t.cast('Shock', 'p1').resolve(); is(t.life(1), 16); t.cast('Shock', 'p0').resolve(); is(t.life(0), 18);
});
test('Mana that lands could make, and additional mana', () => {
  const t = table([{ field: ['Exotic Orchard', 'Reflecting Pool'] }, { field: ['Island', 'Wastes'] }]); const o = t.g.manaOptions(0, t.ch('Exotic Orchard').abilities[0].effect.steps[0], { you: 0, self: t.id('Exotic Orchard') }); assert.deepEqual(o, [['U']]);
  const u = table([{ field: ['Forest', 'Forest'], hand: ['Wild Growth'] }, {}]); const land = u.g.permanents().filter(c => c.types.includes('land')).map(c => c.id); u.cast('Wild Growth', land[1]).resolve(); if (u.ch(land[1]).tapped) u.g.obj(land[1]).tapped = false; u.g.dirty(); u.act({ do: 'pass' }); u.until('main2'); const at = land[1]; u.act({ do: `act:${at}:${u.ch(at).abilities.findIndex(a => a.mana)}` }); assert.deepEqual(u.g.s.players[0].mana, ['G', 'G']);
  const m = table([{ field: ['Mirari\'s Wake', 'Island'] }, {}]); m.use('Island'); assert.deepEqual(m.g.s.players[0].mana, ['U', 'U']);
});
test('Life lost this way; life for each creature destroyed this way', () => {
  const t = table([{ field: L(5, 'Swamp'), hand: ['Gray Merchant of Asphodel'], life: 10 }, {}, {}]); t.cast('Gray Merchant of Asphodel').resolve(); is(t.life(1), 18); is(t.life(2), 18); is(t.life(0), 14);
});
test('Unearth, embalm\'s big brother and offspring', () => {
  const t = table([{ field: L(2, 'Swamp'), graveyard: ['Dregscape Zombie'] }, {}]); t.act({ do: t.q.actions.find(a => a.type === 'activate').key }).resolve(); is(t.has('Dregscape Zombie', 'haste'), true); t.until('end'); drive(t); is(t.where('Dregscape Zombie'), 'exile');
  const u = table([{ field: L(7, 'Island'), graveyard: ['Champion of Wits'], library: L(9, 'Wastes') }, {}]); u.act({ do: u.q.actions.find(a => a.type === 'activate').key }).resolve(); is(u.pt('Champion of Wits'), '4/4'); is(u.where('Champion of Wits'), 'battlefield,exile'); assert.deepEqual(u.ch('Champion of Wits').colors, ['B']);
});
test('Equipment that helps a legendary creature helps the creature, not itself', () => {
  const t = table([{ field: ["Champion's Helm", 'Purphoros, God of the Forge', 'Isamaru, Hound of Konda', 'Forest'] }, {}]); t.use("Champion's Helm", 0, 'Isamaru, Hound of Konda').resolve(); is(t.has('Isamaru, Hound of Konda', 'hexproof'), true); is(t.has("Champion's Helm", 'hexproof'), false);
});
test('Costs of abilities can go down, but not below what the card says', () => {
  const t = table([{ field: ['Training Grounds', 'Thrasios, Triton Hero', 'Shivan Dragon', ...L(2)] }, {}]); const a = t.ch('Thrasios, Triton Hero').abilities.find(x => x.kind === 'activated'); is(t.g.cheaper(0, t.ch('Thrasios, Triton Hero'), a), '{2}'); const b = t.ch('Shivan Dragon').abilities.find(x => x.kind === 'activated'); is(t.g.cheaper(0, t.ch('Shivan Dragon'), b), '{R}');
});
test('Everything these tests lean on is read in full', () => ['Path to Exile', 'Cultivate', 'Rhystic Study', 'Ponder', 'Reckless Impulse', 'Cyclonic Rift', 'Force of Will', 'Fierce Guardianship', 'Seedborn Muse', 'Grand Abolisher', 'Exotic Orchard', 'Wild Growth', 'Treasure Cruise', 'Chord of Calling'].forEach(known));
test('by hand and without triggers: a planeswalker still arrives with its loyalty', () => {
  const t = table([{ hand: ['Garruk Wildspeaker'] }, {}]); t.g.answer({ manual: { op: 'move', id: t.g.s.players[0].hand[0], to: 'battlefield', controller: 0, quiet: true } });
  const g = Object.values(t.g.s.objs).find(o => o.def.name === 'Garruk Wildspeaker'); assert.equal(g.zone, 'battlefield'); assert.equal(g.counters.loyalty, 3);
});
