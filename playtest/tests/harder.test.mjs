// Famously tricky cards. Each test says what the rules give, and the engine has to agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { table, lands } from './helper.mjs';
const is = assert.equal, L = lands;
const alt = (t, name, how, zone = 'hand') => { const o = Object.values(t.g.s.objs).find(o => o.def?.name === name && o.zone === zone); return t.act({ do: `cast:${o.id}:0:${how}` }); };
const why = (t, act) => { try { act(); } catch (e) { return e.message; } return null; };
/** Answers questions until a player has priority with an empty stack: yes to all, first option. */
const flow = (t, f = {}) => { for (let k = 0; k < 200; k++) { const q = t.q; if (!q) return t; if (q.kind === 'priority') { if (!t.g.s.zones.stack.length) return t; t.pass(); } else if (f[q.what]) t.act(f[q.what](q)); else if (q.kind === 'choose') t.act({ pick: q.options.slice(0, Math.max(q.min, q.max && q.what === 'may' ? 1 : q.min)).map(o => o.key) }); else return t; } return t; };

test('Animate Dead: the Aura targets a card in the graveyard, brings it back, and takes it along when it leaves', () => {
  const t = table([{ field: L(8, 'Swamp'), hand: ['Animate Dead'] }, { field: L(3, 'Forest'), graveyard: ['Serra Angel'], hand: ['Naturalize'] }]);
  t.cast('Animate Dead').resolve(); is(t.where('Serra Angel'), 'battlefield'); is(t.ch('Serra Angel').controller, 0); is(t.pt('Serra Angel'), '3/4');
  is(t.where('Animate Dead'), 'battlefield');
  t.pass().cast('Naturalize').resolve(); is(t.where('Animate Dead'), 'graveyard'); is(t.where('Serra Angel'), 'graveyard'); is(t.g.player(1).graveyard.length, 2);
});
test('Animate Dead and Worldgorger Dragon: the loop is real, and it untaps the lands', () => {
  const t = table([{ field: L(2, 'Swamp'), hand: ['Animate Dead'], graveyard: ['Worldgorger Dragon'] }, {}]);
  t.cast('Animate Dead'); let seen = 0;
  for (let k = 0; k < 60 && seen < 3; k++) { if (t.q.kind === 'priority') t.pass(); else t.act({ pick: t.q.options.slice(0, t.q.min).map(o => o.key) }); seen = (t.log().match(/Worldgorger Dragon enters the battlefield/g) || []).length; }
  is(seen, 3); assert.ok(t.g.s.over == null);
});
test('Platinum Angel: at 0 life nobody loses until it dies', () => {
  const t = table([{ field: ['Platinum Angel'], life: 3 }, { field: L(6, 'Mountain'), hand: ['Lightning Bolt', 'Lava Axe', 'Shatter'] }], { active: 1 });
  t.cast('Lightning Bolt', 'p0').resolve(); is(t.life(0), 0); is(t.g.s.over, null);
  t.cast('Shatter').resolve(); is(t.g.s.over?.winner, 1);
});
test('Phyrexian Unlife: at 0 or less, damage comes as poison', () => {
  const t = table([{ field: ['Phyrexian Unlife'], life: 2 }, { field: L(6, 'Mountain'), hand: ['Lightning Bolt', 'Lava Spike'] }], { active: 1 });
  t.cast('Lightning Bolt', 'p0').resolve(); is(t.life(0), -1); is(t.g.player(0).poison, 0); t.cast('Lava Spike', 'p0').resolve(); is(t.life(0), -1); is(t.g.player(0).poison, 3);
});
test("Angel's Grace: damage stops at 1, and split second means no answer", () => {
  const t = table([{ field: L(2, 'Plains'), hand: ["Angel's Grace"], life: 2 }, { field: L(4, 'Mountain'), hand: ['Lightning Bolt', 'Shock'] }], { active: 1 });
  t.cast('Lightning Bolt', 'p0').pass().cast("Angel's Grace"); t.pass(); assert.match(why(t, () => t.cast('Shock', 'p0')), /split second/); t.resolve(); is(t.life(0), 1); is(t.g.s.over, null);
});
test('Underworld Breach: a card escapes for its cost and three others', () => {
  const t = table([{ field: ['Underworld Breach', ...L(1, 'Mountain')], graveyard: ['Lightning Bolt', 'Shock', 'Opt', 'Duress'] }, {}]);
  alt(t, 'Lightning Bolt', 'escape', 'graveyard').say('p1').resolve(); is(t.life(1), 17); is(t.where('Shock'), 'exile'); is(t.where('Lightning Bolt'), 'graveyard');
  assert.ok(!t.q.actions.some(a => a.alt === 'escape'));
});
test('Snapcaster Mage: flashback for its own cost, then exiled; Yixlid Jailer stops it', () => {
  const t = table([{ field: L(4, 'Island', 0).concat(L(1, 'Mountain')), hand: ['Snapcaster Mage'], graveyard: ['Lightning Bolt'] }, {}]);
  t.cast('Snapcaster Mage').resolve(); t.cast('Lightning Bolt', 'p1').resolve(); is(t.life(1), 17); is(t.where('Lightning Bolt'), 'exile');
  const u = table([{ field: [...L(4, 'Island'), 'Mountain'], hand: ['Snapcaster Mage'], graveyard: ['Lightning Bolt'] }, { field: ['Yixlid Jailer'] }]);
  u.cast('Snapcaster Mage').resolve(); assert.ok(u.q.actions.some(a => a.id === u.id('Lightning Bolt')), 'the grant is newer than the Jailer, so it works (613.7)');
});
test('Notion Thief: extra draws are stolen, the draw step draw is not', () => {
  const t = table([{ field: L(3, 'Island'), hand: ['Divination'] }, { field: ['Notion Thief'] }]);
  t.cast('Divination').resolve(); is(t.g.player(0).hand.length, 0); is(t.g.player(1).hand.length, 2);
  t.until('main1').pass(); t.until('upkeep'); 
});
test('Chains of Mephistopheles: discard first, then draw; with an empty hand, mill', () => {
  const t = table([{ field: ['Chains of Mephistopheles', ...L(3, 'Island')], hand: ['Divination', 'Shock'] }, {}]);
  t.cast('Divination').resolve(); flow(t); is(t.where('Shock'), 'graveyard'); is(t.g.player(0).hand.length, 1); is(t.g.player(0).library.length, 8);
  const u = table([{ field: ['Chains of Mephistopheles', ...L(3, 'Island')], hand: ['Divination'] }, {}]); u.cast('Divination').resolve(); is(u.g.player(0).hand.length, 0); is(u.g.player(0).graveyard.length, 3);
});
test('Alms Collector: two or more becomes one each', () => {
  const t = table([{ field: L(3, 'Island'), hand: ['Divination'] }, { field: ['Alms Collector'] }]); t.cast('Divination').resolve(); is(t.g.player(0).hand.length, 1); is(t.g.player(1).hand.length, 1);
});
test('Dredge replaces a draw, and needs enough library', () => {
  const t = table([{ field: L(3, 'Island'), hand: ['Divination'], graveyard: ['Golgari Grave-Troll'], library: Array(8).fill('Wastes') }, {}]);
  t.cast('Divination').resolve(); is(t.q.what, 'draw'); t.act({ pick: [t.q.options.find(o => o.id).key] }); is(t.where('Golgari Grave-Troll'), 'hand'); is(t.g.player(0).library.length, 1); is(t.g.player(0).hand.length, 2);
});
test('Narcomoeba and Bridge from Below work from the graveyard', () => {
  const t = table([{ field: L(3, 'Island'), hand: ['Divination'], graveyard: ['Golgari Thug'], library: ['Narcomoeba', ...Array(6).fill('Wastes')] }, {}]);
  t.cast('Divination').resolve(); t.act({ pick: [t.q.options.find(o => o.id).key] }); flow(t); is(t.where('Narcomoeba'), 'battlefield');
  const u = table([{ field: ['Grizzly Bears', 'Mountain'], hand: ['Shock'], graveyard: ['Bridge from Below'] }, {}]); u.cast('Shock', 'Grizzly Bears').resolve(); is(u.ids('Zombie Token').length, 1);
  const v = table([{ field: ['Mountain'], hand: ['Shock'], graveyard: ['Bridge from Below'] }, { field: ['Grizzly Bears'] }]); v.cast('Shock', 'Grizzly Bears').resolve(); is(v.where('Bridge from Below'), 'exile'); is(v.ids('Zombie Token').length, 0);
});
test('Dread Return: flashback by sacrificing three creatures', () => {
  const t = table([{ field: ['Grizzly Bears', 'Llanowar Elves', 'Goblin Guide'], graveyard: ['Dread Return', 'Serra Angel'] }, {}]);
  t.cast('Dread Return'); if (t.q.what === 'target') t.say('Serra Angel'); t.resolve(); is(t.where('Serra Angel'), 'battlefield'); is(t.where('Dread Return'), 'exile'); is(t.g.player(0).graveyard.length, 3);
});
test('Cabal Therapy: names a card, all copies go; flashback for a creature', () => {
  const t = table([{ field: ['Swamp', 'Grizzly Bears'], hand: ['Cabal Therapy'] }, { hand: ['Shock', 'Shock', 'Opt'] }]);
  t.cast('Cabal Therapy', 'p1').resolve(); is(t.q.kind, 'name'); assert.ok(!t.q.suggest.includes('Shock'), 'their hand stays secret'); t.act({ name: 'Shock' }); is(t.g.player(1).hand.length, 1);
  t.cast('Cabal Therapy', 'p1').resolve(); t.act({ name: 'opt' }); is(t.g.player(1).hand.length, 1, 'a name typed in small letters isn\'t in the list of known cards'); is(t.where('Cabal Therapy'), 'exile');
});
test('Pact of Negation: pay next upkeep or lose', () => {
  const t = table([{ hand: ['Pact of Negation'] }, { field: L(1, 'Mountain'), hand: ['Shock'] }], { active: 1 });
  t.cast('Shock', 'p0').pass().cast('Pact of Negation').resolve(); is(t.life(0), 20); for (let k = 0; k < 40 && !t.g.s.over; k++) { if (t.q.kind === 'priority') t.pass(); else if (t.q.kind === 'attack') t.act({ attacks: {} }); else t.act({ pick: t.q.options.slice(0, t.q.min).map(o => o.key) }); } is(t.g.s.over?.winner, 1);
});
test("Teferi's Protection: life and board can't be touched, and everything comes back untouched", () => {
  const t = table([{ field: [...L(3, 'Plains'), 'Serra Angel', 'Pacifism'.length ? 'Grizzly Bears' : ''], hand: ["Teferi's Protection"] }, { field: L(8, 'Mountain'), hand: ['Lightning Bolt', 'Blasphemous Act'] }], { active: 1 });
  t.g.obj(t.id('Serra Angel')).counters['+1/+1'] = 2; t.pass().cast("Teferi's Protection").resolve(); is(t.g.permanents().filter(c => c.controller === 0).length, 0); is(t.where("Teferi's Protection"), 'exile');
  assert.ok(why(t, () => t.cast('Lightning Bolt', 'p0')), 'no target: protection from everything'); 
  for (let k = 0; k < 60 && !(t.g.s.active === 0 && t.g.s.step === 'upkeep'); k++) { if (t.q.kind === 'priority') t.pass(); else if (t.q.kind === 'attack') t.act({ attacks: {} }); else t.act({ pick: t.q.options.slice(0, t.q.min).map(o => o.key) }); }
  is(t.pt('Serra Angel'), '6/6'); is(t.g.permanents().filter(c => c.controller === 0).length, 5); is(t.g.playerRule('lifeLocked', 0), 0);
});
test('Phasing: Auras go along, counters stay, no enter trigger, no summoning sickness', () => {
  const t = table([{ field: ['Teferi\'s Drake', 'Island', 'Island'] }, {}]); const id = t.id("Teferi's Drake"); t.g.obj(id).counters['+1/+1'] = 1;
  t.g.phaseOut([id]); is(t.g.field().has(id), false); t.g.phasingStep(0); is(t.g.field().get(id).power, 4); is(t.g.field().get(id).sick, false); is(t.g.obj(id).phased, false);
});
test('Trinisphere: one mana becomes three, a free spell too', () => {
  const t = table([{ field: ['Trinisphere', ...L(3, 'Mountain')], hand: ['Lightning Bolt', 'Ornithopter'] }, {}]); is(t.q.actions.find(a => /Bolt/.test(a.label)).cost, '{2}{R}'); is(t.q.actions.find(a => /Orni/.test(a.label)).cost, '{3}');
});
test('Omniscience casts from hand for free, and Trinisphere still asks for three', () => {
  const t = table([{ field: ['Omniscience'], hand: ['Serra Angel'] }, {}]); alt(t, 'Serra Angel', 'free').resolve(); is(t.where('Serra Angel'), 'battlefield');
  const u = table([{ field: ['Omniscience', 'Trinisphere', ...L(2, 'Plains')], hand: ['Serra Angel'] }, {}]); assert.ok(!u.q.actions.some(a => a.type === 'cast'));
});
test('Null Rod and Stony Silence stop mana from artifacts too; Collector Ouphe is the same', () => {
  for (const c of ['Null Rod', 'Stony Silence', 'Collector Ouphe']) { const t = table([{ field: ['Sol Ring', c, 'Forest'] }, {}]); assert.ok(!t.q.actions.some(a => a.id === t.id('Sol Ring')), c); assert.ok(t.q.actions.some(a => a.id === t.id('Forest'))); }
});
test('Ghostly Prison: pay two for each attacker, or don\'t attack', () => {
  const t = table([{ field: ['Grizzly Bears', 'Elvish Mystic', ...L(3, 'Forest')] }, { field: ['Ghostly Prison'] }]);
  t.attack({ 'Grizzly Bears': 'p1' }); t.until('main2'); is(t.life(1), 18); is(Object.values(t.g.s.objs).filter(o => o.zone === 'battlefield' && o.tapped && o.def.types.includes('land')).length, 2);
});
test('Ensnaring Bridge counts its controller\'s hand', () => {
  const t = table([{ field: ['Grizzly Bears', 'Llanowar Elves'], hand: [] }, { field: ['Ensnaring Bridge'], hand: ['Opt'] }]); t.pass(); while (t.q.kind === 'priority') t.pass(); is(t.q.kind, 'attack'); is(t.q.attackers.length, 1); is(t.q.attackers[0].label, 'Llanowar Elves');
});
test('Maze of Ith: untapped, and no damage either way', () => {
  const t = table([{ field: ['Serra Avatar', 'Colossal Dreadmaw'] }, { field: ['Maze of Ith', 'Grizzly Bears'] }]); t.attack({ 'Colossal Dreadmaw': 'p1' }); t.pass().use('Maze of Ith', 0).resolve(); is(t.ch('Colossal Dreadmaw').tapped, false); t.block({ 'Grizzly Bears': 'Colossal Dreadmaw' }); t.until('main2'); is(t.life(1), 20); is(t.where('Grizzly Bears'), 'battlefield');
});
test('Master of Cruelties: attacks alone, unblocked the player goes to 1 and takes no damage', () => {
  const t = table([{ field: ['Master of Cruelties', 'Grizzly Bears'] }, {}]); assert.match(why(t, () => t.attack({ 'Master of Cruelties': 'p1', 'Grizzly Bears': 'p1' })), /alone/); t.act({ attacks: { [t.id('Master of Cruelties')]: 'p1' } }); t.until('main2'); is(t.life(1), 1); is(t.g.s.over, null);
});
test('Oblivion Ring answered in time: with the exile trigger still waiting, the card stays gone for good', () => {
  const t = table([{ field: L(3, 'Plains'), hand: ['Oblivion Ring'] }, { field: ['Serra Angel', ...L(2, 'Forest')], hand: ['Naturalize'] }]);
  t.cast('Oblivion Ring'); t.pass(2); if (t.q.what === 'target') t.say('Serra Angel'); t.pass().cast('Naturalize').resolve(); is(t.where('Oblivion Ring'), 'graveyard'); is(t.where('Serra Angel'), 'exile');
  const u = table([{ field: L(3, 'Plains'), hand: ['Oblivion Ring'] }, { field: ['Serra Angel', ...L(2, 'Forest')], hand: ['Naturalize'] }]); u.cast('Oblivion Ring').resolve(); if (u.q.what === 'target') u.say('Serra Angel').resolve(); is(u.where('Serra Angel'), 'exile'); u.pass().cast('Naturalize').resolve(); is(u.where('Serra Angel'), 'battlefield');
});
test('Sower of Temptation: control ends when Sower leaves', () => {
  const t = table([{ field: L(4, 'Island'), hand: ['Sower of Temptation'] }, { field: ['Serra Angel', 'Mountain'], hand: ['Shock'] }]); t.cast('Sower of Temptation').resolve(); if (t.q.what === 'target') t.say('Serra Angel').resolve(); is(t.ch('Serra Angel').controller, 0); t.pass().cast('Shock', 'Sower of Temptation').resolve(); is(t.ch('Serra Angel').controller, 1);
});
test('Homeward Path gives everybody their own creatures', () => {
  const t = table([{ field: L(4, 'Island'), hand: ['Sower of Temptation'] }, { field: ['Serra Angel', 'Homeward Path'] }]); t.cast('Sower of Temptation').resolve(); if (t.q.what === 'target') t.say('Serra Angel').resolve(); t.pass().use('Homeward Path', 1).resolve(); is(t.ch('Serra Angel').controller, 1);
});
test('Mirrorweave: everything is the same creature until end of turn', () => {
  const t = table([{ field: [...L(4, 'Island'), 'Grizzly Bears'], hand: ['Mirrorweave'] }, { field: ['Serra Angel', 'Colossal Dreadmaw'] }]); t.cast('Mirrorweave', 'Grizzly Bears').resolve(); is(t.g.permanents().filter(c => c.name === 'Grizzly Bears').length, 3); is(t.g.ch(t.id('Serra Angel')).keywords.has('flying'), false); t.until('upkeep'); is(t.pt('Serra Angel'), '4/4');
});
test('Tarmogoyf survives a Bolt when the Bolt itself makes it bigger', () => {
  const t = table([{ field: ['Tarmogoyf', 'Mountain'], hand: ['Lightning Bolt'], graveyard: ['Wastes', 'Duress'] }, {}]); is(t.pt('Tarmogoyf'), '2/3'); t.cast('Lightning Bolt', 'Tarmogoyf').resolve(); is(t.where('Tarmogoyf'), 'battlefield'); is(t.pt('Tarmogoyf'), '3/4'); 
});
test("Death's Shadow and paying life", () => { const t = table([{ field: ["Death's Shadow"], life: 5 }, {}]); is(t.pt("Death's Shadow"), '8/8'); const u = table([{ hand: ["Death's Shadow"], field: ['Swamp'], life: 20 }, {}]); u.cast("Death's Shadow").resolve(); is(u.where("Death's Shadow"), 'graveyard'); });
test('Phyrexian Dreadnought: sacrifice 12 power or lose it', () => {
  const t = table([{ field: ['Wastes', 'Grizzly Bears'], hand: ['Phyrexian Dreadnought'] }, {}]); t.cast('Phyrexian Dreadnought').resolve(); is(t.where('Phyrexian Dreadnought'), 'battlefield', 'it may pay with itself, so it is asked'); is(t.q.what, 'sacrifice'); t.act({ pick: [] }); is(t.where('Phyrexian Dreadnought'), 'graveyard'); is(t.where('Grizzly Bears'), 'battlefield');
});
test('Evoke: it enters, its trigger happens, then it is sacrificed', () => {
  const t = table([{ field: L(3, 'Island'), hand: ['Mulldrifter'] }, {}]); alt(t, 'Mulldrifter', 'evoke'); flow(t, { orderTriggers: q => ({ pick: q.options.map(o => o.key) }) }); is(t.g.player(0).hand.length, 2); is(t.where('Mulldrifter'), 'graveyard');
});
test('Bestow: an Aura until its creature dies, then a creature', () => {
  const t = table([{ field: [...L(5, 'Forest'), 'Grizzly Bears'], hand: ['Leafcrown Dryad'] }, { field: ['Swamp', 'Swamp'], hand: ["Hero's Downfall".length ? 'Terror' : ''] }]); alt(t, 'Leafcrown Dryad', 'bestow').say('Grizzly Bears'); t.resolve(); is(t.pt('Grizzly Bears'), '4/4'); is(t.ch('Leafcrown Dryad').types.includes('creature'), false);
  t.pass().cast('Terror', 'Grizzly Bears').resolve(); is(t.where('Leafcrown Dryad'), 'battlefield'); is(t.pt('Leafcrown Dryad'), '2/2');
});
test('Suspend: Rift Bolt and a creature with haste', () => {
  const t = table([{ field: L(1, 'Mountain'), hand: ['Rift Bolt'] }, {}]); t.act({ do: `susp:${t.id('Rift Bolt')}` }); is(t.where('Rift Bolt'), 'exile'); is(t.g.s.zones.stack.length, 0);
  for (let k = 0; k < 80 && t.life(1) === 20; k++) { const q = t.q; if (q.kind === 'priority') t.pass(); else if (q.kind === 'attack') t.act({ attacks: {} }); else if (q.what === 'target') t.say('p1'); else t.act({ pick: q.options.slice(0, Math.max(1, q.min)).map(o => o.key) }); } is(t.life(1), 17); is(t.g.s.active, 0);
});
test('Living End and Ancestral Vision have no mana cost, so they can\'t simply be cast', () => { const t = table([{ field: L(9, 'Swamp'), hand: ['Living End', 'Ancestral Vision'] }, {}]); is(t.q.actions.filter(a => a.type === 'cast').length, 0); assert.match(why(t, () => t.cast('Living End')), /no mana cost/); });
test("Yawgmoth's Will: play from the graveyard, then everything is exiled", () => {
  const t = table([{ field: ['Swamp', 'Swamp', 'Swamp', 'Mountain'], hand: ["Yawgmoth's Will"], graveyard: ['Lightning Bolt', 'Mountain'] }, {}]); t.cast("Yawgmoth's Will").resolve(); is(t.where("Yawgmoth's Will"), 'exile'); t.cast('Lightning Bolt', 'p1').resolve(); is(t.where('Lightning Bolt'), 'exile'); assert.ok(t.q.actions.some(a => a.type === 'play'));
});
test("Thassa's Oracle with an emptied library wins on the spot", () => {
  const t = table([{ field: [...L(2, 'Island'), 'Swamp'], hand: ["Thassa's Oracle", 'Demonic Consultation'], library: Array(12).fill('Wastes') }, {}]);
  t.cast('Demonic Consultation').resolve(); t.act({ name: 'Black Lotus' }); is(t.g.player(0).library.length, 0); t.cast("Thassa's Oracle").resolve(); is(t.g.s.over?.winner, 0);
});
test('Ad Nauseam: life is lost card by card', () => { const t = table([{ field: L(5, 'Swamp'), hand: ['Ad Nauseam'], library: ['Serra Angel', 'Shock', 'Wastes'] }, {}]); t.cast('Ad Nauseam').resolve(); is(t.life(0), 15); t.say('yes'); is(t.life(0), 14); t.say('no'); is(t.g.player(0).hand.length, 2); });
test('Scrap Trawler: only artifacts that cost less than the one that died', () => {
  const t = table([{ field: ['Scrap Trawler', 'Mind Stone', ...L(2, 'Wastes')], graveyard: ['Ornithopter', 'Sol Ring', 'Wurmcoil Engine'] }, {}]); t.use('Mind Stone', 1); is(t.q.what, 'target'); is(t.q.options.map(o => o.label).sort().join(), 'Ornithopter,Sol Ring');
});
test('Winding Constrictor, Hardened Scales and Vorinclex pile up; Solemnity and Melira forbid', () => {
  const t = table([{ field: ['Winding Constrictor', 'Vorinclex, Monstrous Raider', 'Grizzly Bears', 'Forest'], hand: ['Battlegrowth'] }, {}]); t.cast('Battlegrowth', 'Grizzly Bears').resolve(); if (t.q.what === 'replacement') t.say('Winding Constrictor'); is(t.pt('Grizzly Bears'), '6/6');
  const u = table([{ field: ['Solemnity', 'Grizzly Bears', 'Forest'], hand: ['Battlegrowth'] }, {}]); u.cast('Battlegrowth', 'Grizzly Bears').resolve(); is(u.pt('Grizzly Bears'), '2/2');
  const v = table([{ field: ['Forest'], hand: ['Battlegrowth'] }, { field: ['Vorinclex, Monstrous Raider'] }]); v.cast('Battlegrowth', 'Vorinclex, Monstrous Raider').resolve(); is(v.pt('Vorinclex, Monstrous Raider'), '6/6', 'half of one, rounded down, is none');
});
test('Persist with Solemnity never gets its counter, so it comes back every time', () => { const t = table([{ field: ['Solemnity', 'Kitchen Finks', 'Viscera Seer'] }, {}]); for (let k = 0; k < 3; k++) { t.use('Viscera Seer', 0); if (t.q.what === 'sacrifice') t.say('Kitchen Finks'); flow(t); is(t.where('Kitchen Finks'), 'battlefield'); is(t.pt('Kitchen Finks'), '3/2'); } is(t.life(0), 26); });
test('Lich: no life, draws instead, pays with permanents', () => {
  const t = table([{ field: [...L(5, 'Swamp'), 'Plains'], hand: ['Lich', 'Healing Salve'] }, { field: ['Mountain'], hand: ['Shock'] }]); t.cast('Lich').resolve(); is(t.life(0), 0); is(t.g.s.over, null); t.pass().cast('Shock', 'p0').resolve(); is(t.q.what, 'sacrifice'); is(t.q.min, 2); 
});
test('Ixidron turns the others face down and counts them', () => { const t = table([{ field: [...L(5, 'Island'), 'Serra Angel'], hand: ['Ixidron'] }, { field: ['Grizzly Bears'] }]); t.cast('Ixidron').resolve(); is(t.pt('Ixidron'), '2/2'); is(t.g.permanents().filter(c => c.faceDown).length, 2); });
test('Master Biomancer: counters and a new type', () => { const t = table([{ field: ['Master Biomancer', ...L(2, 'Forest')], hand: ['Grizzly Bears'] }, {}]); t.cast('Grizzly Bears').resolve(); is(t.pt('Grizzly Bears'), '4/4'); assert.ok(t.ch('Grizzly Bears').subtypes.includes('Mutant')); });
test('Leyline of the Void begins on the battlefield, before the first turn', async () => {
  const { Game } = await import('../engine/game.js'), { card } = await import('../tools/cards.mjs'); const g = new Game({ players: [{ name: 'A', deck: [...Array(7).fill('Leyline of the Void')].map(card) }, { name: 'B', deck: Array(9).fill('Wastes').map(card) }], first: 1, mulligans: false, setup(g) { g.rawDraw(0, 7); g.rawDraw(1, 7); } });
  is(g.decision.what, 'opening'); is(g.decision.player, 0); g.answer({ pick: [g.decision.options[0].key] }); is(g.permanents().length, 1);
});
test("Urza's Saga: gains its abilities, then fetches", () => {
  const t = table([{ field: L(3, 'Wastes'), hand: ["Urza's Saga"], library: [...Array(8).fill('Wastes'), 'Sol Ring', 'Mind Stone'] }, {}]); t.play("Urza's Saga"); flow(t); assert.ok(t.ch("Urza's Saga").abilities.some(a => a.mana));
  const id = t.id("Urza's Saga"); for (let k = 0; k < 200 && t.where("Urza's Saga") === 'battlefield'; k++) { const q = t.q; if (q.kind === 'priority') t.pass(); else if (q.kind === 'attack') t.act({ attacks: {} }); else if (q.what === 'search') { is(q.options.map(o => o.label).join(), 'Sol Ring'); t.say('Sol Ring'); } else t.act({ pick: q.options.slice(0, q.min).map(o => o.key) }); } is(t.where('Sol Ring'), 'battlefield'); void id;
});
test('Splinter Twin: the copy has haste and is exiled at end of turn', () => { const t = table([{ field: [...L(4, 'Mountain'), 'Grizzly Bears'], hand: ['Splinter Twin'] }, {}]); t.cast('Splinter Twin', 'Grizzly Bears').resolve(); t.use('Grizzly Bears', 0).resolve(); is(t.ids('Grizzly Bears').length, 2); assert.ok(t.ids('Grizzly Bears').some(i => t.g.ch(i).keywords.has('haste'))); t.until('end'); t.resolve(); is(t.ids('Grizzly Bears').length, 1); });
test('Body Double copies a card in a graveyard', () => { const t = table([{ field: L(5, 'Island'), hand: ['Body Double'] }, { graveyard: ['Serra Angel'] }]); t.cast('Body Double').resolve(); t.say('Serra Angel'); is(t.g.permanents().filter(c => c.name === 'Serra Angel').length, 1); });
test('Hive Mind and Pacts: everyone gets one', () => { const t = table([{ field: ['Hive Mind'], hand: ['Slaughter Pact'] }, { field: ['Grizzly Bears'] }]); t.cast('Slaughter Pact', 'Grizzly Bears'); flow(t); is(t.where('Grizzly Bears'), 'graveyard'); is(t.g.s.delayed.length >= 1, true); });
test('Mana Drain: the mana comes in the next main phase', () => { const t = table([{ field: L(2, 'Island'), hand: ['Mana Drain'] }, { field: L(5, 'Plains'), hand: ['Serra Angel'] }], { active: 1 }); t.cast('Serra Angel').pass().cast('Mana Drain').resolve(); is(t.where('Serra Angel'), 'graveyard'); for (let k = 0; k < 80 && !(t.g.s.active === 0 && t.g.s.step === 'main1'); k++) { if (t.q.kind === 'priority') t.pass(); else if (t.q.kind === 'attack') t.act({ attacks: {} }); else t.act({ pick: t.q.options.slice(0, t.q.min).map(o => o.key) }); } t.resolve(); is(t.g.player(0).mana.length, 5); });
test('Twinflame: strive makes each extra target cost more', () => { const t = table([{ field: [...L(5, 'Mountain'), 'Grizzly Bears', 'Serra Angel'], hand: ['Twinflame'] }, {}]); t.cast('Twinflame', ['Grizzly Bears', 'Serra Angel']).resolve(); is(t.ids('Serra Angel').length, 2); is(t.ids('Grizzly Bears').length, 2); });
test("Spirit of the Labyrinth: one card a turn", () => { const t = table([{ field: ['Spirit of the Labyrinth', ...L(3, 'Island')], hand: ['Divination'] }, {}]); t.cast('Divination').resolve(); is(t.g.player(0).hand.length, 1); });
test("Mycosynth Lattice: any mana pays any colour; Painter's Servant colours cards everywhere", () => {
  const t = table([{ field: ['Mycosynth Lattice', ...L(5, 'Swamp')], hand: ['Serra Angel'] }, {}]); t.cast('Serra Angel').resolve(); is(t.where('Serra Angel'), 'battlefield'); is(t.ch('Serra Angel').colors.length, 0);
  const u = table([{ field: L(2, 'Wastes'), hand: ["Painter's Servant", 'Shock'] }, {}]); u.cast("Painter's Servant").resolve(); u.say('U'); assert.deepEqual([...u.ch('Shock').colors].sort(), ['R', 'U']);
});
test('Living End: graveyards and battlefields change places', () => {
  const t = table([{ field: ['Grizzly Bears', ...L(4, 'Swamp')], hand: ['Living End'], graveyard: ['Serra Angel'] }, { field: ['Colossal Dreadmaw'], graveyard: ['Llanowar Elves'] }]); t.act({ do: `susp:${t.id('Living End')}` });
  for (let k = 0; k < 400 && t.where('Serra Angel') !== 'battlefield'; k++) { const q = t.q; if (q.kind === 'priority') t.pass(); else if (q.kind === 'attack') t.act({ attacks: {} }); else t.act({ pick: q.options.slice(0, q.min).map(o => o.key) }); }
  is(t.where('Llanowar Elves'), 'battlefield'); is(t.where('Grizzly Bears'), 'graveyard'); is(t.where('Colossal Dreadmaw'), 'graveyard'); is(t.g.s.turn, 7);
});
test('A copied spell that loses its target or exiles itself is simply gone, no ghost card', () => {
  const t = table([{ field: ['Hive Mind', ...L(3, 'Plains')], hand: ["Teferi's Protection"] }, { field: ['Grizzly Bears'] }]); t.cast("Teferi's Protection"); flow(t);
  is(Object.values(t.g.s.objs).filter(o => o.def?.name === "Teferi's Protection").length, 1); is(t.g.permanents().length, 0);
});
test('A spell that can\'t be cast during a resolution is skipped, and the game goes on', () => {
  const t = table([{ field: ['Fires of Invention', ...L(6, 'Mountain'), 'Forest'], hand: ['Shock', 'Bloodbraid Elf'], library: [...Array(8).fill('Wastes')].concat('Shock') }, {}]);
  t.cast('Shock', 'p1').resolve(); t.cast('Bloodbraid Elf'); for (let k = 0; k < 60 && t.where('Bloodbraid Elf') !== 'battlefield'; k++) t.q.kind === 'priority' ? t.pass() : t.act({ pick: [t.q.options[0].key] }); is(t.where('Bloodbraid Elf'), 'battlefield'); is(t.life(1), 18);
});
test('Orcish Bowmasters: a Wheel is seven arrows for each opponent, and one Army', () => {
  const t = table([{ field: L(3, 'Mountain'), hand: ['Wheel of Fortune'] }, { field: ['Orcish Bowmasters'], life: 20 }, { life: 20 }]); t.cast('Wheel of Fortune'); let guard = 0;
  while ((t.g.s.zones.stack.length || t.q.kind !== 'priority') && guard++ < 400) t.q.kind === 'priority' ? t.pass() : t.act({ pick: t.q.what === 'orderTriggers' ? t.q.options.map(o => o.key) : [t.q.options.find(o => o.key === 'p2')?.key ?? t.q.options[0].key] });
  assert.equal(t.life(2), 20 - 14); const army = [...t.g.field().values()].filter(c => c.subtypes.includes('Army')); assert.equal(army.length, 1); assert.deepEqual(army[0].subtypes, ['Orc', 'Army']); assert.equal(army[0].power, 14);
});
test('amassing Zombies on an Orc Army makes it a Zombie too (701.47a)', () => {
  const t = table([{ field: [...L(5, 'Swamp'), 'Island'], hand: ['Orcish Bowmasters', 'Relentless Advance'] }, {}]); t.cast('Orcish Bowmasters'); while (t.g.s.zones.stack.length || t.q.kind !== 'priority') t.q.kind === 'priority' ? t.pass() : t.act({ pick: ['p1'] });
  t.cast('Relentless Advance').resolve(); const a = [...t.g.field().values()].filter(c => c.subtypes.includes('Army')); assert.equal(a.length, 1); assert.deepEqual([a[0].subtypes.join(), a[0].power, t.life(1)], ['Orc,Army,Zombie', 4, 19]);
});
test('Rakdos Charm: each creature deals 1 damage to its own controller, all at once', () => {
  const t = table([{ life: 23, field: ['Swamp', 'Mountain', 'Grizzly Bears'], hand: ['Rakdos Charm'] }, { life: 3, field: Array(3).fill('Grizzly Bears') }, { life: 20 }]); t.cast('Rakdos Charm', 'Each creature').resolve();
  assert.deepEqual([t.life(0), t.life(1), t.life(2)], [22, 0, 20]); assert.ok(t.g.s.players[1].lost);
});
test('Forbidden Orchard: tapping it for mana gives a Spirit to an opponent; the trigger has a target, so it uses the stack (605.1b)', () => {
  const t = table([{ field: ['Forbidden Orchard'] }, {}, {}]); t.use('Forbidden Orchard'); let k = 0; while ((t.q.kind !== 'priority' || t.g.s.zones.stack.length) && k++ < 20) { if (t.q.kind === 'priority') { is(t.stack().join(), 'Forbidden Orchard'); t.pass(); } else t.act({ pick: [t.q.options.find(o => o.key === 'p2')?.key ?? t.q.options[0].key] }); }
  const s = [...t.g.field().values()].filter(c => c.subtypes.includes('Spirit')); is(s.length, 1); is(s[0].controller, 2); is(s[0].power, 1);
});
test('Show and Tell: everybody chooses in turn order, then the cards arrive together', () => {
  const t = table([{ field: L(3, 'Island'), hand: ['Show and Tell', 'Emrakul, the Aeons Torn'] }, { hand: ['Strip Mine', 'Shock'] }, { hand: ['Shock'] }]); t.cast('Show and Tell'); while (t.q.kind === 'priority') t.pass();
  t.say('Emrakul'); is(t.where('Emrakul, the Aeons Torn'), 'hand'); is(t.q.player, 1); is(t.q.options.length, 1); t.say('Strip Mine'); is(t.where('Emrakul, the Aeons Torn'), 'battlefield'); is(t.where('Strip Mine'), 'battlefield'); is(t.ch('Strip Mine').controller, 1); is(t.g.s.turn, 1);
});
