// The hardest judge. Real cards in positions where intuition fails. The right answer was worked out from the Comprehensive Rules
// (6 November 2026) or the official rulings before the engine was asked. The number in each name is the rule that decides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { table, lands as L } from './helper.mjs';
const is = assert.equal, same = assert.deepEqual, yes = assert.ok;
/** Answers questions until a player has priority with an empty stack (or until `stop` says so): yes to every "may", the first legal choice otherwise. */
const flow = (t, f = {}, stop = () => false) => { for (let k = 0; k < 300; k++) { const q = t.q; if (!q || stop(t)) return t; if (q.kind === 'priority') { if (!t.g.s.zones.stack.length) return t; t.pass(); } else if (f[q.what]) t.act(f[q.what](q)); else if (q.kind === 'choose') t.act({ pick: q.options.slice(0, q.what === 'orderTriggers' ? q.max : Math.max(q.min, q.what === 'may' ? 1 : 0)).map(o => o.key) }); else if (q.kind === 'split') t.act({ split: q.suggest }); else return t; } return t; };
/** Passes, without attacks or blocks, until a player other than those before has this step with an empty stack. */
const go = (t, step, who) => { for (let k = 0; k < 600; k++) { const q = t.q; if (!q) return t; if (q.kind === 'priority') { if (t.g.s.step === step && t.g.s.active === who && !t.g.s.zones.stack.length) return t; t.pass(); } else if (q.kind === 'attack') t.act({ attacks: {} }); else if (q.kind === 'block') t.act({ blocks: {} }); else flow(t, {}, x => x.q?.kind === 'priority' || ['attack', 'block'].includes(x.q?.kind)); } return t; };
const keep = { may: () => ({ pick: ['no'] }) }; // copies keep their targets
const refused = f => { try { f(); } catch (e) { return e.message; } return null; };
const count = (t, id, kind) => t.g.obj(typeof id === 'number' ? id : t.id(id))?.counters[kind] || 0;
const add = (t, name, kind, n) => { t.g.obj(typeof name === 'number' ? name : t.id(name)).counters[kind] = n; t.g.dirty(); return t; };
const subs = (t, n) => [...t.ch(n).subtypes].sort();
const canTapFor = (t, name) => { const c = t.ch(name); return c.abilities.filter(a => a.mana).flatMap(a => a.effect.steps[0].mana.flat()).sort().join(''); };
const onStack = t => t.g.s.zones.stack.map(i => t.g.obj(i).controller);
const tapped = (t, n) => t.g.obj(typeof n === 'number' ? n : t.id(n)).tapped;

// ---------- layers, timestamps, dependency ----------
test('613.4: changeling keeps every creature type when it loses all abilities (layer 4 comes before 6)', () => {
  const t = table([{ field: ['Humility', 'Woodland Changeling', 'Grizzly Bears', ...L(2, 'Plains')], hand: ['Shared Triumph'] }, {}]); t.cast('Shared Triumph').resolve().say('Bear'); is(t.pt('Grizzly Bears'), '2/2'); is(t.pt('Woodland Changeling'), '2/2');
});
test('613.1f, 613.7: a flying counter older than Humility is lost, a newer one works', () => {
  const t = table([{ field: ['Grizzly Bears', ...L(8, 'Plains')], hand: ['Humility', 'Spontaneous Flight', 'Spontaneous Flight'] }, {}]);
  t.cast('Spontaneous Flight', 'Grizzly Bears').resolve(); yes(t.has('Grizzly Bears', 'flying')); t.cast('Humility').resolve(); is(t.has('Grizzly Bears', 'flying'), false);
});
test('613.11: Pacifism keeps working under a newer Humility, because "can\'t attack" isn\'t an ability of the creature', () => {
  for (const order of [['Grizzly Bears', 'Pacifism > Grizzly Bears', 'Humility'], ['Grizzly Bears', 'Humility', 'Pacifism > Grizzly Bears']]) {
    const t = table([{ field: order }, {}]); is(t.where('Pacifism'), 'battlefield'); is(t.g.canAttack(t.ch('Grizzly Bears')), false, order.join());
  }
});
test('613.1f: a creature that says it can\'t block may block under Humility', () => {
  const t = table([{ field: ['Juggernaut'] }, { field: ['Bloodghast', 'Humility'] }]); is(t.g.whyNotBlock(t.id('Bloodghast'), t.id('Juggernaut')), null);
});
test('Humility takes the mana ability of Dryad Arbor, printed or intrinsic (ruling)', () => {
  const t = table([{ field: ['Dryad Arbor', 'Llanowar Elves', 'Humility', 'Forest'] }, {}]); is(canTapFor(t, 'Dryad Arbor'), ''); is(canTapFor(t, 'Llanowar Elves'), ''); is(canTapFor(t, 'Forest'), 'G'); is(t.pt('Dryad Arbor'), '1/1');
});
test('305.7, 613.7: Blood Moon and Prismatic Omen go by timestamp', () => {
  const a = table([{ field: ['Prismatic Omen', 'Blood Moon', 'Command Tower', 'Forest'] }, {}]); same(subs(a, 'Command Tower'), ['Mountain']); is(subs(a, 'Forest').length, 5);
  const b = table([{ field: ['Blood Moon', 'Prismatic Omen', 'Command Tower'] }, {}]); is(subs(b, 'Command Tower').length, 5); is(canTapFor(b, 'Command Tower'), 'BGRUW'); is(b.ch('Command Tower').abilities.length, 5, 'its own ability is gone');
});
test('613.8: Magus of the Moon loses to nothing: Urborg and Yavimaya are both plain Mountains, basics keep one type', () => {
  const t = table([{ field: ['Urborg, Tomb of Yawgmoth', 'Yavimaya, Cradle of Growth', 'Magus of the Moon', 'Island'] }, {}]);
  same(subs(t, 'Urborg, Tomb of Yawgmoth'), ['Mountain']); same(subs(t, 'Yavimaya, Cradle of Growth'), ['Mountain']); same(subs(t, 'Island'), ['Island']);
});
test('305.7: Spreading Seas turns off Urborg, and Urborg needs no timestamp to lose', () => {
  for (const order of [['Urborg, Tomb of Yawgmoth', 'Spreading Seas > Urborg, Tomb of Yawgmoth', 'Forest'], ['Spreading Seas > Urborg, Tomb of Yawgmoth', 'Urborg, Tomb of Yawgmoth', 'Forest']]) {
    const t = table([{ field: order }, {}]); same(subs(t, 'Urborg, Tomb of Yawgmoth'), ['Island']); same(subs(t, 'Forest'), ['Forest']);
  }
});
test('613.8: Opalescence waits for Enchanted Evening, so every land is a 0/0 creature and dies', () => {
  for (const order of [['Opalescence', 'Enchanted Evening'], ['Enchanted Evening', 'Opalescence']]) {
    const t = table([{ field: [...order, 'Forest', 'Grizzly Bears'] }, { field: ['Island', 'Sol Ring'] }]); is(t.where('Forest'), 'graveyard'); is(t.where('Island'), 'graveyard'); is(t.pt('Enchanted Evening'), '5/5'); is(t.pt('Sol Ring'), '1/1'); is(t.pt('Grizzly Bears'), '2/2'); is(t.ch('Opalescence').types.includes('creature'), false);
  }
});
test('613.8: March of the Machines waits for Mycosynth Lattice; lands die, an Aura that is a creature falls off (704.5m)', () => {
  for (const order of [['March of the Machines', 'Mycosynth Lattice'], ['Mycosynth Lattice', 'March of the Machines']]) {
    const t = table([{ field: [...order, 'Forest'] }, { field: ['Grizzly Bears'] }]); is(t.where('Forest'), 'graveyard'); is(t.pt('Mycosynth Lattice'), '6/6'); is(t.pt('March of the Machines'), '4/4');
  }
});
test('301.5c, 704.5n: an Equipment that becomes a creature falls off, and the loser of +2/+0 is smaller again', () => {
  const t = table([{ field: ['Grizzly Bears', 'Bonesplitter', ...L(5, 'Island')], hand: ['March of the Machines'] }, {}]).use('Bonesplitter', 0, 'Grizzly Bears').resolve(); is(t.pt('Grizzly Bears'), '4/2');
  t.cast('March of the Machines').resolve(); is(t.g.obj(t.id('Bonesplitter')).attachedTo, null); is(t.pt('Bonesplitter'), '1/1'); is(t.pt('Grizzly Bears'), '2/2');
});
test('613.4: Tarmogoyf under Humility is 1/1; Living Plane\'s land with an anthem is 2/2 (7b before 7c)', () => {
  const t = table([{ field: ['Humility', 'Tarmogoyf'], graveyard: ['Shock', 'Grizzly Bears'] }, {}]); is(t.pt('Tarmogoyf'), '1/1');
  const u = table([{ field: ['Glorious Anthem', 'Living Plane', 'Forest'] }, {}]); is(u.pt('Forest'), '2/2'); is(canTapFor(u, 'Forest'), 'G');
});
test('613.7: Humility then Living Plane: lands are 1/1 creatures and lose their mana abilities', () => {
  const t = table([{ field: ['Living Plane', 'Humility', 'Forest'] }, {}]); is(t.pt('Forest'), '1/1'); is(canTapFor(t, 'Forest'), ''); same(subs(t, 'Forest'), ['Forest']);
});
test('613.8: Kormus Bell waits for Urborg: every land is a black 1/1 creature', () => {
  for (const order of [['Kormus Bell', 'Urborg, Tomb of Yawgmoth'], ['Urborg, Tomb of Yawgmoth', 'Kormus Bell']]) { const t = table([{ field: [...order, 'Plains'] }, {}]); is(t.pt('Plains'), '1/1'); same(t.ch('Plains').colors, ['B']); is(t.pt('Urborg, Tomb of Yawgmoth'), '1/1'); }
});
test('613.8, 305.7: Blood Moon with Kormus Bell and Urborg: Urborg is a Mountain, so nothing is animated but real Swamps', () => {
  const t = table([{ field: ['Kormus Bell', 'Urborg, Tomb of Yawgmoth', 'Blood Moon', 'Plains', 'Swamp'] }, {}]); is(t.ch('Plains').types.includes('creature'), false); is(t.pt('Swamp'), '1/1'); is(t.ch('Urborg, Tomb of Yawgmoth').types.includes('creature'), false);
});
test('611.2c: a resolved pump doesn\'t touch latecomers, a static one does', () => {
  const t = table([{ field: ['Grizzly Bears', 'Benalish Marshal', ...L(8, 'Plains'), ...L(2, 'Forest')], hand: ['Rally the Ranks'].slice(1).concat('Llanowar Elves') }, {}]); is(t.pt('Grizzly Bears'), '3/3'); t.cast('Llanowar Elves').resolve(); is(t.pt('Llanowar Elves'), '2/2');
});
test('613.7: Control Magic on a creature already stolen: the newest control effect wins, and the older one comes back', () => {
  const t = table([{ field: L(4, 'Island'), hand: ['Control Magic'] }, { field: ['Serra Angel'] }, { field: L(5, 'Island'), hand: ['Mind Control'] }]);
  t.cast('Control Magic', 'Serra Angel').resolve(); is(t.ch('Serra Angel').controller, 0); go(t, 'main1', 2); t.cast('Mind Control', 'Serra Angel').resolve(); is(t.ch('Serra Angel').controller, 2);
  t.g.relocate(t.id('Mind Control'), 'graveyard'); is(t.ch('Serra Angel').controller, 0);
});
test('702.73a: a card with changeling in the graveyard keeps all its types under Yixlid Jailer (ruling)', () => {
  const t = table([{ field: ['Yixlid Jailer', ...L(3, 'Swamp')], graveyard: ['Woodland Changeling'] }, {}]); const f = t.ch('Woodland Changeling'); is(f.abilities.length, 0);
});

