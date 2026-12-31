// The nasty ones. Real cards, answers taken from the Comprehensive Rules, official rulings and this project's rules guide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table, lands } from './helper.mjs';
const eq = assert.equal;
const wurmLib = ['Island', 'Panglacial Wurm', 'Plains', 'Forest', 'Island'];

test('Panglacial Wurm: cast from the library in the middle of a search', () => {
  const t = table([{ field: ['Evolving Wilds', ...lands(7)], library: wurmLib }, {}]).use('Evolving Wilds').pass(2);
  eq(t.q.what, 'search'); eq(t.stack().length, 1);
  const w = t.id('Panglacial Wurm'); t.say('cast:' + w);
  eq(t.q.what, 'search'); // the search picks up where it left off
  assert.deepEqual(t.stack().slice(1), ['Panglacial Wurm']);
  assert.ok(!t.q.options.some(o => o.label === 'Panglacial Wurm')); assert.deepEqual(t.q.library.map(i => t.g.name(i)), ['Island', 'Plains', 'Forest', 'Island']);
  t.say('Plains'); eq(t.where('Plains'), 'battlefield'); eq(t.q.kind, 'priority'); assert.deepEqual(t.stack(), ['Panglacial Wurm']);
  t.resolve(); eq(t.pt('Panglacial Wurm'), '9/5');
});
test('Panglacial Wurm: two of them in one search', () => {
  const t = table([{ field: ['Evolving Wilds', ...lands(14)], library: ['Panglacial Wurm', 'Plains', 'Panglacial Wurm'] }, {}]).use('Evolving Wilds').pass(2);
  t.say(t.q.options.find(o => o.cast).key).say(t.q.options?.find(o => o.cast)?.key ?? t.g.decision.options.find(o => o.cast).key).say('Plains').resolve(); eq(t.ids('Panglacial Wurm').length, 2);
});
test('Panglacial Wurm: a cast that goes wrong is undone completely, and the search goes on (734.1)', () => {
  const t = table([{ field: ['Evolving Wilds', ...lands(7)], library: wurmLib }, {}]); t.hand({ op: 'payByHand', player: 0, on: true });
  t.use('Evolving Wilds').pass(2); const order = t.q.library.map(i => t.g.name(i));
  t.say(t.q.options.find(o => o.cast).key); eq(t.q.kind, 'pay'); const f = t.q.actions.find(a => a.type === 'mana'); t.act({ do: f.key }); t.act({ do: t.q.actions[0].key }); eq(t.q.pool.length, 2);
  t.act({ cancel: true }); eq(t.q.what, 'search'); assert.deepEqual(t.q.library.map(i => t.g.name(i)), order);
  eq(t.g.s.players[0].mana.length, 0); assert.ok(t.ids('Forest').every(i => !t.g.obj(i).tapped)); eq(t.stack().length, 1);
});
test('Panglacial Wurm: "whenever you cast" waits until the search has finished', () => {
  const t = table([{ field: ['Evolving Wilds', 'Aetherflux Reservoir', ...lands(7)], library: wurmLib }, {}]).use('Evolving Wilds').pass(2);
  t.say(t.q.options.find(o => o.cast).key); eq(t.stack().length, 2); t.say('Island'); eq(t.stack().length, 2); eq(t.stack().at(-1), 'Aetherflux Reservoir');
});
test('Panglacial Wurm: Teferi says sorcery speed only, and this isn\'t that', () => {
  const t = table([{ field: ['Evolving Wilds', ...lands(7)], library: wurmLib }, { field: ['Teferi, Time Raveler'] }]).use('Evolving Wilds').pass(2); assert.ok(!t.q.options.some(o => o.cast));
});
test('Panglacial Wurm: Rule of Law and a fetch that is itself a spell', () => {
  const t = table([{ field: ['Rule of Law', ...lands(9)], hand: ['Rampant Growth'], library: wurmLib }, {}]).cast('Rampant Growth').pass(2); eq(t.q.what, 'search'); assert.ok(!t.q.options.some(o => o.cast));
});
test('Panglacial Wurm: a creature used for mana in mid-search is gone afterwards', () => {
  const t = table([{ field: ['Evolving Wilds', 'Phyrexian Altar', 'Grizzly Bears', ...lands(6)], library: wurmLib }, {}]).use('Evolving Wilds').pass(2);
  t.say(t.q.options.find(o => o.cast).key); eq(t.q.kind, 'pay'); t.act({ do: t.q.actions.find(a => /Altar/.test(a.label)).key }); if (t.q.what === 'mana') t.say('{G}');
  if (t.q.kind === 'pay') t.act({ auto: true }); eq(t.q.what, 'search'); eq(t.where('Grizzly Bears'), 'graveyard'); eq(t.stack().at(-1), 'Panglacial Wurm');
});

