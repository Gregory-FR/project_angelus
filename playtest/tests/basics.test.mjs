import { test } from 'node:test';
import assert from 'node:assert/strict';
import { table, lands } from './helper.mjs';
const eq = assert.equal;

test('a boost answered by damage: the creature dies and the boost does nothing', () => {
  const t = table([{ field: ['Grizzly Bears', 'Forest'], hand: ['Giant Growth'] }, { field: ['Mountain'], hand: ['Shock'] }]);
  t.cast('Giant Growth', 'Grizzly Bears').pass().cast('Shock', 'Grizzly Bears').resolve();
  eq(t.where('Grizzly Bears'), 'graveyard'); eq(t.where('Giant Growth'), 'graveyard'); assert.match(t.log(), /Giant Growth doesn't resolve/);
});
test('responding last saves the creature', () => {
  const t = table([{ field: ['Grizzly Bears', 'Forest'], hand: ['Giant Growth'] }, { field: ['Mountain'], hand: ['Shock'] }]);
  t.pass().cast('Shock', 'Grizzly Bears').pass().cast('Giant Growth', 'Grizzly Bears').resolve();
  eq(t.where('Grizzly Bears'), 'battlefield'); eq(t.pt('Grizzly Bears'), '5/5');
});
test('Lightning Helix: damage and life', () => {
  const t = table([{ field: ['Plains', 'Mountain'], hand: ['Lightning Helix'] }, {}]).cast('Lightning Helix', 'p1').resolve();
  eq(t.life(0), 23); eq(t.life(1), 17);
});
test('illegal things are refused with a reason', () => {
  const t = table([{ hand: ['Grizzly Bears', 'Forest', 'Forest'] }, { hand: ['Grizzly Bears'], field: lands(2) }]);
  assert.throws(() => t.cast('Grizzly Bears'), /Not enough mana/);
  t.play('Forest'); assert.throws(() => t.play('Forest'), /already played a land/);
  t.pass(); assert.throws(() => t.cast('Grizzly Bears'), /your own turn/);
});
test('several triggers: the player chooses the order, and the stack shows them all', () => {
  const t = table([{ field: ['Soul Warden', 'Essence Warden', 'Impact Tremors', 'Forest', 'Forest'], hand: ['Grizzly Bears'] }, {}]).cast('Grizzly Bears').pass(2);
  eq(t.q.what, 'orderTriggers'); eq(t.q.options.length, 3);
  t.say(['Impact Tremors', 'Soul Warden', 'Essence Warden']);
  assert.deepEqual(t.stack(), ['Essence Warden', 'Soul Warden', 'Impact Tremors']);
  t.pass(2); eq(t.life(1), 19); eq(t.life(0), 20); t.resolve(); eq(t.life(0), 22);
});
test('triggers of several players: the active player first, so the others resolve first (603.3b)', () => {
  const t = table([{ field: ['Soul Warden', 'Forest', 'Forest'], hand: ['Grizzly Bears'] }, { field: ['Essence Warden'] }, { field: ['Soul Warden'] }]).cast('Grizzly Bears').pass(3);
  assert.deepEqual(t.g.s.zones.stack.map(i => t.g.obj(i).controller), [0, 1, 2]);
});
test('counterspell, and responding to it', () => {
  const t = table([{ field: ['Island', 'Island', 'Forest', 'Forest'], hand: ['Grizzly Bears', 'Counterspell'] }, { field: ['Island', 'Island'], hand: ['Counterspell'] }]);
  t.cast('Grizzly Bears').pass().cast('Counterspell', 'Grizzly Bears').pass();
  t.cast('Counterspell', 'Counterspell').resolve(); eq(t.where('Grizzly Bears'), 'battlefield');
});
test('combat: trample, deathtouch, lifelink, first strike', () => {
  let t = table([{ field: ['Colossal Dreadmaw'] }, { field: ['Grizzly Bears'] }]).attack({ 'Colossal Dreadmaw': 'p1' }).block({ 'Grizzly Bears': 'Colossal Dreadmaw' }).until('damage');
  eq(t.q.kind, 'split'); const b = t.id('Grizzly Bears'); assert.throws(() => t.act({ split: { [b]: 1, p1: 5 } }), /lethal/); t.act({ split: { [b]: 2, p1: 4 } }); eq(t.life(1), 16);
  t = table([{ field: ['Typhoid Rats'] }, { field: ['Colossal Dreadmaw'] }]).attack({ 'Typhoid Rats': 'p1' }).block({ 'Colossal Dreadmaw': 'Typhoid Rats' }).until('damage'); eq(t.where('Colossal Dreadmaw'), 'graveyard');
  t = table([{ field: ['White Knight'] }, { field: ['Grizzly Bears'] }]).attack({ 'White Knight': 'p1' }).block({ 'Grizzly Bears': 'White Knight' }).until('endCombat'); eq(t.where('White Knight'), 'battlefield'); eq(t.where('Grizzly Bears'), 'graveyard');
  t = table([{ field: ['Vampire Nighthawk'] }, {}]).attack({ 'Vampire Nighthawk': 'p1' }).until('damage'); eq(t.life(0), 22); eq(t.life(1), 18);
});
test('menace, flying, vigilance and summoning sickness', () => {
  let t = table([{ field: ['Boggart Brute', 'Serra Angel'] }, { field: ['Grizzly Bears', 'Runeclaw Bear'] }]).attack({ 'Boggart Brute': 'p1', 'Serra Angel': 'p1' });
  eq(t.g.obj(t.id('Serra Angel')).tapped, false); t.pass(2);
  assert.throws(() => t.block({ 'Grizzly Bears': 'Boggart Brute' }), /two or more/); assert.throws(() => t.block({ 'Grizzly Bears': 'Serra Angel' }), /flying/);
  t.block({ 'Grizzly Bears': 'Boggart Brute', 'Runeclaw Bear': 'Boggart Brute' });
  t = table([{ field: ['Grizzly Bears'] }, {}], { sick: true }).until('end'); eq(t.life(1), 20);
});
test('four players: a player leaves, their cards go too, the game goes on (800.4a)', () => {
  const t = table([{ field: ['Mountain'], hand: ['Shock'] }, { life: 2, field: ['Grizzly Bears'] }, {}, {}]).cast('Shock', 'p1').resolve();
  eq(t.where('Grizzly Bears'), ''); eq(t.g.alive().length, 3); eq(t.g.s.over, null); t.until('main1'); t.pass(3).until('upkeep'); eq(t.g.s.active, 2);
});
test('a game replays exactly from its record, and that is also undo', async () => {
  const { Session } = await import('../engine/session.js'); const { card } = await import('./helper.mjs');
  const deck = [...lands(24), ...Array(36).fill('Grizzly Bears')];
  const s = new Session({ seed: 5, players: [{ name: 'A', deck }, { name: 'B', deck }] }, card); let n = 0;
  while (s.game.decision && n++ < 150) s.auto(); const a = JSON.stringify(s.game.s.log), copy = Session.load(s.save(), card);
  eq(JSON.stringify(copy.game.s.log), a); s.undo(); copy.undo(); eq(JSON.stringify(copy.game.s.log), JSON.stringify(s.game.s.log)); assert.ok(s.game.record.length < 150);
});

test('Identical triggers don\'t ask for an order; ones about "it" still do', () => {
  const t = table([{ field: ['Krenko, Mob Boss', 'Goblin Chieftain', 'Impact Tremors'] }, {}, {}]).use('Krenko, Mob Boss').pass(3);
  assert.equal(t.q.kind, 'priority'); assert.deepEqual(t.stack(), ['Impact Tremors', 'Impact Tremors']); t.resolve(); assert.deepEqual([t.life(0), t.life(1), t.life(2)], [20, 18, 18]);
});

test('By hand: a creature can be made ready to attack', () => { const t = table([{ field: ['Krenko, Mob Boss'] }, {}], { sick: true }); assert.ok(!t.q.actions.some(a => /Krenko/.test(a.label) && a.type === 'activate' && !a.no)); t.hand({ op: 'ready', id: t.id('Krenko, Mob Boss') }).use('Krenko, Mob Boss').resolve(); assert.equal(t.ids('Goblin Token').length || Object.values(t.g.s.objs).filter(o => o.token).length, 1); });