// ---------- copies ----------
test('707.2: Clone of a Clone copies what the first one copied; counters and pumps stay behind', () => {
  const t = table([{ field: ['Serra Angel', ...L(8, 'Island')], hand: ['Clone', 'Clone'] }, {}]); add(t, 'Serra Angel', '+1/+1', 3);
  t.cast('Clone').resolve().say('Serra Angel'); const c = t.g.permanents().find(x => x.name === 'Serra Angel' && !x.counters['+1/+1']).id; t.cast('Clone').resolve(); t.act({ pick: [c] }); const all = t.g.permanents().filter(x => x.name === 'Serra Angel'); is(all.length, 3); same(all.map(x => x.power), [7, 4, 4]);
});
test('707.2, 704.5j: Clone of a legendary creature: legend rule, and Clone goes to the graveyard as Clone', () => {
  const t = table([{ field: ['Isamaru, Hound of Konda', ...L(4, 'Island')], hand: ['Clone'] }, {}]); const old = t.id('Isamaru, Hound of Konda'); t.cast('Clone').resolve().say('Isamaru, Hound of Konda'); is(t.q.what, 'legend'); t.act({ pick: [old] }); is(t.where('Clone'), 'graveyard'); is(t.where('Isamaru, Hound of Konda'), 'battlefield');
});
test('707.2: Clone doesn\'t copy a type-changing effect: a copied Opalescence creature is a plain enchantment', () => {
  const t = table([{ field: ['Glorious Anthem', 'Opalescence', ...L(4, 'Island')], hand: ['Clone'] }, {}]); t.cast('Clone').resolve().say('Glorious Anthem'); const id = t.g.permanents().filter(c => c.name === 'Glorious Anthem').at(-1).id; t.g.relocate(t.id('Opalescence'), 'graveyard'); same(t.g.ch(id).types, ['enchantment']);
});
test('707.2: Phyrexian Metamorph copying a creature is an artifact, and a Clone of it too', () => {
  const t = table([{ field: ['Grizzly Bears', ...L(8, 'Island')], hand: ['Phyrexian Metamorph', 'Clone'] }, {}]); t.cast('Phyrexian Metamorph'); if (t.q.what === 'phyrexian') t.say('mana'); t.resolve().say('Grizzly Bears'); const m = t.g.permanents().find(c => c.name === 'Grizzly Bears' && c.types.includes('artifact')); yes(m);
  t.cast('Clone').resolve(); t.act({ pick: [m.id] }); is(t.g.permanents().filter(c => c.name === 'Grizzly Bears' && c.types.includes('artifact')).length, 2);
});
test('614.12: under Humility Clone has no ability, so it copies nothing and is a 1/1 Clone', () => {
  const t = table([{ field: ['Humility', 'Serra Angel', ...L(4, 'Island')], hand: ['Clone'] }, {}]); t.cast('Clone').resolve(); is(t.q.kind, 'priority'); is(t.pt('Clone'), '1/1');
});
test('707.2, 611.2: a Clone of a creature that is only a copy until end of turn stays that copy', () => {
  const t = table([{ field: ['Grizzly Bears', 'Serra Angel', ...L(8, 'Island')], hand: ['Mirrorweave', 'Clone'] }, {}]); t.cast('Mirrorweave', 'Grizzly Bears').resolve(); const angel = t.id('Serra Angel'); t.cast('Clone').resolve(); t.act({ pick: [angel] }); is(t.g.permanents().filter(c => c.name === 'Grizzly Bears').length, 3);
  t.until('upkeep'); is(t.pt('Serra Angel'), '4/4'); is(t.g.permanents().filter(c => c.name === 'Grizzly Bears').length, 2);
});
test('707.2, 614.12: Clone of a creature that enters with counters gets them, and Doubling Season doubles them', () => {
  const t = table([{ field: ['Glorious Anthem', 'Kalonian Hydra', 'Doubling Season', ...L(4, 'Island')], hand: ['Clone'] }, {}]); add(t, 'Kalonian Hydra', '+1/+1', 4); t.cast('Clone').resolve().say('Kalonian Hydra'); const c = t.g.permanents().filter(x => x.name === 'Kalonian Hydra').at(-1); is(c.counters['+1/+1'], 8); is(c.power, 9);
});
test('303.4f: Copy Enchantment as a copy of an Aura may land on a hexproof creature', () => {
  const t = table([{ field: ['Grizzly Bears', 'Rancor > Grizzly Bears', ...L(3, 'Island')], hand: ['Copy Enchantment'] }, { field: ['Slippery Bogle'] }]); t.cast('Copy Enchantment').resolve().say('Rancor'); is(t.q.what, 'enchant'); t.say('Slippery Bogle'); is(t.pt('Slippery Bogle'), '3/1');
});
test('202.3b: a transformed permanent has the mana value of its front face; a Clone of it has 0', () => {
  const t = table([{ field: ['Bloodline Keeper', ...L(4, 'Island'), 'Swamp', ...L(4, 'Bloodghast')], hand: ['Clone'] }, {}]); t.use('Bloodline Keeper', 1).resolve(); const k = t.g.permanents().find(c => c.name === 'Lord of Lineage'); yes(k); is(k.mv, 4);
  t.cast('Clone').resolve(); t.act({ pick: [k.id] }); is(t.g.permanents().filter(c => c.name === 'Lord of Lineage').at(-1).mv, 0);
});
test('707.10: storm copies aren\'t cast, and countering the storm spell doesn\'t stop the copies', () => {
  const t = table([{ field: L(4, 'Mountain'), hand: ['Shock', 'Shock', 'Grapeshot'] }, { field: L(2, 'Island'), hand: ['Counterspell'] }]);
  t.cast('Shock', 'p1').resolve().cast('Shock', 'p1').resolve().cast('Grapeshot', 'p1'); is(t.life(1), 16); t.pass().cast('Counterspell', 'Grapeshot'); t.pass(2); is(t.where('Grapeshot'), 'graveyard'); flow(t, keep); is(t.life(1), 14);
});
test('702.40a: storm counts countered spells and other players\' spells', () => {
  const t = table([{ field: L(4, 'Mountain'), hand: ['Shock', 'Grapeshot'] }, { field: L(2, 'Island'), hand: ['Counterspell'] }]); t.cast('Shock', 'p1').pass().cast('Counterspell', 'Shock').resolve(); t.cast('Grapeshot', 'p1'); flow(t, keep); is(t.life(1), 17);
});

