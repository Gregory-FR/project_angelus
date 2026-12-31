// Whole mechanics that many cards share: each one played out with a real card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { table } from './helper.mjs';
const lands = (n, k = 8) => Array(k).fill(n), on = (t, n) => t.ids(n).length, zone = (t, n) => t.g.obj(t.id(n))?.zone, cnt = (t, n, k = '+1/+1') => t.g.obj(t.id(n)).counters[k] || 0;
const libs = { library: Array(12).fill('Wastes') };
/** Ana attacks with these, Ben doesn't block; stops in the declare blockers step. */
const toBlocks = (t, ...who) => { t.attack(Object.fromEntries(who.map(w => [w, 'p1']))); t.until('blockers'); return t; };

test('riot: a counter or haste (702.136)', () => {
  let t = table([{ hand: ['Zhur-Taa Goblin'], field: [...lands('Mountain', 3), ...lands('Forest', 3)] }, {}]); t.cast('Zhur-Taa Goblin').resolve().say('A +1/+1 counter'); assert.equal(t.pt('Zhur-Taa Goblin'), '3/3'); assert.ok(t.ch('Zhur-Taa Goblin').sick);
  t = table([{ hand: ['Zhur-Taa Goblin'], field: [...lands('Mountain', 3), ...lands('Forest', 3)] }, {}]); t.cast('Zhur-Taa Goblin').resolve().say('Haste instead'); assert.equal(t.pt('Zhur-Taa Goblin'), '2/2'); assert.ok(!t.ch('Zhur-Taa Goblin').sick);
});
test('unleash: with the counter it can\'t block (702.98)', () => {
  const t = table([{ hand: ['Rakdos Cackler'], field: lands('Swamp', 3) }, {}]); t.cast('Rakdos Cackler').resolve().say('A +1/+1 counter'); assert.equal(t.pt('Rakdos Cackler'), '2/2'); assert.ok(t.ch('Rakdos Cackler').rules.some(r => r.rule === "can't block"));
});
test('sunburst counts colours, not mana (702.44)', () => {
  const t = table([{ hand: ['Engineered Explosives', 'Etched Oracle'], field: ['Plains', 'Island', 'Swamp', 'Swamp'] }, {}]); t.cast('Etched Oracle').resolve(); assert.equal(cnt(t, 'Etched Oracle'), 3);
});
test('modular: the counters move to an artifact creature (702.43)', () => {
  const t = table([{ hand: ['Shock', 'Arcbound Worker'], field: ['Mountain', 'Mountain', 'Ornithopter'] }, {}]); t.cast('Arcbound Worker').resolve(); assert.equal(t.pt('Arcbound Worker'), '1/1');
  t.cast('Shock', 'Arcbound Worker').resolve(); while (t.q.kind !== 'priority') t.say(t.q.options.find(o => /Orni|Yes/.test(o.label)).key).resolve(); assert.equal(t.pt('Ornithopter'), '1/3');
});
test('graft moves a counter onto the creature that arrives (702.58)', () => {
  const t = table([{ hand: ['Vigean Graftmage', 'Memnite'], field: lands('Island', 3) }, {}]); t.cast('Vigean Graftmage').resolve(); assert.equal(cnt(t, 'Vigean Graftmage'), 2); t.cast('Memnite').resolve().say('yes'); assert.equal(t.pt('Memnite'), '2/2'); assert.equal(cnt(t, 'Vigean Graftmage'), 1);
});
test('bloodthirst looks for damage to an opponent this turn (702.54)', () => {
  let t = table([{ hand: ['Shock', 'Blood Ogre'], field: lands('Mountain', 5) }, {}]); t.cast('Shock', 'p1').resolve(); t.cast('Blood Ogre').resolve(); assert.equal(t.pt('Blood Ogre'), '3/3');
  t = table([{ hand: ['Blood Ogre'], field: lands('Mountain', 5) }, {}]); t.cast('Blood Ogre').resolve(); assert.equal(t.pt('Blood Ogre'), '2/2');
});
test('exploit: sacrificing itself still counts as exploiting (702.110b)', () => {
  const t = table([{ hand: ['Silumgar Sorcerer', 'Sidisi\'s Faithful'], field: [...lands('Island', 4)] }, { field: ['Grizzly Bears'] }]); t.cast("Sidisi's Faithful").resolve().say("Sidisi's Faithful"); if (t.q.what === 'target') t.say('Grizzly Bears'); t.resolve(); assert.equal(zone(t, 'Grizzly Bears'), 'hand');
});
test('ninjutsu: the ninja arrives tapped and attacking what the other one attacked (702.49)', () => {
  const t = table([{ hand: ['Ninja of the Deep Hours'], field: [...lands('Island', 3), 'Ornithopter'] }, {}]); toBlocks(t, 'Ornithopter');
  t.g.answer({ do: t.g.decision.actions.find(a => /Ninjutsu/.test(a.label)).key }); if (t.q.what === 'return') t.say('Ornithopter'); t.resolve(); assert.equal(zone(t, 'Ornithopter'), 'hand'); const n = t.g.obj(t.id('Ninja of the Deep Hours')); assert.equal(n.attacking, 'p1'); assert.ok(n.tapped);
  const life = t.g.s.players[1].life; t.pass(2); assert.equal(t.g.s.players[1].life, life - 2);
});
test('sneak: cast in the declare blockers step, enters attacking (702.190)', () => {
  const t = table([{ hand: ['Donatello, Gadget Master'], field: [...lands('Island', 4), 'Ornithopter'] }, {}]); assert.ok(!t.g.decision.actions.some(a => a.alt === 'sneak')); toBlocks(t, 'Ornithopter'); t.castAs('Donatello, Gadget Master', 'sneak'); if (t.q.what === 'return') t.say('Ornithopter'); t.resolve(); assert.equal(t.g.obj(t.id('Donatello, Gadget Master')).attacking, 'p1');
});
test('warp: exiled at the end step, castable from exile on a later turn (702.185)', () => {
  const t = table([{ hand: ['Bygone Colossus'], field: lands('Wastes', 9), ...libs }, libs]); t.castAs('Bygone Colossus', 'warp').resolve(); while (t.q.kind !== 'priority') { const q = t.q; t.act({ pick: q.min ? [q.options[0].key] : [] }); } assert.equal(on(t, 'Bygone Colossus'), 1);
  t.until('end').resolve(); assert.equal(zone(t, 'Bygone Colossus'), 'exile'); assert.ok(!t.g.decision.actions.some(a => a.key.startsWith('cast:' + t.id('Bygone Colossus')))); t.until('upkeep').until('main1').until('upkeep').until('main1'); assert.equal(t.g.s.active, 0); assert.ok(t.can('cast:' + t.id('Bygone Colossus')));
});
test('blitz: haste, a card when it dies, sacrificed at the end step (702.152)', () => {
  const t = table([{ hand: ['Riveteers Requisitioner'], field: lands('Mountain', 6), ...libs }, libs]); t.castAs('Riveteers Requisitioner', 'blitz').resolve(); assert.ok(!t.ch('Riveteers Requisitioner').sick); const h = t.g.s.players[0].hand.length; t.until('end').resolve(); while (t.q.what === 'orderTriggers') t.act({ pick: t.q.options.map(o => o.key) }).resolve(); assert.equal(zone(t, 'Riveteers Requisitioner'), 'graveyard'); assert.equal(t.g.s.players[0].hand.length, h + 1);
});
test('dash: haste, and back to the hand at the end step (702.109)', () => {
  const t = table([{ hand: ['Mardu Scout'], field: lands('Mountain', 3), ...libs }, libs]); t.castAs('Mardu Scout', 'dash').resolve(); assert.ok(!t.ch('Mardu Scout').sick); t.until('end').resolve(); assert.equal(zone(t, 'Mardu Scout'), 'hand');
});
test('madness: discarded into exile, then cast for less or put into the graveyard (702.35)', () => {
  let t = table([{ hand: ['Basking Rootwalla', 'Fiery Temper', 'Faithless Looting'], field: lands('Mountain', 3), ...libs }, {}]); t.cast('Faithless Looting').resolve(); t.say(['Fiery Temper', 'Basking Rootwalla']);
  if (t.q.what === 'orderTriggers') t.act({ pick: t.q.options.map(o => o.key) }); const said = []; for (let k = 0; k < 40 && !(t.q.kind === 'priority' && !t.g.s.zones.stack.length); k++) { if (t.q.kind === 'priority') { t.pass(); continue; } said.push(t.q.title); t.say(t.q.options.find(o => o.key === 'yes') ? 'yes' : 'p1'); } assert.ok(said.some(x => /madness/.test(x))); assert.equal(on(t, 'Basking Rootwalla'), 1); assert.equal(t.g.s.players[1].life, 17);
  t = table([{ hand: ['Fiery Temper', 'Fiery Temper', 'Faithless Looting'], field: lands('Mountain', 1), ...libs }, {}]); t.cast('Faithless Looting').resolve(); t.act({ pick: t.q.options.filter(o => /Temper/.test(o.label)).map(o => o.key) }); if (t.q.what === 'orderTriggers') t.act({ pick: t.q.options.map(o => o.key) }); t.resolve(); assert.equal(zone(t, 'Fiery Temper'), 'graveyard');
});
test('mayhem: from the graveyard, only when discarded this turn (702.187)', () => {
  const t = table([{ hand: ['Chameleon, Master of Disguise', 'Island', 'Careful Study'], graveyard: ['Chameleon, Master of Disguise'], field: lands('Island', 6), ...libs }, {}]); assert.ok(!t.g.decision.actions.some(a => a.alt === 'mayhem')); t.cast('Careful Study').resolve(); t.say([t.q.options.find(o => /Chameleon/.test(o.label)).key, t.q.options.find(o => o.label === 'Island').key]); assert.equal(t.g.decision.actions.filter(a => a.alt === 'mayhem').length, 1);
});
test('emerge: the sacrificed creature\'s mana value comes off (702.119)', () => {
  const t = table([{ hand: ['Wretched Gryff'], field: [...lands('Island', 4), 'Hill Giant'], ...libs }, {}]); t.castAs('Wretched Gryff', 'emerge'); if (t.q.what === 'sacrifice') t.say('Hill Giant'); t.resolve(); assert.equal(on(t, 'Wretched Gryff'), 1); assert.equal(zone(t, 'Hill Giant'), 'graveyard'); // {5}{U} less 4 is {1}{U}
});
test('prototype: smaller, coloured, and that stays so on the battlefield (719)', () => {
  const t = table([{ hand: ['Blitz Automaton'], field: lands('Mountain', 3) }, {}]); t.castAs('Blitz Automaton', 'prototype').resolve(); assert.equal(t.pt('Blitz Automaton'), '3/2'); assert.deepEqual(t.ch('Blitz Automaton').colors, ['R']); assert.equal(t.ch('Blitz Automaton').mv, 3);
});
test('buyback: the spell comes back to the hand (702.27)', () => {
  const t = table([{ hand: ['Capsize'], field: lands('Island', 6) }, { field: ['Grizzly Bears'] }]); t.cast('Capsize', 'yes', 'Grizzly Bears').resolve(); assert.equal(zone(t, 'Capsize'), 'hand'); assert.equal(zone(t, 'Grizzly Bears'), 'hand');
});
test('replicate: a copy for each time it was paid (702.56)', () => {
  const t = table([{ hand: ['Pyromatics'], field: lands('Mountain', 6) }, {}]); t.cast('Pyromatics', 2, 'p1'); for (let k = 0; k < 20 && t.g.s.zones.stack.length; k++) t.q.kind === 'priority' ? t.pass() : t.say('no'); assert.equal(t.g.s.players[1].life, 17);
});
test('squad: token copies for each time it was paid (702.157)', () => {
  const t = table([{ hand: ['Galadhrim Brigade'], field: lands('Forest', 7) }, {}]); t.cast('Galadhrim Brigade', 2).resolve(); assert.equal([...t.g.field().values()].filter(c => c.name === 'Galadhrim Brigade').length, 3);
});
test('spree: every mode has its own cost (702.172)', () => {
  const t = table([{ hand: ['Explosive Derailment'], field: lands('Mountain', 5) }, { field: ['Hill Giant', 'Ornithopter'] }]); const q = t.cast('Explosive Derailment').q; assert.match(q.options[0].label, /^\{2\}/); t.act({ pick: q.options.map(o => o.key) }); t.say('Hill Giant'); if (t.q.what === 'target') t.say('Ornithopter'); t.resolve(); assert.equal(zone(t, 'Hill Giant'), 'graveyard'); assert.equal(zone(t, 'Ornithopter'), 'graveyard'); assert.equal(t.g.manaSources(0).length, 0); // {R} + {2} + {2}
});
test('escalate: each further mode costs more (702.120)', () => {
  const t = table([{ hand: ['Borrowed Hostility'], field: [...lands('Mountain', 4), 'Grizzly Bears'] }, {}]); const q = t.cast('Borrowed Hostility').q; t.act({ pick: q.options.map(o => o.key) }); while (t.q.what === 'target') t.say('Grizzly Bears'); t.resolve(); assert.equal(t.pt('Grizzly Bears'), '5/2'); assert.ok(t.ch('Grizzly Bears').keywords.has('first strike')); assert.equal(t.g.manaSources(0).length, 0);
});
test('cleave takes the words in brackets away (702.148)', () => {
  const t = table([{ hand: ["Alchemist's Retrieval", "Alchemist's Retrieval"], field: [...lands('Island', 3), 'Grizzly Bears'] }, { field: ['Hill Giant'] }]);
  t.castAs("Alchemist's Retrieval", 'cleave'); assert.ok(t.q.options.some(o => o.label === 'Hill Giant')); t.say('Hill Giant').resolve(); assert.equal(zone(t, 'Hill Giant'), 'hand'); t.cast("Alchemist's Retrieval"); if (t.q.what === 'target') assert.ok(!t.q.options.some(o => o.label === 'Hill Giant'));
});
test('scavenge: counters equal to the exiled card\'s power (702.97)', () => {
  const t = table([{ graveyard: ['Deadbridge Goliath'], field: [...lands('Forest', 6), 'Grizzly Bears'] }, {}]); const a = t.g.decision.actions.find(a => /Scavenge/.test(a.label)); t.act({ do: a.key }); if (t.q.what === 'target') t.say('Grizzly Bears'); t.resolve(); assert.equal(t.pt('Grizzly Bears'), '7/7'); assert.equal(zone(t, 'Deadbridge Goliath'), 'exile');
});
test('mobilize: warriors attack along and are sacrificed at the end step (702.181)', () => {
  const t = table([{ field: ['Dragonback Lancer'], ...libs }, libs]); t.attack({ 'Dragonback Lancer': 'p1' }).resolve(); const w = [...t.g.field().values()].filter(c => c.token); assert.equal(w.length, 1); assert.ok(w[0].attacking && w[0].tapped); t.until('end').resolve(); assert.equal([...t.g.field().values()].filter(c => c.token).length, 0);
});
test('backup: counters, and the abilities below it until end of turn (702.165)', () => {
  const t = table([{ hand: ['Boon-Bringer Valkyrie'], field: [...lands('Plains', 5), 'Grizzly Bears'] }, {}]); t.cast('Boon-Bringer Valkyrie').resolve(); t.say('Grizzly Bears').resolve(); assert.equal(t.pt('Grizzly Bears'), '3/3'); for (const k of ['flying', 'first strike', 'lifelink']) assert.ok(t.ch('Grizzly Bears').keywords.has(k)); t.until('cleanup').until('upkeep'); assert.equal(t.pt('Grizzly Bears'), '3/3'); assert.ok(!t.ch('Grizzly Bears').keywords.has('flying'));
});
test('reconfigure: an Equipment that stops being a creature while attached (702.151)', () => {
  const t = table([{ field: [...lands('Mountain', 5), 'Bronzeplate Boar', 'Grizzly Bears'] }, {}]); t.use('Bronzeplate Boar', 0, 'Grizzly Bears').resolve(); assert.ok(!t.ch('Bronzeplate Boar').types.includes('creature')); assert.equal(t.pt('Grizzly Bears'), '5/4'); assert.equal(t.g.obj(t.id('Bronzeplate Boar')).attachedTo, t.id('Grizzly Bears'));
});
test('station: tap a creature for counters; a creature itself from its last step (702.184, 722)', () => {
  const t = table([{ field: ['The Seriema', 'Colossal Dreadmaw', 'Hill Giant', 'Grizzly Bears'] }, {}]); assert.ok(!t.ch('The Seriema').types.includes('creature')); t.use('The Seriema', 0, 'Colossal Dreadmaw').resolve(); assert.equal(cnt(t, 'The Seriema', 'charge'), 6); assert.ok(!t.ch('The Seriema').keywords.has('flying'));
  t.use('The Seriema', 0, 'Grizzly Bears').resolve(); assert.ok(t.ch('The Seriema').keywords.has('flying')); assert.equal(t.pt('The Seriema'), '5/5'); assert.ok(t.ch('The Seriema').types.includes('creature'));
});
test('hideaway: one card face down, played for free later (702.75)', () => {
  const t = table([{ hand: ["Collector's Cage"], field: [...lands('Plains', 4), 'Grizzly Bears', 'Hill Giant', 'Ornithopter'], library: ['Shivan Dragon', ...lands('Wastes', 8)] }, {}]); t.cast("Collector's Cage").resolve().say('Shivan Dragon'); assert.equal(zone(t, 'Shivan Dragon'), 'exile'); assert.ok(t.g.obj(t.id('Shivan Dragon')).faceDown);
  t.use("Collector's Cage", 0, 'Hill Giant').resolve(); t.say('yes').resolve(); assert.equal(on(t, 'Shivan Dragon'), 1);
});
test('prepared: a copy of its spell can be cast, and that unprepares it (723.3)', () => {
  const t = table([{ field: ['Island', 'Encouraging Aviator', 'Grizzly Bears'], ...libs }, libs]); t.attack({ 'Encouraging Aviator': 'p1' }).resolve(); const a = t.g.decision.actions.find(a => /Cast Jump/.test(a.label)); assert.ok(a, 'Jump can be cast'); t.act({ do: a.key }).say('Grizzly Bears'); assert.ok(!t.g.obj(t.id('Encouraging Aviator')).prepared); t.resolve(); assert.ok(t.ch('Grizzly Bears').keywords.has('flying')); assert.equal(Object.values(t.g.s.objs).filter(o => o.def?.name === 'Jump').length, 0);
});
test('prepared: when the creature goes, its copy goes too (723.3c)', () => {
  const t = table([{ hand: ['Lightning Bolt'], field: ['Island', 'Mountain', 'Encouraging Aviator', 'Codie, Ravenous Codex'], ...libs }, libs]); t.attack({ 'Encouraging Aviator': 'p1' }).resolve(); assert.ok(t.g.decision.actions.some(a => /Cast Jump/.test(a.label))); t.cast('Lightning Bolt', 'Encouraging Aviator'); t.pass(2); assert.ok(!t.g.decision.actions.some(a => /Cast Jump/.test(a.label)));
});
test('Rings of Brighthearth copies an ability, not a mana ability', () => {
  const t = table([{ field: [...lands('Wastes', 5), 'Rings of Brighthearth', 'Basalt Monolith'] }, {}]); t.use('Basalt Monolith', 0); assert.equal(t.g.s.zones.stack.length, 0); t.use('Basalt Monolith', 1); assert.equal(t.g.s.zones.stack.length, 2); t.pass(2); t.say('yes'); assert.equal(t.g.s.zones.stack.length, 2); t.pass(2); assert.ok(!t.g.obj(t.id('Basalt Monolith')).tapped);
});
test('Isochron Scepter: a copy of the exiled card, again and again', () => {
  const t = table([{ hand: ['Isochron Scepter', 'Lightning Bolt'], field: lands('Mountain', 4) }, {}]); t.cast('Isochron Scepter').resolve(); t.say('yes'); if (t.q.what === 'exile') t.say('Lightning Bolt'); assert.equal(zone(t, 'Lightning Bolt'), 'exile'); t.use('Isochron Scepter').resolve(); t.say('yes').say('p1').resolve(); assert.equal(t.g.s.players[1].life, 17); assert.equal(zone(t, 'Lightning Bolt'), 'exile');
});
test('the Ring tempts you: the emblem, the choice, and four steps (701.54)', () => {
  const t = table([{ hand: ['Birthday Escape', 'Birthday Escape', 'Birthday Escape', 'Birthday Escape'], field: [...lands('Island', 4), 'Grizzly Bears', 'Ornithopter'], ...libs }, { field: ['Hill Giant', 'Memnite'], ...libs }]), legend = n => t.ch(n).supertypes.includes('Legendary');
  t.cast('Birthday Escape').resolve().say('Grizzly Bears'); assert.ok(legend('Grizzly Bears')); assert.ok(!legend('Ornithopter')); assert.equal(t.g.s.zones.command.filter(i => t.g.obj(i).def.name === 'The Ring').length, 1);
  const by = t.ch('Grizzly Bears').rules.find(r => r.rule === "can't be blocked by").by; assert.ok(t.g.fits(by, t.ch('Hill Giant'), t.ch('Grizzly Bears'))); assert.ok(!t.g.fits(by, t.ch('Memnite'), t.ch('Grizzly Bears')));
  t.cast('Birthday Escape').resolve().say('Ornithopter'); assert.ok(!legend('Grizzly Bears')); assert.ok(legend('Ornithopter'));
  t.cast('Birthday Escape').resolve().say('Grizzly Bears'); t.cast('Birthday Escape').resolve().say('Grizzly Bears'); assert.equal(t.g.s.zones.command.filter(i => t.g.obj(i).def.name === 'The Ring').length, 1);
  t.attack({ 'Grizzly Bears': 'p1' }).resolve(); if (t.q.what === 'discard') t.say(t.q.options[0].key).resolve(); const life = t.g.s.players[1].life; t.until('main2'); assert.equal(t.g.s.players[1].life, life - 5);
});
test('the Ring tempts you even without a creature (701.54d)', () => {
  const t = table([{ hand: ['Birthday Escape'], field: ['Island'], ...libs }, {}]); t.cast('Birthday Escape').resolve(); assert.equal(t.q.kind, 'priority'); assert.equal(t.g.s.players[0].ring, 1);
});
test('Ratadrabik and Boromir: the token comes first, then the Ring makes it legendary, again and again', () => {
  const t = table([{ field: ['Ratadrabik of Urborg', 'Boromir, Warden of the Tower', 'Zulaport Cutthroat'], ...libs }, {}, {}]);
  for (let k = 1; k <= 3; k++) {
    const b = [...t.g.field().values()].find(c => c.name === 'Boromir, Warden of the Tower'); assert.ok(b.supertypes.includes('Legendary')); assert.equal(!!b.token, k > 1);
    t.act({ do: t.g.decision.actions.find(a => a.id === b.id && /Sacrifice/.test(a.label)).key }); if (t.q.what === 'orderTriggers') t.act({ pick: t.q.options.map(o => o.key) }); while (t.q.kind === 'priority' && t.g.s.zones.stack.length) t.pass(3);
    const n = [...t.g.field().values()].find(c => c.name === 'Boromir, Warden of the Tower'); assert.ok(n && !n.supertypes.includes('Legendary')); assert.equal(`${n.power}/${n.toughness}`, '2/2'); assert.ok(n.subtypes.includes('Zombie') && n.subtypes.includes('Human')); assert.deepEqual([...n.colors].sort(), ['B', 'W']); assert.equal(t.q.what, 'ringBearer'); t.act({ pick: [t.q.options.find(o => o.id === n.id).key] }); t.resolve();
    assert.deepEqual(t.g.s.players.map(p => p.life), [20 + k, 20 - k, 20 - k]);
  }
});
test('Boromir counters a spell that no mana was spent on', () => {
  const t = table([{ hand: ['Ornithopter', 'Memnite', 'Grizzly Bears'], field: lands('Forest', 2) }, { field: ['Boromir, Warden of the Tower'] }]); t.cast('Ornithopter').resolve(); assert.equal(zone(t, 'Ornithopter'), 'graveyard'); t.cast('Grizzly Bears').resolve(); assert.equal(zone(t, 'Grizzly Bears'), 'battlefield');
});

