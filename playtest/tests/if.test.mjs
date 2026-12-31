// The intervening "if" (603.4): "When X, if Y, Z" looks at Y twice, as it triggers and as it resolves.
import test from 'node:test'; import assert from 'node:assert/strict'; import { table } from './helper.mjs';
const L = (n, c) => Array(n).fill(c), count = (t, n) => t.g.permanents().filter(c => c.name === n).length;
test('false as the step begins: it never triggers, so nobody can make it true in response', () => {
  const t = table([{ field: ['Felidar Sovereign', ...L(3, 'Plains')], hand: ['Revitalize'], life: 39 }, {}], { step: 'untap' }); t.until('upkeep'); assert.equal(t.stack().length, 0);
  t.cast('Revitalize').resolve(); assert.equal(t.life(0), 42); assert.equal(t.g.s.over, null);
});
test('true, then false when it resolves: nothing happens', () => {
  const t = table([{ field: ['Felidar Sovereign'], life: 40 }, { field: ['Mountain'], hand: ['Lightning Bolt'] }], { step: 'untap' }); t.until('upkeep'); assert.equal(t.stack().length, 1);
  t.pass().cast('Lightning Bolt', 'p0').resolve(); assert.equal(t.life(0), 37); assert.equal(t.g.s.over, null);
});
test('only the two moments count: false in between is no harm', () => {
  const t = table([{ field: ['Felidar Sovereign', 'Plains', 'Plains'], hand: ['Revitalize'], life: 40 }, { field: ['Mountain'], hand: ['Lightning Bolt'] }], { step: 'untap' }); t.until('upkeep');
  t.pass().cast('Lightning Bolt', 'p0'); t.pass(2); assert.equal(t.life(0), 37); t.cast('Revitalize'); t.pass(2); assert.equal(t.life(0), 40); assert.equal(t.g.s.over, null); t.pass(2); assert.ok(t.g.s.over);
});
test('two Ophiomancers both trigger, and only one makes a Snake', () => {
  const t = table([{ field: ['Ophiomancer', 'Ophiomancer'] }, {}], { step: 'untap' }); t.until('upkeep'); if (t.g.decision.kind === 'choose') t.act({ pick: t.q.options.map(o => o.key) }); assert.equal(t.stack().length, 2); t.resolve(); assert.equal(count(t, 'Snake Token'), 1);
});
test('an "if" later in the text is only asked on resolution: Thassa\'s Oracle always triggers', () => {
  const t = table([{ field: L(3, 'Island'), hand: ["Thassa's Oracle"], library: L(9, 'Wastes') }, {}]); t.cast("Thassa's Oracle"); t.pass(2); assert.equal(t.stack().length, 1); t.g.s.players[0].library.length = 0; t.resolve(); assert.ok(t.g.s.over);
});
test('Guardian Project: a creature that is blinked in response shares its name with itself', () => {
  const t = table([{ field: ['Guardian Project', ...L(2, 'Forest'), 'Plains'], hand: ['Grizzly Bears', 'Cloudshift'] }, {}]), hand = () => t.g.s.players[0].hand.length;
  t.cast('Grizzly Bears'); t.pass(2); assert.equal(t.stack().length, 1); t.cast('Cloudshift', 'Grizzly Bears'); t.pass(2); assert.equal(t.stack().length, 2); t.resolve(); assert.equal(hand(), 1); // the new one draws, the old one doesn't
});
test('Guardian Project: the second of the same name never triggers', () => { const t = table([{ field: ['Guardian Project', 'Grizzly Bears', ...L(2, 'Forest')], hand: ['Grizzly Bears'] }, {}]); t.cast('Grizzly Bears'); t.pass(2); assert.equal(t.stack().length, 0); });