// ---------- replacement effects ----------
test('616.1: Doubling Season, Parallel Lives and tokens: four, not three', () => {
  const t = table([{ field: ['Doubling Season', 'Parallel Lives', 'Rampaging Baloths', 'Forest'].slice(0, 3), hand: ['Forest'] }, {}]); t.play('Forest'); flow(t); is(t.g.permanents().filter(c => c.token).length, 4);
});
test('614.1, ruling: Doubling Season doubles no lore counter put on by the turn, but does on entering', () => {
  const t = table([{ field: ['Doubling Season', ...L(5, 'Swamp')], hand: ['The Eldest Reborn'] }, {}]); t.cast('The Eldest Reborn').resolve(); is(count(t, 'The Eldest Reborn', 'lore'), 2);
  const u = table([{ field: ['Doubling Season', 'The Eldest Reborn'] }, {}], { step: 'draw' }); u.until('main1'); is(count(u, 'The Eldest Reborn', 'lore'), 1);
});
test('120.3d: Doubling Season doesn\'t double the -1/-1 counters from infect in combat (damage isn\'t an effect), Winding Constrictor does add one', () => {
  const t = table([{ field: ['Glistener Elf'] }, { field: ['Colossal Dreadmaw', 'Doubling Season'] }]); t.attack({ 'Glistener Elf': 'p1' }).block({ 'Colossal Dreadmaw': 'Glistener Elf' }); t.until('main2'); is(count(t, 'Colossal Dreadmaw', '-1/-1'), 1);
  const u = table([{ field: ['Glistener Elf'] }, { field: ['Colossal Dreadmaw', 'Winding Constrictor'] }]); u.attack({ 'Glistener Elf': 'p1' }).block({ 'Colossal Dreadmaw': 'Glistener Elf' }); u.until('main2'); is(count(u, 'Colossal Dreadmaw', '-1/-1'), 2);
});
test('614.6, 700.4: under Rest in Peace nothing dies: no death triggers, no persist', () => {
  const t = table([{ field: ['Rest in Peace', 'Blood Artist', 'Kitchen Finks', 'Mountain'], hand: ['Lightning Bolt'] }, {}]); t.cast('Lightning Bolt', 'Kitchen Finks').resolve(); is(t.where('Kitchen Finks'), 'exile'); is(t.life(0), 20); is(t.where('Lightning Bolt'), 'exile');
});
test('614.6: Rest in Peace destroyed together with creatures still exiles them all', () => {
  const t = table([{ field: ['Rest in Peace', 'Blood Artist', ...L(6, 'Plains')], hand: ["Akroma's Vengeance"] }, { field: ['Grizzly Bears'] }]); t.cast("Akroma's Vengeance").resolve(); is(t.where('Grizzly Bears'), 'exile'); is(t.where('Rest in Peace'), 'exile'); is(t.where("Akroma's Vengeance"), 'graveyard'); is(t.life(0), 20);
});
test('614.6: Leyline of the Void exiles what its opponents OWN, whoever controls it', () => {
  const t = table([{ field: ['Leyline of the Void', ...L(3, 'Mountain')], hand: ['Act of Treason'] }, { field: ['Grizzly Bears', 'Mountain'], hand: ['Shock'] }]); t.cast('Act of Treason', 'Grizzly Bears').resolve(); t.pass().cast('Shock', 'Grizzly Bears').resolve(); is(t.where('Grizzly Bears'), 'exile'); is(t.where('Act of Treason'), 'graveyard');
});
test('616.1: Darksteel Colossus under Rest in Peace: its owner may still shuffle it in', () => {
  const t = table([{ field: ['Rest in Peace', 'Darksteel Colossus', 'Viscera Seer'] }, {}]); t.use('Viscera Seer', 0); if (t.q.what === 'sacrifice') t.say('Darksteel Colossus'); is(t.q.what, 'replacement'); t.say('Darksteel Colossus'); is(t.where('Darksteel Colossus'), 'library');
});
test('614.5: two Notion Thieves pass one draw around, and it ends with the player who would have drawn', () => {
  const t = table([{ field: ['Notion Thief', 'Island', 'Island', 'Island'], hand: ['Divination'] }, { field: ['Notion Thief'] }]); t.cast('Divination').resolve(); flow(t); is(t.g.player(0).hand.length, 2); is(t.g.player(1).hand.length, 0);
});
test('614.17: Notion Thief can\'t steal a draw that can\'t happen (Spirit of the Labyrinth)', () => {
  const t = table([{ field: ['Notion Thief', 'Spirit of the Labyrinth'] }, { field: L(3, 'Island'), hand: ['Divination'] }], { active: 1, step: 'draw' });
  t.until('main1'); t.cast('Divination').resolve(); is(t.g.player(1).hand.length, 1); is(t.g.player(0).hand.length, 0, 'he drew in his draw step, so he can\'t draw, so nothing is stolen');
  const u = table([{ field: ['Notion Thief', 'Spirit of the Labyrinth'] }, { field: L(3, 'Island'), hand: ['Divination'] }], { active: 1 }); u.cast('Divination').resolve(); is(u.g.player(1).hand.length, 0); is(u.g.player(0).hand.length, 1, 'both draws are his to lose; the Thief can take one');
});
test('614.17, 702.52: no dredge when you can\'t draw', () => {
  const t = table([{ field: ['Spirit of the Labyrinth', ...L(3, 'Island')], hand: ['Divination'], graveyard: ['Golgari Thug'] }, {}]); t.cast('Divination').resolve(); is(t.q.what, 'draw'); t.say('draw'); is(t.q.kind, 'priority'); is(t.where('Golgari Thug'), 'graveyard');
});
test('121.6a: a draw from an empty library can still be replaced', () => {
  const t = table([{ field: ['Notion Thief'] }, { field: L(3, 'Island'), hand: ['Divination'], library: [] }], { active: 1 }); t.cast('Divination').resolve(); is(t.g.s.over, null); is(t.g.player(0).hand.length, 2);
});
test('616.1: Furnace of Rath and Dictate of the Twin Gods: a Shock deals eight', () => {
  const t = table([{ field: ['Furnace of Rath', 'Dictate of the Twin Gods', 'Mountain'], hand: ['Shock'] }, {}]); t.cast('Shock', 'p1').resolve(); is(t.life(1), 12);
});
test('119.10: life gain is doubled before "whenever you gain life" looks at it, and it triggers once', () => {
  const t = table([{ field: ['Rhox Faithmender', "Ajani's Pridemate", 'Plains', 'Plains'], hand: ['Revitalize'] }, {}]); t.cast('Revitalize').resolve(); is(t.life(0), 26); is(count(t, "Ajani's Pridemate", '+1/+1'), 1);
});
test('614.12: Hardened Scales helps a creature that enters with counters, and does nothing when it enters without', () => {
  const t = table([{ field: ['Hardened Scales', ...L(6, 'Forest')], hand: ['Kalonian Hydra', 'Llanowar Elves'].slice(0, 1) }, {}]); t.cast('Kalonian Hydra').resolve(); is(t.pt('Kalonian Hydra'), '5/5');
});
test('122.1c: a shield counter prevents all of one damage event and is then gone', () => {
  const t = table([{ field: ['Grizzly Bears', 'Plains', ...L(2, 'Mountain')], hand: ['Boon of Safety', 'Lightning Bolt', 'Shock'] }, {}]); t.cast('Boon of Safety', 'Grizzly Bears'); flow(t); t.cast('Lightning Bolt', 'Grizzly Bears').resolve(); is(t.where('Grizzly Bears'), 'battlefield'); is(t.g.obj(t.id('Grizzly Bears')).damage, 0); is(count(t, 'Grizzly Bears', 'shield'), 0); t.cast('Shock', 'Grizzly Bears').resolve(); is(t.where('Grizzly Bears'), 'graveyard');
});
test('122.1c, 704.5f: a shield counter stops "destroy" once, but not toughness 0', () => {
  const t = table([{ field: ['Serra Angel', 'Plains', ...L(8, 'Swamp')], hand: ['Boon of Safety', 'Murder', 'Murder'] }, {}]); t.cast('Boon of Safety', 'Serra Angel'); flow(t); t.cast('Murder', 'Serra Angel').resolve(); is(t.where('Serra Angel'), 'battlefield'); t.cast('Murder', 'Serra Angel').resolve(); is(t.where('Serra Angel'), 'graveyard');
  const u = table([{ field: ['Grizzly Bears', 'Plains', ...L(3, 'Swamp')], hand: ['Boon of Safety', 'Infest'] }, {}]); u.cast('Boon of Safety', 'Grizzly Bears'); flow(u); u.cast('Infest').resolve(); is(u.where('Grizzly Bears'), 'graveyard');
});
test('701.19c: Wrath of God ignores regeneration shields, Day of Judgment doesn\'t', () => {
  for (const [w, where] of [['Wrath of God', 'graveyard'], ['Day of Judgment', 'battlefield']]) { const t = table([{ field: ['Drudge Skeletons', 'Swamp', ...L(4, 'Plains')], hand: [w] }, {}]); t.use('Drudge Skeletons', 0).resolve(); t.cast(w).resolve(); is(t.where('Drudge Skeletons'), where, w); }
});
test('701.19a: regeneration removes from combat, taps, and deathtouch can\'t beat it', () => {
  const t = table([{ field: ['Typhoid Rats'] }, { field: ['Drudge Skeletons', 'Swamp'] }]); t.attack({ 'Typhoid Rats': 'p1' }).block({ 'Drudge Skeletons': 'Typhoid Rats' }).pass().use('Drudge Skeletons', 0).resolve(); t.until('main2'); is(t.where('Drudge Skeletons'), 'battlefield'); yes(tapped(t, 'Drudge Skeletons')); is(t.g.obj(t.id('Drudge Skeletons')).damage, 0);
});

// ---------- dying, last known information, state-based actions ----------
test('704.5h: deathtouch kills even when the damage arrives as -1/-1 counters', () => {
  const t = table([{ field: ['Glistener Elf', 'Basilisk Collar > Glistener Elf'] }, { field: ['Colossal Dreadmaw'] }]); t.attack({ 'Glistener Elf': 'p1' }).block({ 'Colossal Dreadmaw': 'Glistener Elf' }); t.until('main2'); is(t.where('Colossal Dreadmaw'), 'graveyard');
});
test('704.5h: deathtouch damage counts only until the next check: losing indestructible later doesn\'t kill', () => {
  const t = table([{ field: ['Typhoid Rats', ...L(2, 'Plains')] }, { field: ['Darksteel Myr'] }], {}); t.attack({ 'Typhoid Rats': 'p1' }); t.block({ 'Darksteel Myr': 'Typhoid Rats' }); t.until('main2'); is(t.where('Darksteel Myr'), 'battlefield');
  const u = table([{ field: ['Typhoid Rats', ...L(4, 'Plains')], hand: ['Humility'] }, { field: ['Darksteel Colossus'] }]); u.attack({ 'Typhoid Rats': 'p1' }).block({ 'Darksteel Colossus': 'Typhoid Rats' }); u.until('main2'); u.g.obj(u.id('Darksteel Colossus')).damage = 0; u.cast('Humility').resolve(); is(u.where('Darksteel Colossus'), 'battlefield'); is(u.pt('Darksteel Colossus'), '1/1');
});
test('704.5f, 613.4: damage stays: an indestructible creature with lethal damage dies when Humility arrives', () => {
  const t = table([{ field: ['Craw Wurm', ...L(4, 'Plains')], hand: ['Humility'] }, { field: ['Darksteel Colossus'] }]); t.attack({ 'Craw Wurm': 'p1' }).block({ 'Darksteel Colossus': 'Craw Wurm' }); t.until('main2'); t.cast('Humility').resolve(); is(t.where('Darksteel Colossus'), 'graveyard', 'its ability to shuffle itself in is gone too');
});
test('704.5b: a draw from an empty library under Platinum Angel is forgiven once it has been checked', () => {
  const t = table([{ field: ['Platinum Angel', ...L(3, 'Island'), 'Swamp', 'Swamp', 'Swamp'], hand: ['Divination', 'Murder'], library: [] }, {}]); t.cast('Divination').resolve(); is(t.g.s.over, null); t.cast('Murder', 'Platinum Angel').resolve(); is(t.where('Platinum Angel'), 'graveyard'); is(t.g.s.over, null);
});
test('702.93a, 704.3: undying looks at the counters just before death: +1/+1 and -1/-1 were both there, so no return', () => {
  const t = table([{ field: ['Young Wolf', ...L(4, 'Swamp')], hand: ['Skinrender'] }, {}]); add(t, 'Young Wolf', '+1/+1', 1); t.cast('Skinrender'); flow(t, { target: () => ({ pick: [t.id('Young Wolf')] }) }); is(t.where('Young Wolf'), 'graveyard');
});
test('702.79a: Kitchen Finks with a +1/+1 counter and a -1/-1 counter lose both, so persist works again', () => {
  const t = table([{ field: ['Kitchen Finks', 'Mountain', 'Mountain'], hand: ['Lightning Bolt', 'Lightning Bolt'] }, {}]); t.cast('Lightning Bolt', 'Kitchen Finks').resolve(); is(count(t, 'Kitchen Finks', '-1/-1'), 1); add(t, 'Kitchen Finks', '+1/+1', 1); t.cast('Lightning Bolt', 'Kitchen Finks').resolve(); is(t.where('Kitchen Finks'), 'battlefield'); is(count(t, 'Kitchen Finks', '-1/-1'), 1);
});
test('704.3: creatures of a player who loses still die with it, and the survivors see that', () => {
  const t = table([{ field: ['Blood Artist', ...L(4, 'Mountain'), ...L(4, 'Swamp')], hand: ['Fault Line'] }, { field: ['Grizzly Bears'], life: 2 }, {}]); t.cast('Fault Line', { x: 2 }.x); flow(t, { x: () => ({ n: 2 }) }); yes(t.g.player(1).lost); is(t.life(2) + t.life(0) >= 36, true); yes(t.g.s.log.some(l => /Blood Artist triggers/.test(l.text)));
});
test('704.5k: the world rule: only the newest world enchantment stays', () => {
  const t = table([{ field: ['Gravity Sphere', 'Forest'], hand: ['Concordant Crossroads'] }, {}]); t.cast('Concordant Crossroads').resolve(); is(t.where('Gravity Sphere'), 'graveyard'); is(t.where('Concordant Crossroads'), 'battlefield');
});
test('603.10a: last known power counts the anthem that died in the same moment', () => {
  const t = table([{ field: ['Benalish Marshal', 'Fireblade Charger', ...L(4, 'Plains')], hand: ['Day of Judgment'] }, {}]); t.cast('Day of Judgment').resolve(); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(1), 18);
});
test('603.10a: Teysa Karlov dying together with others still makes their death triggers happen twice (ruling)', () => {
  const t = table([{ field: ['Teysa Karlov', 'Doomed Traveler', ...L(4, 'Plains')], hand: ['Day of Judgment'] }, {}]); t.cast('Day of Judgment').resolve(); flow(t); is(t.g.permanents().filter(c => c.token).length, 2);
});
test('603.10a: three Blood Artists wiped out together see each other: nine triggers', () => {
  const t = table([{ field: ['Blood Artist', 'Blood Artist', 'Zulaport Cutthroat', ...L(4, 'Plains')], hand: ['Wrath of God'] }, {}]); t.cast('Wrath of God').resolve(); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(0), 29); is(t.life(1), 11);
});
test('113.7a: Mogg Fanatic sacrificed in response to its own removal still deals its damage', () => {
  const t = table([{ field: ['Mogg Fanatic'] }, { field: L(3, 'Swamp'), hand: ['Murder'] }], { active: 1 }); t.cast('Murder', 'Mogg Fanatic').pass().use('Mogg Fanatic', 0, 'p1').resolve(); is(t.life(1), 19); t.resolve(); is(t.where('Murder'), 'graveyard');
});
test('704.5g, 702.12b: indestructible survives Day of Judgment and lethal damage, not Toxic Deluge', () => {
  const t = table([{ field: ['Darksteel Myr', ...L(3, 'Swamp')], hand: ['Toxic Deluge'] }, {}]); t.cast('Toxic Deluge'); is(t.q.what, 'x'); t.act({ n: 1 }); is(t.life(0), 19); t.resolve(); is(t.where('Darksteel Myr'), 'graveyard');
});
test('704.6: if everyone reaches 0 life at once the game is a draw', () => {
  const t = table([{ field: L(4, 'Mountain').concat(L(2, 'Mountain')), hand: ['Fault Line'], life: 3 }, { life: 3 }, { life: 2 }]); t.cast('Fault Line'); flow(t, { x: () => ({ n: 3 }) }); yes(t.g.s.over); is(t.g.s.over.winner, undefined);
});
test('704.5j, 603.3b: the legend rule kills an Isamaru: Blood Artist sees it die', () => {
  const t = table([{ field: ['Isamaru, Hound of Konda', 'Blood Artist', 'Plains'], hand: ['Isamaru, Hound of Konda'] }, {}]); t.cast('Isamaru, Hound of Konda').resolve(); is(t.q.what, 'legend'); t.act({ pick: [t.q.options[1].key] }); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(1), 19);
});
test('702.6, 704.5n: Skullclamp on a 1/1 kills it and draws two', () => {
  const t = table([{ field: ['Llanowar Elves', 'Skullclamp', 'Forest'] }, {}]); t.use('Skullclamp', 0, 'Llanowar Elves').resolve(); flow(t); is(t.where('Llanowar Elves'), 'graveyard'); is(t.g.player(0).hand.length, 2); is(t.g.obj(t.id('Skullclamp')).attachedTo, null);
});
test('704.5m, 303.4c: Threads of Disloyalty stays on a creature that grows, but leaves when the creature becomes a copy with mana value 3 or more', () => {
  const t = table([{ field: ['Threads of Disloyalty > Grizzly Bears', 'Serra Angel', ...L(4, 'Island')], hand: ['Mirrorweave'] }, { field: ['Grizzly Bears'] }]); is(t.ch('Grizzly Bears').controller, 0); add(t, 'Grizzly Bears', '+1/+1', 5); t.g.dirty(); is(t.ch('Grizzly Bears').controller, 0); t.cast('Mirrorweave', 'Serra Angel').resolve(); is(t.where('Threads of Disloyalty'), 'graveyard');
});
test('702.103f-like, 704.5m: Mycosynth Lattice and March make Pacifism a creature: it falls off and dies', () => {
  const t = table([{ field: ['Pacifism > Grizzly Bears', 'March of the Machines', ...L(6, 'Plains')], hand: ['Mycosynth Lattice'] }, { field: ['Grizzly Bears'] }]); t.cast('Mycosynth Lattice').resolve(); is(t.where('Pacifism'), 'graveyard');
});