test('"another" card from the graveyard is never the one that just died', () => {
  const t = table([{ field: ["Ashnod's Altar", 'Myr Retriever'], grave: [] }, {}]); t.act({ do: t.g.decision.actions.find(a => /Sacrifice/.test(a.label)).key }); if (t.q.kind === 'choose') t.act({ pick: [t.q.options[0].key] }); assert.equal(t.g.s.players[0].hand.length, 0); assert.equal(t.g.s.players[0].graveyard.length, 1);
});

test('Yuna, Grand Summoner: every tap leaves a promise, and they all meet the next creature spell', () => {
  const t = table([{ field: ['Yuna, Grand Summoner', 'Island', 'Island', 'Island'], hand: ['Freed from the Real', 'Walking Ballista'] }, {}]), y = t.id('Yuna, Grand Summoner'), me = t.g.s.players[0];
  const go = re => { const a = t.g.decision.actions.find(a => re.test(a.label)); assert.ok(a, `${re} in ${t.g.decision.actions.map(a => a.label)}`); t.act({ do: a.key }); };
  const settle = () => { let k = 0; while (t.g.decision.kind !== 'priority' && k++ < 20) { const q = t.g.decision; t.act(q.kind === 'number' ? { n: 0 } : q.kind === 'pay' ? { auto: true } : { pick: [(q.options.find(o => /^\{U\}$/.test(o.label)) || q.options.find(o => o.id === y) || q.options[0]).key] }); } };
  go(/Cast Freed/); settle(); t.resolve(); const before = me.mana.length;
  for (let k = 0; k < 5; k++) { go(/Add one mana of any/); settle(); go(/Untap enchanted/); settle(); t.resolve(); }
  assert.equal(me.mana.length, before); assert.equal(t.g.obj(y).tapped, false); assert.deepEqual(t.g.obj(y).counters, {}); // it looks as if nothing happened
  go(/Cast Walking Ballista/); settle(); assert.equal(t.g.s.zones.stack.length, 6); t.resolve();
  assert.equal(t.g.obj(t.id('Walking Ballista')).counters['+1/+1'], 10); assert.equal(t.g.s.delayed.length, 0);
});
