// The trigger spotter: two pictures in, the triggers in between out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { table, lands as L, card } from './helper.mjs';
import { spot, look, row, Spotter } from '../spot/spot.js';
const find = n => { try { return card(n); } catch { return null; } }, CAM = {};
const run = (t, act, see = CAM) => { const a = look(t.g, see); act(t); return spot(a, look(t.g, see), find); }, said = r => r.triggers.map(x => `${x.name} x${x.times}`).sort().join(', ');
const all = t => { for (let k = 0; k < 300 && (t.g.s.zones.stack.length || t.q.kind !== 'priority'); k++) t.q.kind === 'priority' ? t.pass() : t.act({ pick: t.q.options.slice(0, t.q.what === 'orderTriggers' ? 99 : Math.max(1, t.q.min)).map(o => o.key) }); return t; };

test('a creature arrives: Soul Warden and, because of it, the Pridemate', () => { const t = table([{ field: ['Soul Warden', "Ajani's Pridemate"] }, { field: L(2), hand: ['Grizzly Bears'] }], { active: 1 }); assert.equal(said(run(t, t => all(t.cast('Grizzly Bears')))), "Ajani's Pridemate x1, Soul Warden x1"); });
test('three deaths and one Blood Artist', () => { const t = table([{ field: L(4, 'Plains'), hand: ['Wrath of God'] }, { field: ['Blood Artist', 'Grizzly Bears', 'Llanowar Elves'] }]); assert.equal(said(run(t, t => { t.cast('Wrath of God'); while (t.g.s.zones.stack.length) t.q.kind === 'priority' ? t.pass() : t.act({ pick: [t.q.options.find(o => o.key === 'p0')?.key ?? t.q.options[0].key] }); })), 'Blood Artist x3'); });
test('Krenko makes goblins and Impact Tremors counts them', () => { const t = table([{ field: ['Krenko, Mob Boss', 'Impact Tremors', 'Goblin Guide'] }, {}]); const r = run(t, t => all(t.use('Krenko, Mob Boss'))); assert.equal(said(r), 'Impact Tremors x2'); assert.equal(r.left, 0); });
test('an attack with Hellrider', () => { const t = table([{ field: ['Hellrider', 'Grizzly Bears'] }, {}]); assert.equal(said(run(t, t => all(t.attack({ Hellrider: 'p1', 'Grizzly Bears': 'p1' })))), 'Hellrider x2'); });
test('nothing happened, so it says nothing', () => { const t = table([{ field: ['Soul Warden', 'Blood Artist'], hand: ['Forest'] }, {}]); assert.equal(said(run(t, t => t.play('Forest'))), ''); });
test('a whole row untaps: that player\'s upkeep has begun', () => { const at = { cards: [{ name: 'Bitterblossom', who: 0 }, { name: 'Swamp', who: 0, tapped: true }, { name: 'Swamp', who: 0, tapped: true }], life: [20, 20] }, now = { cards: [{ name: 'Bitterblossom', who: 0 }, { name: 'Swamp', who: 0 }, { name: 'Swamp', who: 0 }, { name: 'Faerie Rogue Token', who: 0, token: true, types: ['creature'], subtypes: ['Faerie', 'Rogue'], pt: [1, 1] }], life: [19, 20] }; const r = spot(at, now, find); assert.equal(said(r), 'Bitterblossom x1'); });
test('it remembers who attacked', () => { const s = new Spotter(find), c = a => ({ cards: [{ name: 'Goblin Guide', who: 0, tapped: a, attacking: a ? 1 : null }], life: [20, 20] }); assert.equal(s.next(c(false)), null); assert.equal(said(s.next(c(true))), 'Goblin Guide x1'); s.next(c(false)); assert.ok(s.attacked.has(0)); });
test('life totals that change a moment later belong to the same story', () => {
  const names = [['Blood Artist', 1], ['Zulaport Cutthroat', 1], ['Grizzly Bears', 0]], at = (l, life) => ({ cards: l.map(([name, who]) => ({ name, who })), life }); const r = row([at(names, [20, 20]), at([], [20, 20]), at([], [18, 22]), at([], [15, 25])], find), all = r.flatMap(x => x.triggers.map(t => `${t.name} x${t.times}`)).sort();
  assert.deepEqual(all, ['Blood Artist x3', 'Zulaport Cutthroat x2']); assert.equal(r.at(0).from, 0); assert.equal(r.at(-1).left, 0);
});
test('a Wheel seen on the discard pile, and arrows shared out as the life totals say', () => {
  const cards = [{ name: 'Orcish Bowmasters', who: 1 }]; const r = spot({ cards, life: [9, 20, 9] }, { cards: [...cards, { name: 'Orc Army Token', who: 1, token: true, types: ['creature'], subtypes: ['Orc', 'Army'], pt: [0, 0] }], life: [2, 20, 2], played: [{ name: 'Wheel of Fortune', who: 0 }] }, find); assert.equal(said(r), 'Orcish Bowmasters x14'); assert.deepEqual(r.seen.life, [2, 20, 2]);
});