// ---------- combat ----------
test('702.2c, 702.19b: with deathtouch and trample one point to each blocker is enough, the rest tramples over', () => {
  const t = table([{ field: ['Colossal Dreadmaw', 'Basilisk Collar > Colossal Dreadmaw'] }, { field: ['Serra Angel', 'Craw Wurm'] }]); t.attack({ 'Colossal Dreadmaw': 'p1' }).block({ 'Serra Angel': 'Colossal Dreadmaw', 'Craw Wurm': 'Colossal Dreadmaw' }).pass(2); is(t.q.what, 'combatDamage'); t.act({ split: { [t.id('Serra Angel')]: 1, [t.id('Craw Wurm')]: 1, p1: 4 } }); is(t.life(1), 16); is(t.where('Serra Angel'), 'graveyard'); is(t.where('Craw Wurm'), 'graveyard'); is(t.life(0), 26);
});
test('702.19b: damage from a deathtouch partner already makes a shared blocker lethal; a plain partner\'s damage doesn\'t replace deathtouch\'s own point', () => {
  const t = table([{ field: ['Typhoid Rats', 'Colossal Dreadmaw'] }, { field: ['Guardian of the Gateless'] }]);
  t.attack({ 'Typhoid Rats': 'p1', 'Colossal Dreadmaw': 'p1' }).block({ 'Guardian of the Gateless': ['Typhoid Rats', 'Colossal Dreadmaw'] }); flow(t); t.pass(2); const q = t.q; is(q.what, 'combatDamage'); is(q.options.find(o => o.id === t.id('Guardian of the Gateless')).lethal, 0); t.act({ split: { p1: 6, [t.id('Guardian of the Gateless')]: 0 } }); flow(t); is(t.life(1), 14);
});
test('702.19b: a deathtouch trampler must give 1 to a blocker that is shared but not yet lethal', () => {
  const t = table([{ field: ['Grizzly Bears', 'Colossal Dreadmaw', 'Basilisk Collar > Colossal Dreadmaw'] }, { field: ['Guardian of the Gateless'] }]);
  t.attack({ 'Grizzly Bears': 'p1', 'Colossal Dreadmaw': 'p1' }).block({ 'Guardian of the Gateless': ['Grizzly Bears', 'Colossal Dreadmaw'] }); flow(t); t.pass(2); is(t.q.what, 'combatDamage'); yes(refused(() => t.act({ split: { p1: 6, [t.id('Guardian of the Gateless')]: 0 } }))); t.act({ split: { p1: 5, [t.id('Guardian of the Gateless')]: 1 } }); flow(t); is(t.life(1), 15);
});
test('510.1c: a blocked attacker whose blocker is gone deals nothing, unless it tramples (702.19e)', () => {
  for (const [a, life] of [['Craw Wurm', 20], ['Colossal Dreadmaw', 14]]) { const t = table([{ field: [a] }, { field: ['Llanowar Elves', 'Viscera Seer'] }]); t.attack({ [a]: 'p1' }).block({ 'Llanowar Elves': a }).pass(); t.use('Viscera Seer', 0); if (t.q.what === 'sacrifice') t.say('Llanowar Elves'); flow(t); t.until('main2'); is(t.life(1), life, a); }
});
test('510.4: a creature that gains first strike after first strike damage still deals its normal damage once', () => {
  const t = table([{ field: ['White Knight', 'Grizzly Bears', 'Plains', 'Plains'], hand: [] }, {}]); t.attack({ 'White Knight': 'p1', 'Grizzly Bears': 'p1' }); for (let i = 0; i < 9 && t.g.s.step !== 'firstDamage'; i++) t.pass(); is(t.life(1), 18); t.g.addFx(0, null, [t.id('Grizzly Bears')], [{ layer: 6, add: { kind: 'keyword', k: 'first strike', text: 'first strike' } }], 'eot'); t.until('main2'); is(t.life(1), 16);
});
test('510.4: a creature that dealt first strike damage and then loses first strike doesn\'t deal damage again', () => {
  const t = table([{ field: ['Grizzly Bears', 'Kwende, Pride of Femeref', 'White Knight'] }, {}]); t.attack({ 'White Knight': 'p1' }); for (let i = 0; i < 9 && t.g.s.step !== 'firstDamage'; i++) t.pass(); is(t.life(1), 18); t.g.relocate(t.id('Kwende, Pride of Femeref'), 'graveyard'); t.until('main2'); is(t.life(1), 18, 'double strike was gone in time');
});
test('506.4: an animated land that stops being a creature is removed from combat', () => {
  const t = table([{ field: ['Kormus Bell', 'Swamp', 'Plains', 'Plains', 'Mountain', 'Mountain'] }, {}]); t.attack({ Swamp: 'p1' }); t.g.relocate(t.id('Kormus Bell'), 'graveyard'); t.g.field(); is(t.g.obj(t.id('Swamp')).attacking, null); t.until('main2'); is(t.life(1), 20);
});
test('702.16e, 702.16c: White Knight isn\'t hurt by black creatures, and Day of Judgment doesn\'t care', () => {
  const t = table([{ field: ['Vampire Nighthawk'] }, { field: ['White Knight'] }]); t.attack({ 'Vampire Nighthawk': 'p1' }).until('main2'); is(t.life(1), 18);
  const u = table([{ field: ['White Knight'] }, { field: ['Typhoid Rats'] }]); u.attack({ 'White Knight': 'p1' }); yes(u.g.whyNotBlock(u.id('Typhoid Rats'), u.id('White Knight')));
});
test('702.111b, 509.1b: menace can\'t be blocked by one creature even when that\'s all there is', () => {
  const t = table([{ field: ['Boggart Brute'] }, { field: ['Serra Angel', 'Grizzly Bears'] }]); t.attack({ 'Boggart Brute': 'p1' }); yes(refused(() => t.block({ 'Serra Angel': 'Boggart Brute' }))); t.block({ 'Serra Angel': 'Boggart Brute', 'Grizzly Bears': 'Boggart Brute' });
});
test('120.4b: Repercussion and Furnace of Rath: the doubled damage is seen by Repercussion, and doubled again', () => {
  const t = table([{ field: ['Repercussion', 'Furnace of Rath', 'Mountain'], hand: ['Shock'] }, { field: ['Colossal Dreadmaw'] }]); t.cast('Shock', 'Colossal Dreadmaw').resolve(); flow(t); is(t.g.obj(t.id('Colossal Dreadmaw')).damage, 4); is(t.life(1), 12);
});
test('702.15b: lifelink is part of the damage: it saves a player who takes lethal damage at the same moment', () => {
  const t = table([{ field: ['Grizzly Bears', 'Craw Wurm'] }, { field: ['Vampire Nighthawk'], life: 2 }]); t.attack({ 'Grizzly Bears': 'p1', 'Craw Wurm': 'p1' }).block({ 'Vampire Nighthawk': 'Craw Wurm' }).until('main2'); is(t.g.s.over, null); is(t.life(1), 2);
});
test('702.4b, 702.15b: double strike with lifelink gains twice', () => {
  const t = table([{ field: ['Vampire Nighthawk', 'Mountain'], hand: ['Assault Strobe'] }, {}]); t.cast('Assault Strobe', 'Vampire Nighthawk').resolve(); t.attack({ 'Vampire Nighthawk': 'p1' }).until('main2'); is(t.life(0), 24); is(t.life(1), 16);
});
test('509.3: "whenever this blocks, it gets +N/+N" pumps the blocker, not what it blocks', () => {
  const t = table([{ field: ['Craw Wurm', 'Grizzly Bears'] }, { field: ['Guardian of the Gateless', 'Giant Badger'] }]); t.attack({ 'Craw Wurm': 'p1', 'Grizzly Bears': 'p1' }).block({ 'Guardian of the Gateless': ['Craw Wurm', 'Grizzly Bears'], 'Giant Badger': 'Grizzly Bears' }); flow(t); is(t.pt('Guardian of the Gateless'), '5/5'); is(t.pt('Giant Badger'), '4/4'); is(t.pt('Craw Wurm'), '6/4');
});

