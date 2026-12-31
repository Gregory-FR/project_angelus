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
const c = (name, who = 0, more = {}) => ({ name, who, ...more }), pic = (cards, life, more = {}) => ({ cards, life, ...more }), told = l => l.flatMap(r => r.triggers.map(t => `${t.name} x${t.times}`));
test('a Pact cast earlier wants its money in the next upkeep, and its player loses', () => {
  const L = t => Array.from({ length: 3 }, () => c('Island', 0, { tapped: t })), b = c('Island', 1), r = row([pic([...L(false), b], [20, 20]), pic([...L(true), b], [20, 20], { fresh: [{ name: 'Pact of Negation', who: 0 }] }), pic([b], [20, 20])], find); assert.deepEqual(told(r), ['Pact of Negation x1']); assert.equal(r.at(-1).left, 0);
});
test('an attack that somebody answers still sets off its triggers', () => {
  const at = t => ['Hellrider', 'Grizzly Bears'].map(n => c(n, 0, { tapped: t, attacking: t ? 1 : null })), r = spot(pic([...at(false), c('Plains', 1)], [20, 1]), pic([...at(true), c('Plains', 1)], [20, 1]), find); assert.deepEqual(told([r]), ['Hellrider x2']); assert.ok(r.story.some(t => t.answered));
});
test('creatures turned and pushed forward together are an attack', () => {
  const at = t => ['Hellrider', 'Grizzly Bears'].map(n => c(n, 0, { tapped: t })), after = at(true), r = spot(pic([...at(false), c('Plains', 1), c('Swamp', 2)], [20, 20, 20], { blurry: true }), pic([...after, c('Plains', 1), c('Swamp', 2)], [20, 20, 18], { blurry: true, turned: after }), find); assert.deepEqual(told([r]), ['Hellrider x2']); assert.equal(r.story.find(t => t.do === 'attack').list[0].at, 2);
});
test('a card the camera missed for a moment did not come in again', () => {
  const all = [c('Wall of Omens'), c('Plains'), c('Soul Warden', 1)], less = [c('Plains'), c('Soul Warden', 1)], f = l => pic(l, [20, 20], { blurry: true }); assert.deepEqual(told(row([f(all), f(less), f(less), f(all)], find)), []);
});
test('a creature far too dear for these lands was put there, not cast', () => { const r = spot(pic([c('Island')], [20, 20]), pic([c('Island'), c('Emrakul, the Aeons Torn')], [20, 20]), find); assert.deepEqual(told([r]), []); });
test('a creature cast in answer to a spell is there before the spell does its thing', () => {
  const L = [c('Mountain', 0), c('Swamp', 1), c('Forest', 2)], orc = c('Orcish Bowmasters', 1), army = c('Orc Army Token', 1, { token: true, types: ['creature'], subtypes: ['Orc', 'Army'], pt: [0, 0], counters: undefined }), r = spot(pic(L, [40, 40, 40], { blurry: true }), pic([...L, orc, army], [33, 40, 32], { blurry: true, played: [{ name: 'Wheel of Fortune', who: 0 }] }), find); assert.equal(r.triggers[0]?.name, 'Orcish Bowmasters'); assert.equal(r.triggers[0].times, 15);
});
test('a film that only says "this attacks": at a table of four, whoever lost life was attacked', async () => {
  const { execFileSync } = await import('node:child_process'), { mkdtempSync, writeFileSync, rmSync } = await import('node:fs'), { tmpdir } = await import('node:os'), { join } = await import('node:path'), dir = mkdtempSync(join(tmpdir(), 'film-')), f = (t, life, more = {}) => ({ t, life, graves: [[], [], [], []], cards: [{ id: 1, name: 'Vampire Nighthawk', who: 0, ...more }, { id: 2, name: 'Plains', who: 1 }, { id: 3, name: 'Swamp', who: 2 }] });
  writeFileSync(join(dir, 'a.json'), JSON.stringify({ players: ['Ana', 'Ben', 'Cal', 'Dee'], frames: [f(0, [20, 20, 20, 20]), f(2, [20, 20, 20, 20], { attacking: true, tapped: true }), f(4, [22, 20, 18, 20], { tapped: true })] }));
  const out = execFileSync('node', ['spot/film.mjs', join(dir, 'a.json'), '--why'], { encoding: 'utf8', cwd: new URL('..', import.meta.url) }); rmSync(dir, { recursive: true }); assert.match(out, /hit Vampire Nighthawk/);
});