test('Humility and Opalescence, all three timestamp orders (official ruling)', () => {
  let t = table([{ field: ['Opalescence', 'Humility'] }, {}]); eq(t.pt('Humility'), '1/1');
  t = table([{ field: ['Humility', 'Opalescence'] }, {}]); eq(t.pt('Humility'), '4/4');
  t = table([{ field: ['Opalescence', 'Humility', 'Opalescence'] }, {}]); const [a, b] = t.ids('Opalescence'); eq(t.pt(b), '1/1'); eq(t.pt('Humility'), '4/4'); eq(t.pt(a), '4/4');
  t = table([{ field: ['Opalescence', 'Opalescence', 'Humility', 'Grizzly Bears'] }, {}]); for (const n of [...t.ids('Opalescence'), 'Humility', 'Grizzly Bears']) eq(t.pt(n), '1/1');
});
test('Blood Moon and Urborg: dependency, not timestamps', () => {
  for (const order of [['Blood Moon', 'Urborg, Tomb of Yawgmoth', 'Plains'], ['Urborg, Tomb of Yawgmoth', 'Blood Moon', 'Plains']]) {
    const t = table([{ field: order }, {}]); assert.deepEqual(t.ch('Urborg, Tomb of Yawgmoth').subtypes, ['Mountain']); assert.deepEqual(t.ch('Plains').subtypes, ['Plains']);
  }
});
test('Oko on Magus of the Moon: lands stay Mountains (613.6)', () => {
  const t = table([{ field: ['Oko, Thief of Crowns', 'Command Tower'] }, { field: ['Magus of the Moon'] }]).use('Oko, Thief of Crowns', 1, 'Magus of the Moon').resolve();
  eq(t.pt('Magus of the Moon'), '3/3'); assert.deepEqual(t.ch('Magus of the Moon').subtypes, ['Elk']); assert.deepEqual(t.ch('Magus of the Moon').colors, ['G']); assert.deepEqual(t.ch('Command Tower').subtypes, ['Mountain']);
});
test('a +1/+1 counter counts after "becomes 1/1" (7b before 7c)', () => {
  const t = table([{ field: ['Humility', 'Serra Angel'] }, {}]); t.hand({ op: 'counters', id: t.id('Serra Angel'), n: 1 }); eq(t.pt('Serra Angel'), '2/2'); assert.ok(!t.has('Serra Angel', 'flying'));
});
test('Dryad Arbor under Blood Moon is still a creature', () => { const t = table([{ field: ['Blood Moon', 'Dryad Arbor'] }, {}]); const c = t.ch('Dryad Arbor'); assert.ok(c.types.includes('creature')); assert.deepEqual([...c.subtypes].sort(), ['Dryad', 'Mountain']); });