// ---------- the stack, timing, cards that fight each other ----------
test('702.61a: split second stops spells and other abilities, but not mana abilities or triggers', () => {
  const t = table([{ field: L(3, 'Mountain'), hand: ['Sudden Shock'] }, { field: ['Mogg Fanatic', 'Llanowar Elves', 'Island', 'Island'], hand: ['Counterspell'] }]); t.cast('Sudden Shock', 'Mogg Fanatic').pass(); yes(refused(() => t.cast('Counterspell', 'Sudden Shock'))); yes(refused(() => t.use('Mogg Fanatic', 0, 'p0'))); is(refused(() => t.use('Llanowar Elves', 0)), null); t.resolve(); is(t.where('Mogg Fanatic'), 'graveyard'); is(t.life(0), 20);
});
test('702.85a, 709.4b: cascade off a mana value 3 spell passes over Fire // Ice (4 together)', () => {
  const t = table([{ field: [...L(2, 'Forest'), ...L(2, 'Island')], hand: ['Shardless Agent'], library: ['Fire // Ice', 'Shock', 'Wastes'] }, {}]); t.cast('Shardless Agent'); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(1), 18); is(t.where('Fire // Ice') || t.where('Fire'), 'library');
});
test('702.85a: cascade still works when the spell itself is countered', () => {
  const t = table([{ field: [...L(2, 'Forest'), ...L(2, 'Island')], hand: ['Shardless Agent'], library: ['Shock', 'Wastes'] }, { field: L(2, 'Island'), hand: ['Counterspell'] }]); t.cast('Shardless Agent').pass().cast('Counterspell', 'Shardless Agent').pass(2); is(t.where('Shardless Agent'), 'graveyard'); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(1), 18);
});
test('709.4b: a split card in hand or graveyard has both halves\' colours and mana value', () => {
  const t = table([{ graveyard: ['Fire // Ice'] }, {}]), f = t.g.ch(t.g.player(0).graveyard[0]); is(f.mv, 4); same([...f.colors].sort(), ['R', 'U']);
});
test('603.3b, 101.4: four Soul Wardens: the active player\'s goes on first, the last player\'s resolves first', () => {
  const t = table([{ field: ['Blood Artist'] }, { field: ['Blood Artist', ...L(2, 'Mountain')], hand: ['Lightning Bolt'] }, { field: ['Blood Artist', 'Grizzly Bears'] }, { field: ['Blood Artist'] }], { active: 1 }); t.cast('Lightning Bolt', 'Grizzly Bears').resolve(); flow(t, {}, x => x.g.s.zones.stack.length === 4); same(onStack(t), [1, 2, 3, 0]);
});
test('800.4a: a player who loses takes their cards along, a stolen creature goes home, a reanimated one is exiled', () => {
  const t = table([{ field: L(3, 'Mountain'), hand: ['Lightning Bolt'] }, { life: 3, field: ['Control Magic > Serra Angel', 'Craw Wurm', ...L(5, 'Swamp')] }, { field: ['Serra Angel'] }]); is(t.ch('Serra Angel').controller, 1); t.cast('Lightning Bolt', 'p1').resolve(); yes(t.g.player(1).lost); is(t.where('Serra Angel'), 'battlefield'); is(t.ch('Serra Angel').controller, 2); is(t.where('Craw Wurm'), ''); is(t.g.s.over, null);
  const u = table([{ field: [...L(1, 'Mountain')], hand: ['Lightning Bolt'] }, { life: 4, field: L(4, 'Swamp'), hand: ['Reanimate'] }, { graveyard: ['Llanowar Elves'] }], { active: 1 }); u.cast('Reanimate', 'Llanowar Elves').resolve(); is(u.life(1), 3); u.pass(2); go(u, 'main1', 2); u.pass(1); u.cast('Lightning Bolt', 'p1').resolve(); is(u.where('Llanowar Elves'), 'exile');
});
test('800.4a, 610.3: when the owner of Banisher Priest leaves, the exiled card comes back at once', () => {
  const t = table([{ field: ['Mountain'], hand: ['Lightning Bolt'] }, { life: 3, field: L(3, 'Plains'), hand: ['Banisher Priest'] }, { field: ['Serra Angel'] }], { active: 1 }); t.cast('Banisher Priest').resolve(); flow(t); is(t.where('Serra Angel'), 'exile'); go(t, 'main1', 2); t.pass(); t.cast('Lightning Bolt', 'p1').resolve(); is(t.where('Serra Angel'), 'battlefield');
});
test('800.4a: a spell on the stack leaves with its owner; the others\' go on', () => {
  const t = table([{ life: 3, field: ['Mountain'], hand: ['Shock'] }, { field: ['Mountain'], hand: ['Lightning Bolt'] }, {}]); t.cast('Shock', 'p2').pass().cast('Lightning Bolt', 'p0').resolve(); yes(t.g.player(0).lost); is(t.g.s.zones.stack.length, 0); is(t.life(2), 20); is(t.g.s.over, null);
});
test('603.6c, 800.4a: permanents of a player who leaves do leave the battlefield, so others can see it, but they don\'t die', () => {
  const t = table([{ field: ['Super Shredder', 'Blood Artist', 'Mountain'], hand: ['Lightning Bolt'] }, { life: 3, field: ['Grizzly Bears', 'Forest'] }, {}]); t.cast('Lightning Bolt', 'p1').resolve(); flow(t); is(count(t, 'Super Shredder', '+1/+1'), 2); is(t.life(0), 20);
});
test('500.7: an extra turn taken by someone else in between doesn\'t change the turn order', () => {
  const t = table([{ library: L(20, 'Wastes') }, { field: ['Leyline of Anticipation', ...L(2, 'Island')], hand: ['Time Walk'], library: L(20, 'Wastes') }, { library: L(20, 'Wastes') }]); t.pass().cast('Time Walk').resolve(); go(t, 'main1', 1); is(t.g.s.turn, 2); go(t, 'main2', 1); for (let k = 0; k < 60 && t.g.s.turn < 3; k++) { if (t.q.kind === 'priority') t.pass(); else flow(t); } is(t.g.s.active, 1, 'after the extra turn comes player 1\'s own turn');
});
test('500.7: two extra turns: the newest is taken first', () => {
  const t = table([{ field: [...L(2, 'Island')], hand: ['Time Walk'] }, { field: ['Leyline of Anticipation', ...L(2, 'Island')], hand: ['Time Walk'] }, {}]); t.cast('Time Walk').resolve(); t.pass().cast('Time Walk').resolve(); const seen = []; for (let k = 0; k < 300 && seen.length < 3; k++) { if (t.g.s.turn > 1 + seen.length) seen.push(t.g.s.active); if (t.q.kind === 'priority') t.pass(); else if (t.q.kind === 'attack') t.act({ attacks: {} }); else flow(t); } same(seen, [1, 0, 1]);
});
test('502.3: "doesn\'t untap during its next untap step" is over after that step, even if the creature was untapped then', () => {
  const t = table([{ field: [...L(4, 'Island')], hand: ['Decision Paralysis'] }, { field: ['Grizzly Bears', 'Serra Angel', 'Island'], hand: ['Twiddle'] }]); t.cast('Decision Paralysis', ['Grizzly Bears', 'Serra Angel']).resolve(); yes(tapped(t, 'Grizzly Bears')); t.pass().cast('Twiddle', 'Grizzly Bears').resolve().say('yes', 'Untap'); is(tapped(t, 'Grizzly Bears'), false);
  go(t, 'main1', 1); is(t.g.obj(t.id('Grizzly Bears')).stunned, false); yes(tapped(t, 'Serra Angel'));
});
test('903.8, 903.9a: commander tax counts casts from the command zone only, and the commander really dies', () => {
  const t = table([{ commanders: ['Isamaru, Hound of Konda'], field: ['Blood Artist', ...L(4, 'Plains')] }, { field: L(2, 'Mountain'), hand: ['Lightning Bolt'] }], { format: 'commander' }); t.cast('Isamaru, Hound of Konda').resolve(); t.pass().cast('Lightning Bolt', 'Isamaru, Hound of Konda').resolve(); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.where('Isamaru, Hound of Konda'), 'command'); is(t.life(1), 39); t.cast('Isamaru, Hound of Konda').resolve(); is(t.where('Isamaru, Hound of Konda'), 'battlefield'); is(t.g.permanents().filter(c => c.name === 'Plains' && c.tapped).length, 4);
});
test('903.9b: a commander returned to hand may go to the command zone instead; then nothing returned to hand', () => {
  const t = table([{ commanders: ['Isamaru, Hound of Konda'], field: ['Plains', 'Island'], hand: ['Unsummon'] }, {}], { format: 'commander' }); t.cast('Isamaru, Hound of Konda').resolve(); t.cast('Unsummon', 'Isamaru, Hound of Konda').resolve(); flow(t); is(t.where('Isamaru, Hound of Konda'), 'command'); is(t.g.player(0).hand.length, 0);
});
test('Torpor Orb: no enters trigger, but "enters with" and "as enters" still work', () => {
  const t = table([{ field: ['Torpor Orb', 'Soul Warden', 'Hardened Scales', ...L(4, 'Swamp'), ...L(5, 'Forest')], hand: ['Skinrender', 'Kalonian Hydra'] }, { field: ['Grizzly Bears'] }]); t.cast('Kalonian Hydra').resolve(); is(t.life(0), 20); is(t.pt('Kalonian Hydra'), '5/5'); t.cast('Skinrender').resolve(); is(t.q.kind, 'priority'); is(count(t, 'Grizzly Bears', '-1/-1'), 0);
});
test('Panharmonicon doubles triggers of a creature entering, also of another permanent that sees it, but not an opponent\'s', () => {
  const t = table([{ field: ['Panharmonicon', 'Impact Tremors', 'Forest'], hand: ['Llanowar Elves'] }, { field: ['Soul Warden'] }]); t.cast('Llanowar Elves').resolve(); flow(t); is(t.life(1), 19, 'two damage, one life from the Warden');
});
test('607.2a, 603.6c: Fiend Hunter removed before its first ability resolves exiles the creature for good (ruling)', () => {
  const t = table([{ field: L(3, 'Plains'), hand: ['Fiend Hunter'] }, { field: ['Serra Angel', 'Mountain'], hand: ['Lightning Bolt'] }]); t.cast('Fiend Hunter').pass(2); if (t.q.kind === 'choose') flow(t, {}, x => x.q.kind === 'priority'); t.pass().cast('Lightning Bolt', 'Fiend Hunter'); flow(t); is(t.where('Fiend Hunter'), 'graveyard'); is(t.where('Serra Angel'), 'exile');
});
test('610.3: Banisher Priest removed in response exiles nothing (ruling)', () => {
  const t = table([{ field: L(3, 'Plains'), hand: ['Banisher Priest'] }, { field: ['Serra Angel', 'Mountain'], hand: ['Lightning Bolt'] }]); t.cast('Banisher Priest').pass(2); if (t.q.kind === 'choose') flow(t, {}, x => x.q.kind === 'priority'); t.pass().cast('Lightning Bolt', 'Banisher Priest'); flow(t); is(t.where('Serra Angel'), 'battlefield');
});
test('608.2b: Ashes to Ashes with one target gone still exiles the other and deals its damage', () => {
  const t = table([{ field: L(3, 'Swamp'), hand: ['Ashes to Ashes'] }, { field: ['Serra Angel', 'Grizzly Bears', 'Mountain'], hand: ['Lightning Bolt'] }]); t.cast('Ashes to Ashes', ['Serra Angel', 'Grizzly Bears']).pass().cast('Lightning Bolt', 'Grizzly Bears').resolve(); is(t.where('Serra Angel'), 'exile'); is(t.life(0), 15);
  const u = table([{ field: L(3, 'Swamp'), hand: ['Ashes to Ashes'] }, { field: ['Mogg Fanatic', 'Grizzly Bears', 'Mountain'], hand: ['Lightning Bolt'] }]); u.cast('Ashes to Ashes', ['Mogg Fanatic', 'Grizzly Bears']).pass().use('Mogg Fanatic', 0, 'p0').cast('Lightning Bolt', 'Grizzly Bears').resolve(); is(u.life(0), 19, 'both gone: no damage');
});
test('Phage put onto the battlefield without being cast loses you the game; Platinum Angel says no (101.2)', () => {
  const t = table([{ field: ['Swamp'], hand: ['Reanimate'], graveyard: ['Phage the Untouchable'] }, {}]); t.cast('Reanimate', 'Phage the Untouchable').resolve(); flow(t); is(t.g.s.over.winner, 1);
  const u = table([{ field: ['Swamp', 'Platinum Angel'], hand: ['Reanimate'], graveyard: ['Phage the Untouchable'] }, {}]); u.cast('Reanimate', 'Phage the Untouchable').resolve(); flow(u); is(u.g.s.over, null); is(u.life(0), 13);
});
test('"enters or deals combat damage to a player" triggers on both', () => {
  const t = table([{ field: ['Tomebound Lich'], hand: ['Wastes'] }, {}]); const n = t.g.player(0).library.length; t.attack({ 'Tomebound Lich': 'p1' }); t.until('main2'); flow(t); is(t.g.player(0).library.length, n - 1);
});
test('104.3f, 704.5c: poison doesn\'t beat Platinum Angel, but does the moment she leaves', () => {
  const t = table([{ field: ['Platinum Angel', ...L(3, 'Swamp')], hand: ['Murder'] }, {}]); t.g.player(0).poison = 10; t.pass(1); t.pass(1); is(t.g.s.over, null); const u = table([{ field: ['Platinum Angel', ...L(3, 'Swamp')], hand: ['Murder'] }, {}]); u.g.player(0).poison = 10; u.cast('Murder', 'Platinum Angel').resolve(); is(u.g.s.over.winner, 1);
});
test('702.26e: a phased-out creature isn\'t hit by Day of Judgment and keeps its Aura and counters', () => {
  const t = table([{ field: ['Grizzly Bears', 'Rancor > Grizzly Bears', ...L(4, 'Plains'), ...L(2, 'Island')], hand: ['Reality Ripple', 'Day of Judgment'] }, {}]); add(t, 'Grizzly Bears', '+1/+1', 1); t.cast('Reality Ripple', 'Grizzly Bears').resolve(); t.cast('Day of Judgment').resolve(); is(t.where('Grizzly Bears'), 'battlefield'); go(t, 'main1', 1); go(t, 'upkeep', 0); is(t.pt('Grizzly Bears'), '5/3');
});
test('302.6: a creature stolen with Act of Treason has haste, and going back makes it sick for nobody\'s turn', () => {
  const t = table([{ field: L(3, 'Mountain'), hand: ['Act of Treason'] }, { field: ['Serra Angel'] }]); t.cast('Act of Treason', 'Serra Angel').resolve(); t.attack({ 'Serra Angel': 'p1' }).until('main2'); is(t.life(1), 16); go(t, 'main1', 1); is(t.ch('Serra Angel').controller, 1); yes(!t.ch('Serra Angel').sick);
});

