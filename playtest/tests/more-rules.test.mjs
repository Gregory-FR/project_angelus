// Banding, split cards and Rooms, casting from other zones, mana with strings attached, another player's turn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table, lands } from './helper.mjs';
import { autoAnswer } from '../engine/auto.js';
const eq = assert.equal, L = lands, no = (t, a, re) => assert.throws(() => t.act(a), re), split = (t, m) => t.act({ split: Object.fromEntries(Object.entries(m).map(([k, v]) => [t.id(k), v])) });

// ---------- banding (702.22) ----------
test('Banding: one creature without it may join, blocking one blocks both, and the attacker divides the blocker\'s damage (702.22c, h, k)', () => {
  const t = table([{ field: ['Benalish Hero', 'Serra Angel', 'Craw Wurm'] }, { field: ['Hill Giant'] }]).attack({ 'Benalish Hero': 'p1', 'Serra Angel': 'p1', 'Craw Wurm': 'p1' });
  eq(t.q.what, 'band'); no(t, { pick: [t.id('Benalish Hero')] }, /two or more/); no(t, { pick: ['Benalish Hero', 'Serra Angel', 'Craw Wurm'].map(n => t.id(n)) }, /at most one without/);
  t.say(['Benalish Hero', 'Serra Angel']).block({ 'Hill Giant': 'Benalish Hero' }); eq(t.g.obj(t.id('Hill Giant')).blocking.length, 2); t.until('damage'); eq(t.q.kind, 'split'); eq(t.q.player, 0); split(t, { 'Benalish Hero': 0, 'Serra Angel': 3 });
  eq(t.where('Benalish Hero'), 'battlefield'); eq(t.where('Hill Giant'), 'graveyard'); eq(t.life(1), 14);
});
test('Banding on the blocking side: the defending player divides, trample or not (702.22j)', () => {
  const t = table([{ field: ['Craw Wurm', 'Colossal Dreadmaw'] }, { field: ['Benalish Hero', 'Wall of Stone', 'Hill Giant', 'Mesa Pegasus'] }]).attack({ 'Craw Wurm': 'p1', 'Colossal Dreadmaw': 'p1' });
  t.block({ 'Benalish Hero': 'Craw Wurm', 'Wall of Stone': 'Craw Wurm', 'Hill Giant': 'Colossal Dreadmaw', 'Mesa Pegasus': 'Colossal Dreadmaw' }).until('damage'); eq(t.q.player, 1); split(t, { 'Benalish Hero': 0, 'Wall of Stone': 6 }); eq(t.q.player, 1); split(t, { 'Hill Giant': 0, 'Mesa Pegasus': 6 });
  eq(t.life(1), 20); eq(t.where('Hill Giant'), 'battlefield'); eq(t.where('Benalish Hero'), 'battlefield'); eq(t.where('Mesa Pegasus'), 'graveyard');
});
test('A member that leaves combat leaves the band: blocking the other one blocks only that one (702.22g)', () => {
  const t = table([{ field: ['Benalish Hero', 'Craw Wurm'] }, { field: ['Hill Giant', 'Mountain'], hand: ['Shock'] }]).attack({ 'Benalish Hero': 'p1', 'Craw Wurm': 'p1' }).say(['Benalish Hero', 'Craw Wurm']);
  t.pass(); t.cast('Shock', [t.id('Benalish Hero')]).resolve(); eq(t.where('Benalish Hero'), 'graveyard'); t.block({ 'Hill Giant': 'Craw Wurm' }); eq(t.g.obj(t.id('Hill Giant')).blocking.length, 1); t.until('end'); eq(t.where('Hill Giant'), 'graveyard'); eq(t.life(1), 20);
});
test('A flyer and a walker in one band: block the walker and the flyer is blocked too', () => {
  const t = table([{ field: ['Benalish Hero', 'Serra Angel'] }, { field: ['Hill Giant'] }]).attack({ 'Benalish Hero': 'p1', 'Serra Angel': 'p1' }).say(['Benalish Hero', 'Serra Angel']); t.block({ 'Hill Giant': 'Benalish Hero' }).until('damage'); split(t, { 'Benalish Hero': 3, 'Serra Angel': 0 }); eq(t.life(1), 20); eq(t.where('Hill Giant'), 'graveyard');
});
test('A whole band attacks the same player (702.22d)', () => {
  const t = table([{ field: ['Benalish Hero', 'Mesa Pegasus', 'Serra Angel'] }, {}, {}]).attack({ 'Benalish Hero': 'p1', 'Mesa Pegasus': 'p2', 'Serra Angel': 'p1' }); assert.ok(!t.q.options.some(o => o.label === 'Mesa Pegasus')); t.say([]); eq(t.q.kind, 'priority');
});
const guardian = () => table([{ field: ['Cathedral of Serra', 'Isamaru, Hound of Konda', 'Kytheon, Hero of Akros', 'Zurgo Bellstriker', 'Serra Angel'] }, { field: ['Guardian of the Gateless'] }]).attack({ 'Isamaru, Hound of Konda': 'p1', 'Kytheon, Hero of Akros': 'p1', 'Zurgo Bellstriker': 'p1', 'Serra Angel': 'p1' });
test('Table argument 1: Guardian of the Gateless blocks a band of legends and one outside it', () => {
  const t = guardian(); eq(t.q.what, 'band'); no(t, { pick: [t.id('Isamaru, Hound of Konda'), t.id('Serra Angel')] }, /isn't one of the choices/); t.say(['Isamaru, Hound of Konda', 'Kytheon, Hero of Akros', 'Zurgo Bellstriker']); // Zurgo is red: he may join, as long as somebody has the ability
  t.block({ 'Guardian of the Gateless': ['Isamaru, Hound of Konda', 'Serra Angel'] }); eq(t.g.obj(t.id('Guardian of the Gateless')).blocking.length, 4); t.resolve(); eq(t.pt('Guardian of the Gateless'), '7/7'); // each member counts
  t.until('damage'); eq(t.q.player, 0); eq(t.q.total, 7); eq(t.q.options.length, 4); split(t, { 'Isamaru, Hound of Konda': 0, 'Kytheon, Hero of Akros': 0, 'Zurgo Bellstriker': 0, 'Serra Angel': 7 }); eq(t.where('Serra Angel'), 'graveyard'); eq(t.where('Isamaru, Hound of Konda'), 'battlefield'); eq(t.where('Guardian of the Gateless'), 'graveyard'); eq(t.life(1), 20);
});
test('Table argument 1: without a legend with the ability in the block, the Guardian\'s own player divides', () => {
  const t = guardian().say([]); t.block({ 'Guardian of the Gateless': ['Zurgo Bellstriker', 'Serra Angel'] }).resolve().until('damage'); eq(t.q.player, 1); eq(t.q.total, 5);
  const u = guardian().say([]); u.block({ 'Guardian of the Gateless': ['Isamaru, Hound of Konda', 'Serra Angel'] }).resolve().until('damage'); eq(u.q.player, 1); // one legend with the ability needs another legend beside it
});

// ---------- split cards (709) ----------
test('Split cards: both halves together everywhere but on the stack (709.4)', () => {
  const t = table([{ field: L(2, 'Mountain'), hand: ['Fire // Ice'], graveyard: ['Fire // Ice'] }, {}]), c = t.ch('Fire'); eq(c.name, 'Fire // Ice'); eq(c.mv, 4); assert.deepEqual(c.colors.sort(), ['R', 'U']); assert.ok(t.g.named(t.id('Fire'), 'Ice'));
  t.act({ do: `cast:${t.id('Fire', 0)}` }).say(['p1']); eq(t.ch(t.g.s.zones.stack[0]).mv, 2); eq(t.ch(t.g.s.zones.stack[0]).name, 'Fire');
});
test('Cabal Therapy naming Ice hits Fire // Ice', () => { const t = table([{ field: ['Swamp'], hand: ['Cabal Therapy'] }, { hand: ['Fire // Ice', 'Island'] }]).cast('Cabal Therapy', ['p1']).resolve(); t.act({ name: 'Ice' }); eq(t.where('Fire'), 'graveyard'); eq(t.where('Island'), 'hand'); });
test('Cascade looks at the whole mana value of a split card (709.4b)', () => { const t = table([{ field: [...L(2, 'Island'), ...L(2, 'Swamp')], hand: ['Kathari Remnant'], library: ['Fire // Ice', 'Shock', 'Island'] }, {}]).cast('Kathari Remnant'); t.pass(2); assert.match(t.q.title, /Shock/); });
test('Fuse: both halves in one spell, left first, for both costs, from the hand only (702.102)', () => {
  const t = table([{ field: [...L(2, 'Mountain'), 'Plains'], hand: ['Wear // Tear'] }, { field: ['Ornithopter', 'Glorious Anthem'] }]).castAs('Wear', 'fuse', 'Ornithopter', 'Glorious Anthem'); const s = t.ch(t.g.s.zones.stack[0]); eq(s.mv, 3); eq(s.name, 'Wear // Tear'); t.resolve(); eq(t.where('Ornithopter'), 'graveyard'); eq(t.where('Glorious Anthem'), 'graveyard');
  const u = table([{ field: [...L(2, 'Mountain'), 'Plains'], graveyard: ['Wear // Tear'] }, { field: ['Ornithopter', 'Glorious Anthem'] }]); no(u, { do: `cast:${u.id('Wear')}:0:fuse` }, /can't be cast/);
});
test('Fuse: when one half\'s target is gone, the other half still happens', () => {
  const t = table([{ field: [...L(2, 'Mountain'), 'Plains'], hand: ['Wear // Tear'] }, { field: ['Arcbound Ravager', 'Glorious Anthem'] }]).castAs('Wear', 'fuse', 'Arcbound Ravager', 'Glorious Anthem').pass(); t.use('Arcbound Ravager', 0); eq(t.where('Arcbound Ravager'), 'graveyard'); while (t.stack().length) t.act(t.q.kind === 'priority' ? { do: 'pass' } : autoAnswer(t.g, () => 0.1)); eq(t.where('Glorious Anthem'), 'graveyard');
});
test('Aftermath: only from the graveyard, then exiled (702.127)', () => {
  const t = table([{ field: [...L(4, 'Mountain'), ...L(4, 'Island')], hand: ['Cut // Ribbons', 'Farm // Market'], graveyard: ['Farm // Market'] }, {}]); assert.match(t.g.whyNotCast(0, t.g.player(0).hand[1], 1), /can't be cast from the hand/); assert.match(t.g.whyNotCast(0, t.g.player(0).graveyard[0], 0), /can't be cast from the graveyard/);
  t.act({ do: `cast:${t.g.player(0).graveyard[0]}:1` }).resolve(); if (t.q.what === 'discard') t.act({ pick: t.q.options.slice(0, 2).map(o => o.key) }); eq(t.g.s.zones.exile.length, 1);
});

// ---------- Rooms (709.5) ----------
test('A Room: enters with the door you cast unlocked, the other one opens as a special action', () => {
  const t = table([{ field: L(8, 'Swamp'), hand: ['Unholy Annex // Ritual Chamber'] }, {}]).castAs('Unholy Annex', null).resolve(); const id = t.id('Unholy Annex'); eq(t.ch(id).name, 'Unholy Annex'); eq(t.ch(id).mv, 3); eq(t.ch(id).abilities.length, 1);
  t.special('door', id, 1); eq(t.ch(id).name, 'Unholy Annex // Ritual Chamber'); eq(t.ch(id).mv, 8); eq(t.stack().length, 1); t.resolve(); eq(t.pt('Demon Token'), '6/6'); no(t, { do: `door:${id}:1` }, /already unlocked/);
});
test('A Room: "when you unlock this door" also happens when that half is cast; put there without casting, both stay locked', () => {
  const t = table([{ field: L(1, 'Island'), hand: ['Bottomless Pool // Locker Room'] }, { field: ['Grizzly Bears'] }]).castAs('Bottomless Pool', null); t.pass(2); if (t.q.what === 'target') t.say(['Grizzly Bears']); t.resolve(); eq(t.where('Grizzly Bears'), 'hand');
  const u = table([{ hand: ['Bottomless Pool // Locker Room'] }, {}]); u.hand({ op: 'move', id: u.id('Bottomless Pool'), to: 'battlefield', controller: 0 }); eq(u.ch('Bottomless Pool').name, ''); eq(u.ch('Bottomless Pool').mv, 0); eq(u.stack().length, 0);
});

// ---------- from the graveyard and from exile ----------
test('Disturb: cast from the graveyard with its back up, exiled in the end (702.146)', () => {
  const t = table([{ field: L(2, 'Island'), graveyard: ['Baithook Angler'] }, { field: ['Mountain'], hand: ['Shock'] }]).castAs('Baithook Angler', 'disturb'); eq(t.ch(t.g.s.zones.stack[0]).name, 'Hook-Haunt Drifter'); eq(t.ch(t.g.s.zones.stack[0]).mv, 2); t.resolve(); eq(t.pt('Hook-Haunt Drifter'), '1/2'); eq(t.ch('Hook-Haunt Drifter').mv, 2);
  t.pass(); t.cast('Shock', [t.id('Hook-Haunt Drifter')]).resolve(); eq(t.g.s.zones.exile.length, 1);
});
test('Disturb into an Aura needs a target', () => { const t = table([{ field: [...L(3, 'Island'), 'Grizzly Bears'], graveyard: ['Lantern Bearer'] }, {}]).castAs('Lantern Bearer', 'disturb').resolve(); eq(t.pt('Grizzly Bears'), '3/3'); assert.ok(t.has('Grizzly Bears', 'flying')); });
test('Embalm and eternalize: a token copy, white or black, a Zombie too, no mana cost (702.128, 702.129)', () => {
  const t = table([{ field: L(1, 'Plains'), graveyard: ['Sacred Cat'] }, {}]).use('Sacred Cat').resolve(); let c = t.g.permanents().find(x => x.name === 'Sacred Cat'); eq(c.mv, 0); assert.deepEqual(c.colors, ['W']); assert.deepEqual(c.subtypes, ['Cat', 'Zombie']); assert.ok(c.token && c.keywords.has('lifelink')); eq(t.g.s.zones.exile.length, 1);
  const u = table([{ field: L(5, 'Plains'), graveyard: ['Adorned Pouncer'] }, {}]).use('Adorned Pouncer').resolve(); c = u.g.permanents().find(x => x.name === 'Adorned Pouncer'); eq(`${c.power}/${c.toughness}`, '4/4'); assert.deepEqual(c.colors, ['B']); assert.ok(c.keywords.has('double strike'));
  no(table([{ field: L(1, 'Plains'), graveyard: ['Sacred Cat'] }, {}], { step: 'upkeep' }), { do: 'act:21:1' }, /./);
});
test('Escape: Uro is sacrificed when cast from hand, stays when he escaped (702.138)', () => {
  const uro = "Uro, Titan of Nature's Wrath", t = table([{ field: ['Forest', 'Forest', 'Island', 'Island'], hand: [uro] }, {}]).cast(uro).resolve(); while (t.q.kind !== 'priority') t.act(autoAnswer(t.g, () => 0.1)); t.resolve(); while (t.q.kind !== 'priority') t.act(autoAnswer(t.g, () => 0.1)); t.resolve(); eq(t.where(uro), 'graveyard'); eq(t.life(0), 23);
  const u = table([{ field: ['Forest', 'Forest', 'Island', 'Island'], graveyard: [uro, ...L(5)] }, {}]).castAs(uro, 'escape'); u.resolve(); for (let i = 0; i < 9 && (u.stack().length || u.q.kind !== 'priority'); i++) { if (u.q.kind === 'priority') u.resolve(); else u.act(autoAnswer(u.g, () => 0.1)); } eq(u.where(uro), 'battlefield'); eq(u.g.s.zones.exile.length, 5);
});
test('Escaping with counters', () => { const t = table([{ field: L(7), graveyard: ['Voracious Typhon', ...L(4, 'Island')] }, {}]).castAs('Voracious Typhon', 'escape').resolve(); eq(t.pt('Voracious Typhon'), '7/7'); });
test('Foretell: {2} on your own turn, face down in exile, cheaper on a later turn, and nobody else knows (702.143)', () => {
  const t = table([{ field: L(6, 'Island'), hand: ['Behold the Multiverse'] }, {}], { step: 'upkeep' }).special('foretell', 'Behold the Multiverse'), id = t.g.s.zones.exile[0]; assert.doesNotMatch(JSON.stringify(t.g.seenBy(1)), /Behold/); assert.match(JSON.stringify(t.g.seenBy(0)), /Behold/); assert.doesNotMatch(t.log(), /Behold/); assert.deepEqual(t.ch(id).types, []);
  no(t, { do: `cast:${id}:0:foretell` }, /can't be cast/); while (t.g.s.turn < 2) t.pass(); while (t.q.player !== 0) t.pass(); t.act({ do: `cast:${id}:0:foretell` }); eq(t.stack()[0], 'Behold the Multiverse'); eq(t.g.permanents().filter(c => c.tapped).length, 4); // two for foretelling, two for casting
  const u = table([{ field: L(2, 'Island'), hand: ['Behold the Multiverse'] }, {}], { active: 1 }); u.pass(); no(u, { do: `foretell:${u.id('Behold the Multiverse')}` }, /your own turn/);
});
test('Plot: exiled for its plot cost, free on a later turn, but only at sorcery speed (702.170)', () => {
  const t = table([{ field: L(2, 'Mountain'), hand: ['Slickshot Show-Off'] }, {}]).special('plot', 'Slickshot Show-Off'), id = t.g.s.zones.exile[0]; assert.match(t.log(), /plots Slickshot/); while (t.g.s.turn < 3) t.pass(); t.until('upkeep'); no(t, { do: `cast:${id}:0:plot` }, /main phase/); t.until('main1'); t.act({ do: `cast:${id}:0:plot` }).resolve(); eq(t.pt('Slickshot Show-Off'), '1/2');
});
test('Unearth: haste, and exiled at the end of the turn or when it would leave (702.84)', () => {
  const t = table([{ field: ['Swamp'], graveyard: ['Dregscape Zombie'] }, {}]).use('Dregscape Zombie').resolve(); assert.ok(t.has('Dregscape Zombie', 'haste')); t.until('end').resolve(); eq(t.where('Dregscape Zombie'), 'exile');
  const u = table([{ field: ['Swamp', 'Island'], hand: ['Unsummon'], graveyard: ['Dregscape Zombie'] }, {}]).use('Dregscape Zombie').resolve().cast('Unsummon').resolve(); eq(u.where('Dregscape Zombie'), 'exile');
});
test('Encore: a copy for each opponent, each attacks its own, all sacrificed at the end (702.141)', () => {
  const t = table([{ field: L(4, 'Swamp'), graveyard: ['Briarblade Adept'] }, {}, {}]).use('Briarblade Adept').resolve(), [a, b] = t.ids('Briarblade Adept'); while (t.q.kind !== 'attack') t.pass(); no(t, { attacks: { [a]: 'p1' } }, /attacks each combat/); no(t, { attacks: { [a]: 'p2', [b]: 'p2' } }, /attacks Ben/); t.act({ attacks: { [a]: 'p1', [b]: 'p2' } }); while (t.g.s.turn === 1 && t.ids('Briarblade Adept').length) t.act(t.q.kind === 'priority' ? { do: 'pass' } : autoAnswer(t.g, () => 0.1)); eq(t.life(1), 17); eq(t.life(2), 17); eq(t.ids('Briarblade Adept').length, 0);
});

// ---------- mana with strings attached (106.6) ----------
test('Ancient Ziggurat pays for creature spells only', () => {
  const t = table([{ field: ['Ancient Ziggurat', 'Ancient Ziggurat'], hand: ['Grizzly Bears', 'Rampant Growth', 'Zoetic Cavern'] }, {}]); assert.ok(!t.can(`cast:${t.id('Rampant Growth')}`)); assert.match(t.g.whyNotCast(0, t.id('Rampant Growth')), /Not enough mana/); t.cast('Grizzly Bears').resolve(); eq(t.pt('Grizzly Bears'), '2/2');
  const u = table([{ field: L(3, 'Ancient Ziggurat'), hand: ['Zoetic Cavern'] }, {}]).castAs('Zoetic Cavern', 'facedown').resolve(); eq(u.pt('Zoetic Cavern'), '2/2'); // a face-down spell is a creature spell
});
test('Tied mana in the pool is used where it fits, before free mana, and stays when it doesn\'t', () => {
  const t = table([{ field: ["Mishra's Workshop", 'Mountain', 'Forest', 'Forest'], hand: ['Ornithopter', 'Sol Ring', 'Shock', 'Grizzly Bears'] }, {}]).use("Mishra's Workshop"); eq(t.g.player(0).tied.length, 3); eq(t.g.player(0).mana.length, 0); t.cast('Shock', ['p1']).resolve(); eq(t.g.player(0).tied.length, 3); t.cast('Sol Ring').resolve(); eq(t.g.player(0).tied.length, 2); t.cast('Grizzly Bears'); eq(t.g.player(0).tied.length, 2); t.resolve(); t.pass(2); eq(t.g.player(0).tied.length, 0);
});
test('Mishra\'s Workshop doesn\'t pay for an ability, Eldrazi Temple does for the right ones', () => {
  const t = table([{ field: ["Mishra's Workshop", 'Icy Manipulator'] }, {}]); assert.ok(t.can(`act:${t.id('Icy Manipulator')}:0`) === false); const u = table([{ field: ['Eldrazi Temple'], hand: ['Endless One'] }, {}]); u.cast('Endless One', 2).resolve(); eq(u.pt('Endless One'), '2/2');
});
test('Cavern of Souls: the chosen type, and it can\'t be countered', () => {
  const t = table([{ field: ['Forest'], hand: ['Cavern of Souls', 'Llanowar Elves', 'Grizzly Bears'] }, { field: L(2, 'Island'), hand: ['Counterspell'] }]).play('Cavern of Souls').say('Elf'); eq(t.g.manaSources(0, null, { spell: t.ch('Llanowar Elves') }).find(s => s.key === t.id('Cavern of Souls')).options.length, 6); eq(t.g.manaSources(0, null, { spell: t.ch('Grizzly Bears') }).find(s => s.key === t.id('Cavern of Souls')).options.length, 1);
  t.act({ do: `act:${t.id('Cavern of Souls')}:2` }); t.act({ pick: [t.q.options.find(o => /G/.test(o.label)).key] }); t.cast('Llanowar Elves').pass(); t.cast('Counterspell').resolve(); assert.match(t.log(), /Llanowar Elves can't be countered/); eq(t.pt('Llanowar Elves'), '1/1');
});
test('Boseiju: any use, and an instant paid with it can\'t be countered', () => {
  const run = by => { const t = table([{ field: ['Boseiju, Who Shelters All', ...L(2, 'Mountain')], hand: ['Lightning Strike'], life: 20 }, { field: L(2, 'Island'), hand: ['Counterspell'] }]); if (by) { t.use('Boseiju, Who Shelters All'); eq(t.life(0), 18); } else t.act({ manual: { op: 'mana', player: 0, mana: 'R' } }); t.cast('Lightning Strike', ['p1']).pass(); t.cast('Counterspell').resolve(); return t.life(1); };
  eq(run(true), 17); eq(run(false), 20);
});

// ---------- another player's turn (722) ----------
test('Mindslaver: its user makes every choice in the next turn, with the other player\'s cards, and it ends with the turn (722)', () => {
  const t = table([{ field: ['Mindslaver', ...L(4, 'Island')] }, { field: ['Mountain', 'Grizzly Bears'], hand: ['Lightning Bolt'] }]).use('Mindslaver', 0, ['p1']).resolve(); eq(t.g.s.turnControl.length, 1); while (t.g.s.turn < 2) t.pass(); while (t.q.player !== 1) t.pass(); eq(t.q.by, 0); assert.ok(t.g.canLook(0, t.id('Lightning Bolt'))); assert.match(JSON.stringify(t.g.seenBy(0)), /Lightning Bolt/); eq(t.g.seenBy(1).question.waiting, true);
  assert.match(t.q.actions.find(a => a.key === 'concede').label, /only Ben/); t.until('main1'); while (t.q.player !== 1) t.pass(); t.cast('Lightning Bolt', ['p1']).resolve(); eq(t.life(1), 17); while (t.g.s.turn < 3) { if (t.q.kind === 'priority') t.pass(); else if (t.q.kind === 'attack') { eq(t.q.by, 0); t.act({ attacks: {} }); } else t.act(autoAnswer(t.g)); } eq(t.g.player(1).controlledBy, undefined); assert.ok(!t.g.canLook(0, t.g.player(1).hand[0]));
});
test('Emrakul, the Promised End: a turn taken over, then an extra turn for that player', () => {
  const t = table([{ field: L(13, 'Island'), hand: ['Emrakul, the Promised End'], graveyard: ['Grizzly Bears', 'Shock'] }, {}, {}]).cast('Emrakul, the Promised End'); if (t.q.what === 'target') t.say('p2'); eq(t.g.permanents().filter(c => c.tapped).length, 11); t.resolve(); const whose = []; let last = 1; while (whose.length < 4) { if (t.q.kind === 'priority') t.pass(); else t.act(autoAnswer(t.g, () => 0.99)); if (t.g.s.turn !== last) { last = t.g.s.turn; whose.push([t.g.s.active, t.g.player(t.g.s.active).controlledBy]); } } assert.deepEqual(whose, [[1, undefined], [2, 0], [2, undefined], [0, undefined]]);
});
test('Control of a turn ends when its user leaves the game', () => { const t = table([{ field: ['Mindslaver', ...L(4, 'Island')] }, {}, {}]).use('Mindslaver', 0, ['p1']).resolve(); while (t.g.s.turn < 2) t.pass(); while (t.q.player !== 0) t.pass(); eq(t.g.player(1).controlledBy, 0); t.act({ do: 'concede' }); eq(t.g.player(1).controlledBy, undefined); eq(t.q.by, undefined); });
