import test from 'node:test';
import assert from 'node:assert/strict';
import { table } from './helper.mjs';
import { forecast, tell } from '../engine/forecast.js';
// the same table twice: one to look ahead with, one to play for real
const both = (make) => { const f = forecast(() => make().g), t = make(); return [f, tell(f).map(x => x.text), t]; };
test('Forecast: soul sisters, Pridemate and Archangel of Thune, as it really happens', () => {
  const [f, say, t] = both(() => table([{ field: ['Soul Warden', "Soul's Attendant", "Ajani's Pridemate", 'Archangel of Thune', 'Plains'], hand: ["Healer's Hawk"] }, {}]).cast("Healer's Hawk"));
  t.resolve(); while (t.q.kind !== 'priority' || t.stack().length) { if (t.q.kind === 'priority') t.pass(); else t.g.answer({ pick: t.q.what === 'may' ? ['yes'] : t.q.options.map(o => o.key) }); }
  assert.equal(f.life[0][1], t.life(0)); assert.ok(say.includes('Ana: 20 → 22 life')); assert.ok(say.includes(`Ajani's Pridemate: 2/2 → ${t.pt("Ajani's Pridemate")}`), say.join('\n')); assert.ok(say.some(x => x.startsWith("Arrives: Healer's Hawk"))); assert.equal(f.stopped, null);
});
test('Forecast: a lethal Lightning Bolt says so', () => { const [, say] = both(() => table([{ field: ['Mountain'], hand: ['Lightning Bolt'] }, { life: 3 }]).cast('Lightning Bolt', 'p1')); assert.ok(say.includes('Ben: 3 → 0 life')); assert.ok(say.some(x => /wins/.test(x))); });
test('Forecast: a creature that dies', () => { const [, say] = both(() => table([{ field: ['Mountain'], hand: ['Lightning Bolt'] }, { field: ['Grizzly Bears'] }]).cast('Lightning Bolt', 'Grizzly Bears')); assert.deepEqual(say, ['Leaves the battlefield: Grizzly Bears']); });
test('Forecast: never peeks at a draw', () => { const [f, say] = both(() => table([{ field: ['Island', 'Island', 'Island'], hand: ['Divination'], library: ['Black Lotus', 'Black Lotus'] }, {}]).cast('Divination')); assert.match(f.stopped, /isn't known/); assert.ok(!/Lotus/.test(say.join())); });
test('Forecast: a loop is noticed', () => { const make = () => table([{ field: ['Exquisite Blood', 'Sanguine Bond', 'Soul Warden', 'Forest', 'Forest'], hand: ['Grizzly Bears'], life: 20 }, { life: 5000 }]).cast('Grizzly Bears'); const f = forecast(() => make().g, 300); assert.match(f.stopped || '', /never end|choice/); });
test('By hand: a spell put on the stack without targets does nothing, and breaks nothing', () => { const make = () => { const t = table([{ hand: ['Lightning Bolt'] }, {}]); return t.hand({ op: 'move', id: t.id('Lightning Bolt'), to: 'stack', by: 0 }); }; const [f, , t] = both(make); assert.equal(f.life[1][1], 20); t.resolve(); assert.equal(t.life(1), 20); assert.equal(t.where('Lightning Bolt'), 'graveyard'); });
test('By hand: an Aura can be laid straight onto something', () => { const t = table([{ hand: ['Pacifism'] }, { field: ['Grizzly Bears'] }]); t.hand({ op: 'move', id: t.id('Pacifism'), to: 'battlefield', attachTo: t.id('Grizzly Bears'), controller: 0, by: 0, quiet: true }); assert.equal(t.where('Pacifism'), 'battlefield'); assert.equal(t.g.obj(t.id('Pacifism')).attachedTo, t.id('Grizzly Bears')); });