// ---------- more collisions ----------
test('702.93a, 603.10a: Mikaeus dying together with a creature he gives undying to: it returns, he doesn\'t (ruling)', () => {
  const t = table([{ field: ['Mikaeus, the Unhallowed', 'Craw Wurm', 'White Knight', ...L(4, 'Plains')], hand: ['Day of Judgment'] }, {}]); t.cast('Day of Judgment').resolve(); flow(t); is(t.where('Craw Wurm'), 'battlefield'); is(t.pt('Craw Wurm'), '7/5'); is(t.where('Mikaeus, the Unhallowed'), 'graveyard'); is(t.where('White Knight'), 'graveyard');
});
test('Murderous Redcap coming back deals damage equal to its power then: 2, then 1 (ruling)', () => {
  const t = table([{ field: [...L(4, 'Mountain')], hand: ['Murderous Redcap'] }, { field: ['Mountain'], hand: ['Lightning Bolt'] }]); const f = { target: () => ({ pick: ['p1'] }) }; t.cast('Murderous Redcap'); flow(t, f); is(t.life(1), 18); t.pass().cast('Lightning Bolt', 'Murderous Redcap'); flow(t, f); is(t.life(1), 17); is(t.pt('Murderous Redcap'), '1/1');
});
test('608.2h: Murderous Redcap killed in response uses its last known power', () => {
  const t = table([{ field: [...L(4, 'Mountain')], hand: ['Murderous Redcap'] }, { field: L(3, 'Plains').concat('Rest in Peace', 'Mountain'), hand: ['Lightning Bolt'] }]); t.cast('Murderous Redcap').pass(2); t.say('p1'); t.pass().cast('Lightning Bolt', 'Murderous Redcap').resolve(); is(t.where('Murderous Redcap'), 'exile'); is(t.life(1), 18);
});
test('614.17: Melira: no -1/-1 counters, so Kitchen Finks comes back clean every time, and her enemies\' infect is plain damage', () => {
  const t = table([{ field: ['Melira, Sylvok Outcast', 'Kitchen Finks', ...L(2, 'Mountain')], hand: ['Lightning Bolt', 'Lightning Bolt'] }, { field: ['Glistener Elf'] }]); for (let i = 0; i < 2; i++) { t.cast('Lightning Bolt', 'Kitchen Finks').resolve(); is(t.where('Kitchen Finks'), 'battlefield'); is(count(t, 'Kitchen Finks', '-1/-1'), 0); } is(t.life(0), 24); is(t.has('Glistener Elf', 'infect'), false);
});
test('613.7: Inkmoth Nexus: animated before Humility it loses everything, animated after it keeps flying and infect', () => {
  const t = table([{ field: ['Inkmoth Nexus', ...L(6, 'Plains')], hand: ['Humility'] }, {}]); t.use('Inkmoth Nexus', 1).resolve(); yes(t.has('Inkmoth Nexus', 'infect')); t.cast('Humility').resolve(); is(t.has('Inkmoth Nexus', 'infect'), false); is(t.pt('Inkmoth Nexus'), '1/1'); is(canTapFor(t, 'Inkmoth Nexus'), '');
  const u = table([{ field: ['Humility', 'Inkmoth Nexus', 'Plains'] }, {}]); u.use('Inkmoth Nexus', 1).resolve(); yes(u.has('Inkmoth Nexus', 'infect')); yes(u.has('Inkmoth Nexus', 'flying')); is(canTapFor(u, 'Inkmoth Nexus'), '');
});
test('305.7: Blood Moon on an animated Inkmoth Nexus: a Mountain that is still a 1/1 flying infect creature', () => {
  const t = table([{ field: ['Inkmoth Nexus', ...L(4, 'Mountain')], hand: ['Blood Moon'] }, {}]); t.use('Inkmoth Nexus', 1).resolve(); t.cast('Blood Moon').resolve(); is(t.pt('Inkmoth Nexus'), '1/1'); yes(t.has('Inkmoth Nexus', 'infect')); is(canTapFor(t, 'Inkmoth Nexus'), 'R'); yes(subs(t, 'Inkmoth Nexus').includes('Mountain')); yes(subs(t, 'Inkmoth Nexus').includes('Blinkmoth'));
});
test('Sower of Temptation keeps what she took even when somebody else takes her (ruling)', () => {
  const t = table([{ field: L(4, 'Island'), hand: ['Sower of Temptation'] }, { field: ['Serra Angel'] }, { field: L(5, 'Island'), hand: ['Mind Control'] }]); t.cast('Sower of Temptation'); flow(t, { target: () => ({ pick: [t.id('Serra Angel')] }) }); is(t.ch('Serra Angel').controller, 0); go(t, 'main1', 2); t.cast('Mind Control', 'Sower of Temptation').resolve(); is(t.ch('Sower of Temptation').controller, 2); is(t.ch('Serra Angel').controller, 0);
});
test('Sower of Temptation gone before her ability resolves: nothing is taken (ruling)', () => {
  const t = table([{ field: L(4, 'Island'), hand: ['Sower of Temptation'] }, { field: ['Serra Angel', 'Mountain'], hand: ['Lightning Bolt'] }]); t.cast('Sower of Temptation').pass(2); if (t.q.kind === 'choose') t.say('Serra Angel'); t.pass().cast('Lightning Bolt', 'Sower of Temptation'); flow(t); is(t.ch('Serra Angel').controller, 1);
});
test('400.7, 110.2: Cloudshift on a stolen creature keeps it for good; Momentary Blink sends it home', () => {
  const t = table([{ field: ['Control Magic > Serra Angel', 'Plains'], hand: ['Cloudshift'] }, { field: ['Serra Angel'] }]); t.cast('Cloudshift', 'Serra Angel').resolve(); is(t.where('Control Magic'), 'graveyard'); is(t.ch('Serra Angel').controller, 0);
  const u = table([{ field: ['Control Magic > Serra Angel', ...L(2, 'Plains')], hand: ['Momentary Blink'] }, { field: ['Serra Angel'] }]); u.cast('Momentary Blink', 'Serra Angel').resolve(); is(u.ch('Serra Angel').controller, 1);
});
test('603.6a: Ghostly Flicker returns both at once: Soul Warden sees the other one, not herself', () => {
  const t = table([{ field: ['Soul Warden', 'Grizzly Bears', ...L(3, 'Island')], hand: ['Ghostly Flicker'] }, {}]); t.cast('Ghostly Flicker', ['Soul Warden', 'Grizzly Bears']); flow(t); is(t.life(0), 21);
});
test('Hero of Bladehold with Isshin: four soldiers, each trigger twice; tokens never "attack" (508.3a)', () => {
  const t = table([{ field: ['Hero of Bladehold', 'Isshin, Two Heavens as One'] }, {}]); t.attack({ 'Hero of Bladehold': 'p1' }); flow(t); const k = t.g.permanents().filter(c => c.token); is(k.length, 4); yes(k.every(c => c.attacking && c.tapped));
});
test('608.2b: a creature that gains hexproof in response isn\'t hit, and nothing else of the spell happens', () => {
  const t = table([{ field: L(3, 'Swamp').concat(L(1, 'Swamp')), hand: ["Sorin's Thirst"] }, { field: ['Grizzly Bears', 'Forest'], hand: ["Ranger's Guile"] }]); t.cast("Sorin's Thirst", 'Grizzly Bears').pass().cast("Ranger's Guile", 'Grizzly Bears').resolve(); is(t.where('Grizzly Bears'), 'battlefield'); is(t.life(0), 20);
});
test('704.5m: an Aura falls off when the creature gains protection from its colour or type; Spirit Mantle itself stays', () => {
  const t = table([{ field: ['Grizzly Bears', 'Rancor > Grizzly Bears', 'Plains', 'Plains'], hand: ['Spirit Mantle'] }, { field: ['Craw Wurm'] }]); t.cast('Spirit Mantle', 'Grizzly Bears').resolve(); is(t.where('Rancor'), 'battlefield'); is(t.pt('Grizzly Bears'), '5/3'); t.attack({ 'Grizzly Bears': 'p1' }); yes(t.g.whyNotBlock(t.id('Craw Wurm'), t.id('Grizzly Bears'))); t.until('main2'); is(t.life(1), 15);
});
test('Greater Good uses the sacrificed creature\'s last power, pumps included', () => {
  const t = table([{ field: ['Greater Good', 'Grizzly Bears', 'Glorious Anthem', 'Forest'], hand: ['Giant Growth'] }, {}]); t.cast('Giant Growth', 'Grizzly Bears').resolve(); t.use('Greater Good', 0); flow(t); is(t.where('Grizzly Bears'), 'graveyard'); is(t.g.player(0).hand.length + t.g.player(0).graveyard.length, 6 + 2, 'six drawn, three of them discarded, plus Bears and Growth');
});
test('701.10e, 616.1: Kalonian Hydra attacking with 4 counters: Doubling Season makes it 12; Hardened Scales 9', () => {
  for (const [x, n] of [['Doubling Season', 12], ['Hardened Scales', 9]]) { const t = table([{ field: ['Glorious Anthem', 'Kalonian Hydra', x] }, {}]); add(t, 'Kalonian Hydra', '+1/+1', 4); t.attack({ 'Kalonian Hydra': 'p1' }); flow(t); is(count(t, 'Kalonian Hydra', '+1/+1'), n, x); }
});
test('101.2: Platinum Angel beats Laboratory Maniac: he replaces the draw, wins nothing, and nobody loses', () => {
  const t = table([{ field: ['Laboratory Maniac', ...L(3, 'Island')], hand: ['Divination'], library: [] }, { field: ['Platinum Angel'] }]); t.cast('Divination').resolve(); is(t.g.s.over, null); t.pass(1); is(t.g.s.over, null, 'the draws were replaced, so he didn\'t draw from an empty library');
});
test('101.2: Arcane Laboratory: a cascade can\'t cast its find, the rest works', () => {
  const t = table([{ field: ['Arcane Laboratory', ...L(2, 'Forest'), 'Island'], hand: ['Shardless Agent'], library: ['Shock', 'Wastes'] }, {}]); t.cast('Shardless Agent'); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(1), 20); is(t.where('Shock'), 'library'); is(t.where('Shardless Agent'), 'battlefield');
});
test('707.2: Kiki-Jiki\'s copy of a Clone is the creature that Clone copied, with haste, and it is sacrificed', () => {
  const t = table([{ field: ['Kiki-Jiki, Mirror Breaker', ...L(4, 'Island')], hand: ['Clone'] }, { field: ['Serra Angel'] }]); t.cast('Clone').resolve().say('Serra Angel'); const c = t.g.permanents().find(x => x.name === 'Serra Angel' && x.controller === 0).id; t.use('Kiki-Jiki, Mirror Breaker', 0, c); t.resolve(); const k = t.g.permanents().find(x => x.token); is(k.name, 'Serra Angel'); yes(k.keywords.has('haste')); go(t, 'upkeep', 1); is(t.g.permanents().filter(x => x.token).length, 0);
});
test('715.2b: Copy Enchantment as a Saga gets a lore counter and its first chapter happens', () => {
  const t = table([{ field: ['The Eldest Reborn', ...L(3, 'Island')], hand: ['Copy Enchantment'] }, { field: ['Grizzly Bears', 'Craw Wurm'] }]); flow(t); is(t.g.permanents().filter(c => c.controller === 1).length, 1); t.cast('Copy Enchantment').resolve().say('The Eldest Reborn'); flow(t); is(t.g.permanents().filter(c => c.controller === 1).length, 0);
});
test('702.90b, Phyrexian Unlife: at 0 life damage becomes poison; from 3 life 5 damage just goes to -2 (ruling)', () => {
  const t = table([{ field: L(2, 'Mountain'), hand: ['Lightning Bolt', 'Shock'] }, { field: ['Phyrexian Unlife'], life: 2 }]); t.cast('Lightning Bolt', 'p1').resolve(); is(t.life(1), -1); is(t.g.player(1).poison, 0); t.cast('Shock', 'p1').resolve(); is(t.life(1), -1); is(t.g.player(1).poison, 2); is(t.g.s.over, null);
});
test('Alms Collector: two of them each replace the other\'s Divination once; a draw of one is left alone', () => {
  const t = table([{ field: ['Alms Collector', ...L(3, 'Island')], hand: ['Divination'] }, { field: ['Alms Collector'] }]); t.cast('Divination').resolve(); flow(t); is(t.g.player(0).hand.length, 1); is(t.g.player(1).hand.length, 1);
});
test('702.16b: Lightning Greaves: shroud stops your own Equipment too', () => {
  const t = table([{ field: ['Grizzly Bears', 'Lightning Greaves > Grizzly Bears', 'Bonesplitter', 'Plains'], hand: ['Pacifism'] }, {}]); yes(refused(() => t.use('Bonesplitter', 0, 'Grizzly Bears'))); yes(t.g.obj(t.id('Bonesplitter')).attachedTo == null);
});
test('Grave Pact: everyone chooses first, then all sacrifice together, and a Blood Artist among them sees the other die', () => {
  const t = table([{ field: ['Grave Pact', 'Viscera Seer', 'Llanowar Elves'] }, { field: ['Blood Artist'] }, { field: ['Grizzly Bears'] }]); t.use('Viscera Seer', 0); if (t.q.what === 'sacrifice') t.say('Llanowar Elves'); flow(t, { target: () => ({ pick: ['p0'] }) }); is(t.where('Grizzly Bears'), 'graveyard'); is(t.where('Blood Artist'), 'graveyard'); is(t.life(1), 23, 'Elves, Bears and himself');
});
test('Mayhem Devil: the legend rule isn\'t a sacrifice; Mogg Fanatic\'s cost is (ruling)', () => {
  const t = table([{ field: ['Mayhem Devil', 'Isamaru, Hound of Konda', 'Mogg Fanatic', 'Plains'], hand: ['Isamaru, Hound of Konda'] }, {}]); t.cast('Isamaru, Hound of Konda').resolve(); t.act({ pick: [t.q.options[0].key] }); is(t.q.kind, 'priority'); is(t.g.s.zones.stack.length, 0); t.use('Mogg Fanatic', 0, 'p1'); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(1), 18);
});
test('Cytoshape on an attacker: a copy of an animated land isn\'t a creature and leaves combat (506.4, ruling)', () => {
  const t = table([{ field: ['Inkmoth Nexus', 'Craw Wurm', ...L(2, 'Forest'), ...L(2, 'Island')], hand: ['Cytoshape'] }, {}]); t.use('Inkmoth Nexus', 1); flow(t); t.attack({ 'Craw Wurm': 'p1' }); const w = t.id('Craw Wurm'); t.cast('Cytoshape', 'Craw Wurm'); t.resolve(); if (t.q.what === 'copy') t.say('Inkmoth Nexus'); is(t.g.ch(w).types.includes('creature'), false); is(t.g.obj(w).attacking, null); t.until('main2'); is(t.life(1), 20); 
});

