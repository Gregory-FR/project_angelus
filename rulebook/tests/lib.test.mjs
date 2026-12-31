// Run after building: python3 rulebook/tools/build.py && node --test rulebook/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../web/lib.js';

const data = f => JSON.parse(readFileSync(new URL(`../dist/data/${f}`, import.meta.url)));
const cardIndex = L.makeCardIndex(data('names.json'));
const ruleIndex = L.makeRuleIndex(data('rules.json'), data('glossary.json'));
const guide = data('guide.json');
const loadCard = async n => data(`cards-${cardIndex.shard.get(n)}.json`).filter(c => c.n === n);
const ask = async (input, seen) => L.lookup(input, { cardIndex, ruleIndex, loadCard, seen });

test('finds a card however it is typed', () => {
  for (const [typed, name] of [['oko, thief of crowns', 'Oko, Thief of Crowns'], ['Isshin', 'Isshin, Two Heavens as One'],
    ['Stomp', 'Bonecrusher Giant // Stomp'], ['Jotun Grunt', 'Jötun Grunt'], ['magus of the mon', 'Magus of the Moon'],
    ['Guardian of the Gatless', 'Guardian of the Gateless'], ['Lightning Bolt', 'Lightning Bolt'], ['Fire // Ice', 'Fire // Ice']])
    assert.equal(L.findCard(cardIndex, typed).name, name, typed);
});
test('a name that fits several cards gives choices, nonsense gives no card', () => {
  const oko = L.findCard(cardIndex, 'Oko');
  assert.equal(oko.name, undefined);
  assert.ok(oko.options.includes('Oko, Thief of Crowns'));
  assert.equal(L.findCard(cardIndex, 'xqzzv blorptang').name, undefined);
  assert.deepEqual(L.findCard(cardIndex, '').options, []);
});
test('spots cards inside a question, not ordinary words', () => {
  const f = q => L.cardsInText(cardIndex, q);
  assert.deepEqual(f('Does Guardian of the Gateless count every creature?'), ['Guardian of the Gateless']);
  assert.deepEqual(f("I control Giada, Font of Hope. How big is my new Serra Angel?"), ['Giada, Font of Hope', 'Serra Angel']);
  assert.deepEqual(f('When should I kill Isshin?'), ['Isshin, Two Heavens as One']);
  assert.deepEqual(f("What does Lightning Bolt's damage do to two Grizzly Bears?"), ['Lightning Bolt', 'Grizzly Bears']);
  assert.deepEqual(f('can i respond to a flash creature with a counterspell or a fog'), []);
});
test('gives exact card text and rulings', async () => {
  const seen = { cards: new Set(), rules: new Set() };
  const t = await ask({ cards: ['Magus of the Moon', 'Bonecrusher Giant'] }, seen);
  assert.match(t, /Nonbasic lands are Mountains\./);
  assert.match(t, /Damage can't be prevented this turn/);
  assert.match(t, /Official rulings:/);
  assert.deepEqual([...seen.cards], ['Magus of the Moon', 'Bonecrusher Giant // Stomp']);
});
test('says so when a card does not exist', async () => assert.match(await ask({ cards: ['xqzzv blorptang'] }), /Do not guess its text/));
test('gives a rule with its lettered parts and examples', () => {
  const r = L.getRule(ruleIndex, 'rule 702.19.').map(x => x.n);
  assert.equal(r[0], '702.19'); assert.ok(r.includes('702.19b') && !r.includes('702.190'));
  assert.deepEqual(L.getRule(ruleIndex, '613.7a').map(x => x.n), ['613.7a']);
  assert.ok(L.getRule(ruleIndex, '702').length > 100);
  assert.deepEqual(L.getRule(ruleIndex, '999.9'), []);
});
test('every rule number in the guide exists in the rules', () => {
  const cited = [...new Set((guide.main + guide.settled).match(/(?<![\d.])\d{3}\.\d+[a-z]?/g))];
  assert.ok(cited.length > 80);
  assert.deepEqual(cited.filter(n => !ruleIndex.byNumber.has(n)), []);
});
test('word search finds the right rules', () => {
  const top = (q, n = 8) => L.searchRules(ruleIndex, q, n).map(r => r.n || r.g).join(' ');
  assert.match(top('trample deathtouch lethal damage blockers'), /702\.19b|702\.2c/);
  assert.match(top('copy of a spell is not cast'), /707\.10/);
  assert.match(top('legend rule same name'), /704\.5j|Legend Rule/);
  assert.match(top('commander tax additional {2} command zone'), /903\.8/);
  assert.equal(L.searchRules(ruleIndex, 'zzzz').length, 0);
});
test('a lookup never outgrows the 32 KB a tool may return', async () => {
  const t = await ask({ rules: ['601.2', '608.2', '702.26', '613.7', '903.3', '704.5', '614.1', '616.1', '707.10', '508.1'], search: ['damage', 'counter', 'copy'], cards: ['Humility', 'Opalescence', 'Blood Moon'] });
  assert.ok(Buffer.byteLength(t) < 32000); assert.match(t, /There was more/);
});
test('odd input from Claude does not break the lookup', async () => {
  assert.equal(await ask({}), 'Nothing was asked for.');
  assert.match(await ask({ cards: 'Opt', rules: 104, search: null }), /CARD: Opt/);
});
test('settled answers are hidden from a test, and only from a test', () => {
  assert.ok(guide.settled.includes('Reconnaissance'));
  assert.ok(!L.instructions(guide, { hideSettled: true }).includes('Reconnaissance'));
  assert.ok(L.instructions(guide).includes('Reconnaissance'));
});
test('long chats drop the oldest turns and stay inside the limit', () => {
  const history = Array.from({ length: 100 }, (_, i) => ({ q: 'q' + i, a: 'é'.repeat(4000) }));
  const t = L.buildTurns(L.instructions(guide), history, 'new?', 'x'.repeat(28000));
  const size = t.reduce((n, m) => n + Buffer.byteLength(m.content), 0);
  assert.ok(size < 262144 && t.length > 10);
  assert.equal(t[0].role, 'user'); assert.equal(t.at(-2).content[0], 'é'); assert.match(t.at(-1).content, /QUESTION\nnew\?$/);
});
test('shows only the answer, never the working before it', () => {
  assert.equal(L.answerPart('Let me check.'), '');
  assert.equal(L.answerPart('Let me check.\n\n===\n**Yes.**'), '**Yes.**');
  assert.equal(L.answerPart('No mark here', true), 'No mark here');
});
test('reads the answer format', () => {
  const b = L.parseAnswer('**Yes.** It works.\n\n1. First (702.19b).\n2. Second\n\n> Quoted\n> twice\n\n**At the table:** done');
  assert.deepEqual(b.map(x => x.type), ['p', 'ol', 'quote', 'p']);
  assert.equal(b[1].items.length, 2);
  const i = L.parseInline('**See 702.19b** and *this* {2}{G}, 1.5');
  assert.deepEqual(i.filter(x => x.rule).map(x => [x.rule, x.bold]), [['702.19b', true]]);
  assert.equal(i.map(x => x.text).join(''), 'See 702.19b and this {2}{G}, 1.5');
});
