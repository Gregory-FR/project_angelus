// Four players: the wordings that only matter at a bigger table.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { table, lands as L } from './helper.mjs';
const is = assert.equal, four = (a, b = {}, c = {}, d = {}, o) => table([a, b, c, d], o), names = l => l.map(o => o.label).join();
const vote = (t, ...v) => { for (const x of v) { is(t.q.what, 'vote'); t.say(x); } return t; };

test('A vote goes round the table, starting with whoever cast it; most votes wins', () => {
  const t = four({ field: L(3, 'Swamp'), hand: ['Tyrant\'s Choice', 'Shock'] }, { field: ['Grizzly Bears'] }, { field: ['Grizzly Bears'] }, { field: ['Grizzly Bears'] });
  t.cast('Tyrant\'s Choice').resolve(); is(t.q.player, 0); t.say('Death'); is(t.q.player, 1); assert.match(t.q.title, /Ana death/); vote(t, 'Torture', 'Death', 'Death'); is(t.ids('Grizzly Bears').length, 0); is(t.life(1), 20);
  const u = four({ field: L(3, 'Swamp'), hand: ['Tyrant\'s Choice'] }); u.cast('Tyrant\'s Choice').resolve(); vote(u, 'Death', 'Torture', 'Torture', 'Death'); is(u.life(1), 16); is(u.life(3), 16); is(u.life(0), 20); // a tie is torture
});
test('Council\'s Judgment: every permanent with the most votes goes, hexproof or not', () => {
  const t = four({ field: L(3, 'Plains'), hand: ['Council\'s Judgment'] }, { field: ['Slippery Bogle'] }, { field: ['Serra Angel'] }, { field: ['Sol Ring'] });
  t.cast('Council\'s Judgment').resolve(); is(names(t.q.options), 'Slippery Bogle,Serra Angel,Sol Ring'); vote(t, 'Slippery Bogle', 'Serra Angel', 'Slippery Bogle', 'Serra Angel'); is(t.where('Slippery Bogle'), 'exile'); is(t.where('Serra Angel'), 'exile'); is(t.where('Sol Ring'), 'battlefield');
});
test('Each vote counts, and one player can have two', () => {
  const t = four({ field: ['Tivit, Seller of Secrets'] }); t.attack({ 'Tivit, Seller of Secrets': 'p2' }).until('damage'); t.resolve(); is(t.q.what, 'vote'); is(t.q.player, 0); t.say('Evidence'); is(t.q.player, 0); vote(t, 'Evidence', 'Bribery', 'Bribery', 'Bribery'); is(t.ids('Clue Token').length + t.ids('Clue').length, 2); is(t.ids('Treasure Token').length + t.ids('Treasure').length, 3);
});
test('Expropriate: a turn for each time vote, a permanent from each voter for money', () => {
  const t = four({ field: L(9, 'Island'), hand: ['Expropriate'] }, { field: ['Serra Angel', 'Forest'] }, { field: ['Sol Ring'] }); t.cast('Expropriate').resolve(); vote(t, 'Time', 'Money', 'Money', 'Time'); t.say('Serra Angel'); is(t.ch('Serra Angel').controller, 0); is(t.ch('Sol Ring').controller, 0); is(t.g.s.extraTurns.length, 2); is(t.where('Expropriate'), 'exile');
});
test('Tempting offer: more for you for everybody who joins in', () => {
  const t = four({ field: ['Grizzly Bears', ...L(6, 'Plains')], hand: ['Tempt with Glory'] }, { field: ['Hill Giant'] }, { field: ['Serra Angel'] }, { field: ['Eager Cadet'] });
  t.cast('Tempt with Glory').resolve(); is(t.pt('Grizzly Bears'), '3/3'); is(t.q.player, 1); assert.match(t.q.title, /each creature you control/); t.say('Yes', 'No', 'Yes'); is(t.pt('Grizzly Bears'), '5/5'); is(t.pt('Hill Giant'), '4/4'); is(t.pt('Serra Angel'), '4/4'); is(t.pt('Eager Cadet'), '2/2');
});
test('Join forces: everybody may pay, and everybody gets it', () => {
  const t = four({ field: L(3, 'Island'), hand: ['Minds Aglow'] }, { field: L(2) }, {}, { field: L(4) }); t.cast('Minds Aglow').resolve(); is(t.q.kind, 'number'); is(t.q.max, 2); t.say(2); while (t.q.kind === 'pay') t.act({ auto: true }); is(t.q.player, 1); t.say(0); is(t.q.player, 3); t.say(3); while (t.q.kind === 'pay') t.act({ auto: true });
  for (let i = 0; i < 4; i++) is(t.g.s.players[i].hand.length, 5, 'player ' + i);
});
test('"For each opponent": at most one target for each of them', () => {
  const t = four({ field: L(7, 'Mountain'), hand: ['Molten Primordial'] }, { field: ['Grizzly Bears', 'Hill Giant'] }, { field: ['Serra Angel'] }, {}); t.cast('Molten Primordial').resolve(); is(t.q.what, 'target'); is(t.q.max, 2);
  assert.throws(() => t.say(['Grizzly Bears', 'Hill Giant']), /different player/); t.say(['Hill Giant', 'Serra Angel']).resolve(); is(t.ch('Hill Giant').controller, 0); is(t.ch('Serra Angel').controller, 0); is(t.has('Serra Angel', 'haste'), true); is(t.ch('Grizzly Bears').controller, 1);
  const u = four({ field: L(7, 'Island'), hand: ['Blatant Thievery'] }, { field: ['Grizzly Bears', 'Hill Giant'] }, { field: ['Serra Angel'] }, { field: ['Sol Ring'] }); u.cast('Blatant Thievery'); is(u.q.min, 3); u.say(['Grizzly Bears', 'Serra Angel', 'Sol Ring']).resolve(); is(u.ch('Sol Ring').controller, 0);
});
test('Elminster\'s Simulacrum copies one creature of each', () => {
  const t = four({ field: L(6, 'Island'), hand: ['Elminster\'s Simulacrum'] }, { field: ['Grizzly Bears'] }, { field: ['Serra Angel'] }); t.cast('Elminster\'s Simulacrum', ['Grizzly Bears', 'Serra Angel']).resolve(); is(t.ids('Grizzly Bears').length, 2); is(t.ids('Serra Angel').length, 2);
});
test('Adeline: one Human for each opponent, each attacking somebody else', () => {
  const t = four({ field: ['Adeline, Resplendent Cathar'] }); t.attack({ 'Adeline, Resplendent Cathar': 'p2' }).resolve(); const h = [...t.g.field().values()].filter(c => c.token); is(h.map(c => t.g.obj(c.id).attacking).sort().join(), 'p1,p2,p3'); is(h.every(c => c.tapped), true); is(t.pt('Adeline, Resplendent Cathar'), '4/4');
});
test('Melee counts the opponents you attacked, not the attackers', () => {
  const t = four({ field: ['Wings of the Guard', 'Grizzly Bears', 'Hill Giant'] }); t.attack({ 'Wings of the Guard': 'p1', 'Grizzly Bears': 'p1', 'Hill Giant': 'p3' }).resolve(); is(t.pt('Wings of the Guard'), '3/3');
});
test('Undaunted: one less for each opponent still in the game', () => {
  const t = four({ field: L(4, 'Plains'), hand: ['Sublime Exhalation'] }, { field: ['Grizzly Bears'] }); is(t.q.actions.some(a => a.label.includes('Sublime')), true); const u = table([{ field: L(4, 'Plains'), hand: ['Sublime Exhalation'] }, {}]); is(u.q.actions.some(a => a.label.includes('Sublime')), false);
});
test('The first spell in each opponent\'s turn, and eminence from the command zone', () => {
  const t = four({ field: ['Wavebreak Hippocamp', ...L(2, 'Mountain')], hand: ['Shock', 'Shock'] }, {}, {}, {}, { active: 1 }); while (t.q.player !== 0) t.pass(); t.cast('Shock', 'p1').resolve(); is(t.g.s.players[0].hand.length, 2); while (t.q.player !== 0) t.pass(); t.cast('Shock', 'p1').resolve(); is(t.g.s.players[0].hand.length, 1);
  const e = four({ commanders: ['Edgar Markov'], field: L(3, 'Swamp'), hand: ['Vampire Interloper'] }, {}, {}, {}, { format: 'commander' }); e.cast('Vampire Interloper').resolve(); is([...e.g.field().values()].filter(c => c.token && c.subtypes.includes('Vampire')).length, 1);
});
test('"Instead" is one or the other, never both', () => {
  const t = four({ field: L(5, 'Mountain'), hand: ['Burst Lightning'] }); t.cast('Burst Lightning', 'Yes', 'p3').resolve(); is(t.life(3), 16);
  const u = four({ field: L(1, 'Mountain'), hand: ['Burst Lightning'] }); u.cast('Burst Lightning'); if (u.q.what === 'target') u.say('p3'); u.resolve(); is(u.life(3), 18);
});
test('A player who loses takes no more turns, and their cards leave; the others play on', () => {
  const t = four({ field: ['Mountain'], hand: ['Shock'] }, { life: 2, field: ['Grizzly Bears'] }, { field: ['Serra Angel'] }); t.cast('Shock', 'p1').resolve(); is(t.g.s.players[1].lost, true); is(t.where('Grizzly Bears').includes('battlefield'), false); is(t.g.s.over, null); t.until('end'); t.until('upkeep'); is(t.g.s.active, 2);
});
test('Creatures can go at three players at once, and each blocks only what comes at them', () => {
  const t = four({ field: ['Grizzly Bears', 'Hill Giant', 'Serra Angel'] }, { field: ['Eager Cadet'] }, { field: ['Eager Cadet'] }, {}); t.attack({ 'Grizzly Bears': 'p1', 'Hill Giant': 'p2', 'Serra Angel': 'p3' }); while (t.q.kind !== 'block') t.pass(); is(t.q.player, 1); is(names(t.q.attackers), 'Grizzly Bears'); t.act({ blocks: {} }); is(t.q.player, 2); is(names(t.q.attackers), 'Hill Giant'); t.act({ blocks: {} }).until('endCombat'); is([1, 2, 3].map(i => t.life(i)).join(), '18,17,16');
});
test('The four ready Commander decks: legal, fully understood, and a whole game ends with one winner', async () => {
  const { POD, pod } = await import('../tools/pod.mjs'), { DECKS, readDeck } = await import('../web/decks.js'), { card } = await import('../tools/cards.mjs'); is(POD.length, 4);
  for (const k of POD) { const d = DECKS[k], c = card(d.commander), m = readDeck(d.list).main.map(card), names = m.filter(x => !/^Basic/.test(x.f[0].t)).map(x => x.f[0].n); is(m.length, 99, k); is(new Set(names).size, names.length, k); assert.ok(m.every(x => x.cmd === 'legal' && [...x.i].every(i => c.i.includes(i))), k); }
  const { g } = pod(24); is(g.s.players.filter(p => !p.lost).length, 1); is(typeof g.s.over.winner, 'number');
});