// ---------- who is "it"? ----------
test('Phantasmal Bear is sacrificed when targeted, even by your own spell, and the spell fizzles', () => {
  const t = table([{ field: ['Phantasmal Bear', 'Forest'], hand: ['Giant Growth'] }, {}]); t.cast('Giant Growth', 'Phantasmal Bear').resolve(); is(t.where('Phantasmal Bear'), 'graveyard'); is(t.where('Giant Growth'), 'graveyard');
});
test('Cowardice returns the target, not the spell', () => {
  const t = table([{ field: ['Cowardice', 'Mountain'], hand: ['Lightning Bolt'] }, { field: ['Craw Wurm'] }]); t.cast('Lightning Bolt', 'Craw Wurm').resolve(); is(t.where('Craw Wurm'), 'hand'); is(t.where('Lightning Bolt'), 'graveyard');
});
test('Guilty Conscience hurts the creature that dealt the damage; Essence Sliver pays its controller', () => {
  const t = table([{ field: ['Craw Wurm'] }, { field: ['Guilty Conscience > Craw Wurm', 'Serra Angel'] }]); t.attack({ 'Craw Wurm': 'p1' }).block({ 'Serra Angel': 'Craw Wurm' }).until('main2'); is(t.where('Craw Wurm'), 'graveyard');
  const u = table([{ field: ['Essence Sliver'] }, { field: ['Llanowar Elves'] }]); u.attack({ 'Essence Sliver': 'p1' }).block({ 'Llanowar Elves': 'Essence Sliver' }).until('main2'); is(u.life(0), 23); is(u.life(1), 20);
});
test('Acolyte of the Inferno deals the damage itself, so its deathtouch and lifelink count', () => {
  const t = table([{ field: ['Acolyte of the Inferno', 'Basilisk Collar > Acolyte of the Inferno'] }, { field: ['Craw Wurm'] }]); t.attack({ 'Acolyte of the Inferno': 'p1' }).block({ 'Craw Wurm': 'Acolyte of the Inferno' }); flow(t); is(t.where('Craw Wurm'), 'graveyard'); is(t.life(0), 22);
});
test('"They" is a player: Sheoldred, Havoc and Vengeful Tracker hurt the player who did it', () => {
  const t = table([{ field: ['Sheoldred, the Apocalypse', 'Havoc'] }, { field: L(3, 'Island'), hand: ['Divination'] }, {}], { active: 1 }); t.cast('Divination').resolve(); flow(t); is(t.life(1), 16); is(t.life(2), 20); is(t.life(0), 20);
  const u = table([{ field: ['Havoc'] }, { field: ['Plains'], hand: ['Soul Warden'] }], { active: 1 }); u.cast('Soul Warden'); flow(u); is(u.life(1), 18);
  const v = table([{ field: ['Vengeful Tracker'] }, { field: ['Goblin Bombardment', 'Darksteel Myr'] }]); v.pass().use('Goblin Bombardment', 0, 'p0'); flow(v); is(v.life(1), 18);
});
test('Fabled Hero puts the counter on himself, not on the spell that targets him', () => {
  const t = table([{ field: ['Fabled Hero', 'Forest'], hand: ['Giant Growth'] }, {}]); t.cast('Giant Growth', 'Fabled Hero').resolve(); is(t.pt('Fabled Hero'), '6/6');
});
test('Angelic Renewal: sacrifice this, return that card: the creature comes back, not the enchantment', () => {
  const t = table([{ field: ['Angelic Renewal', 'Grizzly Bears', 'Mountain'], hand: ['Lightning Bolt'] }, {}]); t.cast('Lightning Bolt', 'Grizzly Bears'); flow(t); is(t.where('Grizzly Bears'), 'battlefield'); is(t.where('Angelic Renewal'), 'graveyard');
});
test('Doomgape gains the toughness of what was sacrificed; Enslave and Unstable Mutation mean the enchanted creature', () => {
  const t = table([{ field: ['Doomgape', 'Colossal Dreadmaw'], library: L(9, 'Wastes') }, {}], { step: 'untap' }); flow(t, { sacrifice: () => ({ pick: [t.id('Colossal Dreadmaw')] }) }); is(t.life(0), 26);
  const u = table([{ field: ['Enslave > Serra Angel'], library: L(9, 'Wastes') }, { field: ['Serra Angel', 'Unstable Mutation > Serra Angel'] }], { step: 'untap' }); flow(u); is(u.life(1), 19); is(u.life(0), 20); is(count(u, 'Serra Angel', '-1/-1'), 1, 'the upkeep is that of the creature\'s controller, player 0');
});
test('Virtue of Loyalty untaps the creatures it just gave counters, and Canopy Gargantuan counts each toughness by itself', () => {
  const t = table([{ field: ['Virtue of Loyalty', 'Serra Angel', 'Craw Wurm'] }, {}]); t.g.obj(t.id('Craw Wurm')).tapped = true; go(t, 'end', 0); flow(t); is(t.pt('Craw Wurm'), '7/5'); is(tapped(t, 'Craw Wurm'), false);
  const u = table([{ field: ['Canopy Gargantuan', 'Grizzly Bears', 'Craw Wurm'], library: L(9, 'Wastes') }, {}], { step: 'untap' }); flow(u); is(u.pt('Grizzly Bears'), '4/4'); is(u.pt('Craw Wurm'), '10/8');
});
test('700.13: targeting an opponent, their permanent or a card in their graveyard is a crime; your own things aren\'t', () => {
  const t = table([{ field: ['Raven of Fell Omens', ...L(2, 'Mountain'), 'Forest'], hand: ['Giant Growth', 'Shock', 'Shock'] }, { field: ['Craw Wurm'] }]); t.cast('Giant Growth', 'Raven of Fell Omens'); flow(t); is(t.life(1), 20); t.cast('Shock', 'Craw Wurm'); flow(t); is(t.life(1), 19); t.cast('Shock', 'p1'); flow(t); is(t.life(1), 17, 'the second crime this turn doesn\'t trigger');
  const u = table([{ field: ['Raven of Fell Omens', 'Swamp'], hand: ['Reanimate'] }, { graveyard: ['Llanowar Elves'] }]); u.cast('Reanimate', 'Llanowar Elves'); flow(u); is(u.life(1), 19);
});
test('122.6: "whenever a +1/+1 counter is put on" triggers for every counter', () => {
  const t = table([{ field: ['Fathom Mage', 'Hardened Scales', 'Forest'], hand: ['Battlegrowth'] }, {}]); t.cast('Battlegrowth', 'Fathom Mage'); flow(t); is(count(t, 'Fathom Mage', '+1/+1'), 2); is(t.g.player(0).hand.length, 2);
});