test('Giada\'s table from the guide', () => {
  const run = (field, hand) => { const t = table([{ field: [...field, ...lands(5, 'Plains')], hand: [hand] }, {}]).cast(hand).resolve(); return t; };
  eq(run(['Giada, Font of Hope'], 'Serra Angel').pt('Serra Angel'), '5/5'); // 4/4 + 1
  eq(run(['Giada, Font of Hope', 'Baneslayer Angel'], 'Serra Angel').pt('Serra Angel'), '6/6');
  eq(run([], 'Serra Angel').pt('Serra Angel'), '4/4'); eq(run(['Baneslayer Angel'], 'Giada, Font of Hope').pt('Giada, Font of Hope'), '2/2');
});
test('Hardened Scales and Doubling Season: the controller picks the order (616.1)', () => {
  const go = first => { const t = table([{ field: ['Hardened Scales', 'Doubling Season', 'Grizzly Bears', 'Forest'], hand: ['Battlegrowth'] }, {}]).cast('Battlegrowth', 'Grizzly Bears').pass(2); eq(t.q.what, 'replacement'); t.say(first); return t.pt('Grizzly Bears'); };
  eq(go('Hardened Scales'), '6/6'); eq(go('Doubling Season'), '5/5');
});
test('entering with counters is doubled too, and a planeswalker\'s cost isn\'t', () => {
  const t = table([{ field: ['Doubling Season', ...lands(5), ...lands(2, 'Island')], hand: ['Oko, Thief of Crowns'] }, {}]).cast('Oko, Thief of Crowns').resolve(); eq(t.g.obj(t.id('Oko, Thief of Crowns')).counters.loyalty, 8);
  t.use('Oko, Thief of Crowns', 0).resolve(); eq(t.g.obj(t.id('Oko, Thief of Crowns')).counters.loyalty, 10); eq(t.g.s.zones.battlefield.filter(i => t.g.name(i) === 'Food').length, 2);
});
test('two creatures that die together see each other die (603.10)', () => {
  const t = table([{ field: ['Blood Artist', 'Zulaport Cutthroat', 'Plains', 'Plains', 'Plains', 'Plains'], hand: ['Day of Judgment'] }, {}]).cast('Day of Judgment').pass(2); while (t.q.kind === 'choose') t.act({ pick: t.q.what === 'target' ? ['p1'] : t.q.options.slice(0, t.q.min).map(o => o.key) });
  t.resolve(); while (t.q.kind === 'choose') { t.act({ pick: ['p1'] }); t.resolve(); }
  eq(t.life(0), 24); eq(t.life(1), 16); // 2 deaths seen by each of 2
});
test('toughness 0 kills an indestructible creature; damage doesn\'t', () => {
  let t = table([{ field: ['Darksteel Myr', ...lands(3, 'Swamp')], hand: ['Grasp of Darkness'] }, {}]).cast('Grasp of Darkness', 'Darksteel Myr').resolve(); eq(t.where('Darksteel Myr'), 'graveyard');
  t = table([{ field: ['Darksteel Myr', 'Mountain'], hand: ['Shock'] }, {}]).cast('Shock', 'Darksteel Myr').resolve(); eq(t.where('Darksteel Myr'), 'battlefield');
});
test('persist and a -1/-1 counter; undying comes back once', () => {
  let t = table([{ field: ['Kitchen Finks', 'Mountain', 'Mountain'], hand: ['Lightning Bolt', 'Shock'] }, {}]).cast('Lightning Bolt', 'Kitchen Finks').resolve(); eq(t.pt('Kitchen Finks'), '2/1'); eq(t.life(0), 22);
  t.cast('Shock', 'Kitchen Finks').resolve(); eq(t.where('Kitchen Finks'), 'graveyard');
  t = table([{ field: ['Young Wolf', 'Mountain'], hand: ['Shock'] }, {}]).cast('Shock', 'Young Wolf').resolve(); eq(t.pt('Young Wolf'), '2/2');
});
test('Banisher Priest: exile ends at once when it leaves, without the stack (610.3)', () => {
  const t = table([{ field: ['Plains', 'Plains', 'Plains'], hand: ['Banisher Priest'] }, { field: ['Serra Angel', 'Mountain'], hand: ['Shock'] }]).cast('Banisher Priest').pass(2);
  if (t.q.kind === 'choose') t.say('Serra Angel'); t.resolve(); eq(t.where('Serra Angel'), 'exile'); t.pass().cast('Shock', 'Banisher Priest').resolve(); eq(t.where('Serra Angel'), 'battlefield');
});
test('Banisher Priest killed in response: nothing is ever exiled', () => {
  const t = table([{ field: ['Plains', 'Plains', 'Plains'], hand: ['Banisher Priest'] }, { field: ['Serra Angel', 'Mountain'], hand: ['Shock'] }]).cast('Banisher Priest').pass(2);
  if (t.q.kind === 'choose') t.say('Serra Angel'); t.pass().cast('Shock', 'Banisher Priest').resolve(); eq(t.where('Serra Angel'), 'battlefield');
});
test('split second thoughts: sacrifice the creature that made the spell cheaper (601.2f)', () => {
  const t = table([{ field: ['Goblin Electromancer', 'Phyrexian Altar', 'Island', 'Mountain'], hand: ['Divination'] }, {}]); // {2}{U} becomes {1}{U}
  t.hand({ op: 'payByHand', player: 0, on: true }); t.cast('Divination'); eq(t.q.cost, '{1}{U}');
  t.act({ do: t.q.actions.find(a => /Altar/.test(a.label)).key }); if (t.q.what === 'mana') t.say('{R}'); eq(t.where('Goblin Electromancer'), 'graveyard'); eq(t.q.cost, '{1}{U}'); t.act({ do: t.q.actions.find(a => /Island/.test(a.label)).key }).act({ do: 'pay' }); assert.deepEqual(t.stack(), ['Divination']);
});
test('Reconnaissance after damage: untap, and the damage stays dealt', () => {
  const t = table([{ field: ['Reconnaissance', 'Grizzly Bears'] }, {}]).attack({ 'Grizzly Bears': 'p1' }).until('damage'); eq(t.life(1), 18); t.use('Reconnaissance', 0, 'Grizzly Bears').resolve(); eq(t.g.obj(t.id('Grizzly Bears')).tapped, false); eq(t.life(1), 18);
});
test('Isshin doubles attack triggers', () => {
  const t = table([{ field: ['Isshin, Two Heavens as One', 'Hellrider'] }, {}]).attack({ Hellrider: 'p1' }).resolve(); eq(t.life(1), 18);
});
test('Panharmonicon and Torpor Orb', () => {
  let t = table([{ field: ['Panharmonicon', 'Forest', 'Forest', 'Forest'], hand: ['Elvish Visionary'] }, {}]).cast('Elvish Visionary').resolve(); eq(t.g.s.players[0].hand.length, 2);
  t = table([{ field: ['Torpor Orb', 'Forest', 'Forest'], hand: ['Elvish Visionary'] }, {}]).cast('Elvish Visionary').resolve(); eq(t.g.s.players[0].hand.length, 0);
});
test('a commander costs {2} more each time, and may go home (903.8, 903.9a)', () => {
  const t = table([{ commanders: ['Giada, Font of Hope'], field: ['Swords to Plowshares', ...lands(8, 'Plains')].slice(1), hand: ['Swords to Plowshares'] }, {}, {}], { format: 'commander' });
  eq(t.life(0), 40); t.cast('Giada, Font of Hope').resolve(); t.cast('Swords to Plowshares', 'Giada, Font of Hope').resolve().say('yes'); eq(t.where('Giada, Font of Hope'), 'command');
  t.cast('Giada, Font of Hope'); eq(t.ids('Plains').filter(i => t.g.obj(i).tapped).length, 7);
});
test('Aura on a creature that disappears; Equipment stays', () => {
  const t = table([{ field: ['Grizzly Bears', 'Bonesplitter', 'Forest', 'Mountain', ...lands(1)], hand: ['Rancor', 'Shock'] }, {}]).cast('Rancor', 'Grizzly Bears').resolve(); eq(t.pt('Grizzly Bears'), '4/2'); assert.ok(t.has('Grizzly Bears', 'trample'));
  t.use('Bonesplitter', 0, 'Grizzly Bears').resolve(); eq(t.pt('Grizzly Bears'), '6/2'); t.hand({ op: 'move', id: t.id('Grizzly Bears'), to: 'graveyard' }).resolve();
  eq(t.where('Bonesplitter'), 'battlefield'); eq(t.where('Rancor'), 'hand');
});
test('Clone copies what is printed, not counters', () => {
  const t = table([{ field: ['Grizzly Bears', 'Glorious Anthem', ...lands(4, 'Island')], hand: ['Clone'] }, {}]); t.hand({ op: 'counters', id: t.id('Grizzly Bears'), n: 3 }); t.cast('Clone').pass(2).say('Grizzly Bears'); eq(t.ids('Grizzly Bears').length, 2); eq(t.pt(t.ids('Grizzly Bears')[1]), '3/3');
});
test('infect: -1/-1 counters and poison; ten poison loses', () => {
  const t = table([{ field: ['Glistener Elf', 'Forest', 'Forest', 'Forest'], hand: ['Giant Growth', 'Giant Growth', 'Giant Growth'] }, {}]).attack({ 'Glistener Elf': 'p1' }).pass(2); t.until('blockers');
  for (let i = 0; i < 3; i++) t.cast('Giant Growth', 'Glistener Elf').resolve(); t.pass(2); eq(t.g.s.over?.winner, 0); eq(t.life(1), 20);
});
test('Lion\'s Eye Diamond is a mana ability, but not while paying', () => {
  const t = table([{ field: ["Lion's Eye Diamond", 'Phyrexian Altar'], hand: ['Grizzly Bears'] }, {}]); assert.throws(() => t.cast('Grizzly Bears'), /Not enough mana/); t.use("Lion's Eye Diamond"); if (t.q.what === 'mana') t.say('{G}{G}{G}'); eq(t.g.s.players[0].mana.length, 3); eq(t.stack().length, 0);
});
test('Chromatic Sphere is no longer a mana ability (605.1a)', () => {
  const t = table([{ field: ['Chromatic Sphere', 'Forest'] }, {}]).use('Chromatic Sphere'); eq(t.stack().length, 1); t.pass(2); if (t.q.what === 'mana') t.say('{G}'); eq(t.g.s.players[0].hand.length, 1);
});
test('an intervening "if" is checked twice (603.4)', () => {
  const t = table([{ field: ['Felidar Sovereign', 'Mountain'], life: 41 }, { field: ['Mountain'], hand: ['Lightning Bolt'] }], { step: 'untap' }).until('upkeep'); assert.deepEqual(t.stack(), ['Felidar Sovereign']);
  t.pass().cast('Lightning Bolt', 'p0').resolve(); eq(t.g.s.over, null); eq(t.life(0), 38);
});
test('Zulaport Cutthroat drains every opponent in a four-player game; Blood Artist only its target', () => {
  const t = table([{ field: ['Zulaport Cutthroat', 'Blood Artist', 'Doomed Traveler', 'Mountain'], hand: ['Shock'] }, {}, {}, {}]);
  t.cast('Shock', 'Doomed Traveler').pass(4); while (t.g.decision.kind !== 'priority') { const q = t.g.decision; t.act({ pick: q.what === 'orderTriggers' ? q.options.map(o => o.key) : ['p2'] }); }
  assert.deepEqual(t.stack().sort(), ['Blood Artist', 'Doomed Traveler', 'Zulaport Cutthroat']); t.resolve();
  assert.deepEqual([0, 1, 2, 3].map(i => t.life(i)), [22, 19, 18, 19]);
});
test('Zulaport Cutthroat: its own death counts, two dying together drain twice, and a player who has left is skipped', () => {
  const t = table([{ field: ['Zulaport Cutthroat', 'Doomed Traveler', ...lands(4, 'Plains')], hand: ['Day of Judgment'] }, {}, { life: 1 }, {}]);
  t.cast('Day of Judgment').pass(4); while (t.g.decision.kind !== 'priority') t.act({ pick: t.g.decision.options.map(o => o.key) });
  t.resolve(); assert.deepEqual([0, 1, 3].map(i => t.life(i)), [22, 18, 18]); assert.ok(t.g.s.players[2].lost); eq(t.g.s.over, null);
});