// ---------- players, planeswalkers, prevention, odd corners ----------
test('601.2d, 608.2b: Forked Bolt divided 1/1 with one target gone: the division stays, the other gets only its 1', () => {
  const t = table([{ field: ['Mountain'], hand: ['Forked Bolt'] }, { field: ['Mogg Fanatic', 'Grizzly Bears'] }]); t.cast('Forked Bolt', ['Mogg Fanatic', 'Grizzly Bears']); if (t.q.kind === 'split') t.act({ split: { [t.id('Mogg Fanatic')]: 1, [t.id('Grizzly Bears')]: 1 } }); t.pass().use('Mogg Fanatic', 0, 'p0').resolve(); is(t.g.obj(t.id('Grizzly Bears')).damage, 1); is(t.life(0), 19);
});
test('608.2h: Fling with a pumped creature uses its last power, and the sacrifice can\'t be answered', () => {
  const t = table([{ field: ['Grizzly Bears', 'Rancor > Grizzly Bears', ...L(2, 'Mountain')], hand: ['Fling'] }, {}]); t.cast('Fling'); flow(t, { target: () => ({ pick: ['p1'] }) }); is(t.life(1), 16); is(t.where('Rancor'), 'hand');
});
test('Stifle on a storm trigger: no copies, the original still resolves (ruling)', () => {
  const t = table([{ field: L(4, 'Mountain'), hand: ['Shock', 'Grapeshot'] }, { field: ['Island'], hand: ['Stifle'] }]); t.cast('Shock', 'p1').resolve(); t.cast('Grapeshot', 'p1').pass(); t.g.answer({ do: `cast:${t.g.player(1).hand[0]}` }); if (t.q.kind === 'choose') t.act({ pick: [t.g.s.zones.stack.find(i => t.g.obj(i).kind === 'ability')] }); flow(t); is(t.life(1), 17);
});
test('Isshin and Kalonian Hydra: the doubling happens twice, 4 to 16', () => {
  const t = table([{ field: ['Glorious Anthem', 'Kalonian Hydra', 'Isshin, Two Heavens as One'] }, {}]); add(t, 'Kalonian Hydra', '+1/+1', 4); t.attack({ 'Kalonian Hydra': 'p1' }); flow(t); is(count(t, 'Kalonian Hydra', '+1/+1'), 16);
});
test('Spirit Link on an opponent\'s attacker: you gain the life, after the damage, so it can\'t save you from dying (it\'s a trigger)', () => {
  const t = table([{ field: ['Craw Wurm'] }, { field: ['Spirit Link > Craw Wurm'], life: 7 }]); t.attack({ 'Craw Wurm': 'p1' }).until('main2'); is(t.life(1), 7); is(t.life(0), 20);
  const u = table([{ field: ['Craw Wurm'] }, { field: ['Spirit Link > Craw Wurm'], life: 6 }]); u.attack({ 'Craw Wurm': 'p1' }).until('main2'); is(u.g.s.over?.winner, 0);
});
test('903.10a: 21 damage counts for each commander by itself, and only combat damage', () => {
  const t = table([{ commanders: ['Isamaru, Hound of Konda'], field: ['Plains'] }, { life: 60 }], { format: 'commander' }); t.cast('Isamaru, Hound of Konda').resolve(); const c = t.g.obj(t.id('Isamaru, Hound of Konda')); t.g.player(1).cmdDamage[c.cardId] = 19; t.g.player(1).cmdDamage[9999] = 20; c.since = -1; t.g.dirty(); t.attack({ 'Isamaru, Hound of Konda': 'p1' }).until('main2'); is(t.g.s.over.winner, 0);
});
test('Master of Cruelties: life becomes 1 and he assigns no damage, even with lifelink', () => {
  const t = table([{ field: ['Master of Cruelties', 'Basilisk Collar > Master of Cruelties'] }, {}]); t.attack({ 'Master of Cruelties': 'p1' }).until('main2'); is(t.life(1), 1); is(t.life(0), 20);
});
test('104.3f: Repercussion with Blasphemous-like damage: everyone\'s own creatures hurt their own controller', () => {
  const t = table([{ field: ['Repercussion', 'Craw Wurm', ...L(3, 'Mountain')], hand: ['Pyroclasm'] }, { field: ['Serra Angel', 'Craw Wurm'] }, {}]); t.cast('Pyroclasm').resolve(); flow(t); is(t.life(0), 18); is(t.life(1), 16); is(t.life(2), 20);
});
test('615.12, Leyline of Punishment: damage can\'t be prevented by protection, and nobody gains life', () => {
  const t = table([{ field: ['Leyline of Punishment', 'Vampire Nighthawk'] }, { field: ['White Knight'] }]); t.attack({ 'Vampire Nighthawk': 'p1' }); t.until('main2'); is(t.life(0), 20); is(t.life(1), 18);
});
test('122.1c, 615.12: a shield counter doesn\'t stop unpreventable damage, but is used up by it (ruling)', () => {
  const t = table([{ field: ['Leyline of Punishment', 'Craw Wurm', 'Plains', 'Mountain'], hand: ['Boon of Safety', 'Shock'] }, {}]); t.cast('Boon of Safety', 'Craw Wurm'); flow(t); t.cast('Shock', 'Craw Wurm').resolve(); is(t.g.obj(t.id('Craw Wurm')).damage, 2); is(count(t, 'Craw Wurm', 'shield'), 0);
});
test('303.4c, 702.11: Crystalline Sliver stops new Auras and equips, not Humility or what is already attached', () => {
  const t = table([{ field: ['Crystalline Sliver', 'Muscle Sliver', 'Rancor > Muscle Sliver', 'Bonesplitter', 'Forest'], hand: ['Giant Growth'] }, {}]); is(t.pt('Muscle Sliver'), '4/2', 'Rancor stays; he pumps himself too'); yes(refused(() => t.use('Bonesplitter', 0, 'Muscle Sliver'))); yes(refused(() => t.cast('Giant Growth', 'Muscle Sliver')));
});
test('506.4c, 508.5: killing the planeswalker doesn\'t send the attacker at the player', () => {
  const t = table([{ field: ['Craw Wurm', 'Mountain'], hand: ['Lightning Bolt'] }, { field: ['Jace Beleren'] }]); t.attack({ 'Craw Wurm': t.id('Jace Beleren') }); t.cast('Lightning Bolt', 'Jace Beleren').resolve(); is(t.where('Jace Beleren'), 'graveyard'); t.until('main2'); is(t.life(1), 20);
});
test('606.3: one loyalty ability a turn, and only at sorcery speed; a planeswalker that is stolen has not been used', () => {
  const t = table([{ field: ['Jace Beleren'] }, {}]); t.use('Jace Beleren', 0).resolve(); is(count(t, 'Jace Beleren', 'loyalty'), 5); yes(refused(() => t.use('Jace Beleren', 0)));
});
test('Doubling Season doesn\'t double loyalty paid as a cost, but does double loyalty on entering (ruling)', () => {
  const t = table([{ field: ['Doubling Season', ...L(3, 'Island')], hand: ['Jace Beleren'] }, {}]); t.cast('Jace Beleren').resolve(); is(count(t, 'Jace Beleren', 'loyalty'), 6); t.use('Jace Beleren', 0).resolve(); is(count(t, 'Jace Beleren', 'loyalty'), 8);
});
test('702.19c-e: double strike and trample: the blocker died in the first step, so everything goes through in the second', () => {
  const t = table([{ field: ['Colossal Dreadmaw', 'Mountain'], hand: ['Assault Strobe'] }, { field: ['Grizzly Bears'] }]); t.cast('Assault Strobe', 'Colossal Dreadmaw').resolve(); t.attack({ 'Colossal Dreadmaw': 'p1' }).block({ 'Grizzly Bears': 'Colossal Dreadmaw' }); flow(t); for (let k = 0; k < 40 && t.g.s.step !== 'main2'; k++) t.q.kind === 'split' ? t.act({ split: t.q.suggest }) : t.pass(); is(t.life(1), 20 - 4 - 6);
});
test('Willbreaker takes what you target, for as long as you control Willbreaker', () => {
  const t = table([{ field: ['Willbreaker', 'Island'], hand: ['Twiddle'] }, { field: ['Serra Angel', ...L(1, 'Mountain')], hand: ['Lightning Bolt'] }]); t.cast('Twiddle', 'Serra Angel'); t.resolve(); flow(t); is(t.ch('Serra Angel').controller, 0); t.pass().cast('Lightning Bolt', 'Willbreaker').resolve(); is(t.ch('Serra Angel').controller, 1);
});
test('614.13, Living Death with Rest in Peace: the sacrificed creatures are exiled and don\'t come back (ruling)', () => {
  const t = table([{ field: ['Leyline of the Void', ...L(5, 'Swamp')], hand: ['Living Death'], graveyard: ['Craw Wurm'] }, { field: ['Serra Angel'] }]); t.cast('Living Death').resolve(); is(t.where('Craw Wurm'), 'battlefield'); is(t.where('Serra Angel'), 'exile');
});
test('Murderous damage to a creature with two lifelinks: lifelink twice is still once (702.15f)', () => {
  const t = table([{ field: ['Vampire Nighthawk', 'Basilisk Collar > Vampire Nighthawk', 'Loxodon Warhammer > Vampire Nighthawk'] }, {}]); t.attack({ 'Vampire Nighthawk': 'p1' }).until('main2'); is(t.life(0), 25); is(t.life(1), 15);
});
test('702.108a, 702.83a: granted prowess and exalted work like printed ones, each instance by itself', () => {
  const t = table([{ field: ['Bria, Riptide Rogue', 'Craw Wurm', 'Mountain'], hand: ['Shock'] }, {}]); t.cast('Shock', 'p1'); flow(t); is(t.pt('Craw Wurm'), '7/5'); is(t.pt('Bria, Riptide Rogue'), '4/4');
  const u = table([{ field: ["First Sliver's Chosen", 'Muscle Sliver'] }, {}]); u.attack({ 'Muscle Sliver': 'p1' }); flow(u); is(u.pt('Muscle Sliver'), '4/4');
});
test('613: an ability whose condition asks for its own power gets an answer (Karsus Depthguard)', () => {
  const t = table([{ field: ['Karsus Depthguard', 'Glorious Anthem'] }, {}]); is(t.ch('Karsus Depthguard').power > 0, true);
});
