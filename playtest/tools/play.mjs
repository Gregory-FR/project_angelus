// The table, in text, so that Claude can play. The game lives in one file, so it survives between calls.
//   node tools/play.mjs new "Goblins" "Soul Sisters" [--seed 3] [--auto 1,2] [--file game.json]    --auto: players that play themselves
//   node tools/play.mjs                      shows the table and what is being asked
//   node tools/play.mjs do 3                 takes action number 3 from the list (or a key: do cast:12)
//   node tools/play.mjs pick 1 3             picks from a list (nothing: pick none)      n 4   chooses a number
//   node tools/play.mjs attack 12:p1 14:p1   block 20:12   split 20:2 p1:4   auto   cancel   done
//   node tools/play.mjs pass [n]             passes n times, or until something is asked   (to STEP: passes until that step)
//   node tools/play.mjs go                   passes until it's your main phase, something of another player is on the stack, or you are asked
//   node tools/play.mjs hand '{"op":"move","id":12,"to":"graveyard"}'     undo [n]     log [n]     why cast:12     load FILE
import { readFileSync, writeFileSync } from 'node:fs';
import { Session } from '../engine/session.js';
import { STEP_NAMES } from '../engine/game.js';
import { DECKS, readDeck } from '../web/decks.js';
import { card } from './cards.mjs';
import { rng } from './rng.mjs';
const argv = process.argv.slice(2), flag = (n, d) => { const i = argv.indexOf('--' + n); if (i < 0) return d; return argv.splice(i, 2)[1]; };
const file = flag('file', new URL('../.cache/game.json', import.meta.url).pathname), autoP = flag('auto', ''), seed = +flag('seed', 1);
let [cmd = 'show', ...a] = argv, s, meta = { auto: [] };
const save = () => writeFileSync(file, JSON.stringify({ ...JSON.parse(s.save()), auto: meta.auto }));
if (cmd === 'new') {
  meta.auto = autoP ? autoP.split(',').map(Number) : [];
  const players = a.map((d, i) => { const k = DECKS[d]; if (!k) throw new Error(`No deck "${d}". There are: ${Object.keys(DECKS).join(', ')}`); return { name: ['Ana', 'Ben', 'Cal', 'Dee', 'Eve'][i], deck: readDeck(k.list).main, commanders: k.commander ? [k.commander] : [] }; });
  s = new Session({ seed, format: players.some(p => p.commanders.length) ? 'commander' : 'constructed', players }, card);
} else { const t = readFileSync(cmd === 'load' ? a[0] : file, 'utf8'); s = Session.load(t, card); meta.auto = JSON.parse(t).auto || []; }
const g = () => s.game, r = rng(s.game.record.length + 1);
const runAuto = () => { let n = 0; while (g().decision && meta.auto.includes(g().decision.by ?? g().decision.player) && n++ < 3000) s.auto(r); };
const line = c => { const o = g().obj(c.id), cs = Object.entries(o.counters).filter(e => e[1]).map(e => `${e[1]} ${e[0]}`).join(', '); return `[${c.id}] ${g().nameFor(g().decision?.by ?? g().decision?.player, c.id)}${o.faceDown ? ' (face down)' : ''}${c.power !== undefined ? ` ${c.power}/${c.toughness}` : ''}${o.damage ? ` (${o.damage} damage)` : ''}${o.tapped ? ' TAPPED' : ''}${c.sick ? ' sick' : ''}${cs ? ` {${cs}}` : ''}${o.attachedTo != null ? ` on ${g().name(o.attachedTo)}` : ''}${c.attacking ? ` ATTACKING ${g().name(o.attacking)}` : ''}${o.blocking?.length ? ` blocking ${o.blocking.map(b => g().name(b)).join()}` : ''}${[...c.keywords].length ? ' <' + [...c.keywords].join(', ') + '>' : ''}`; };
function show() {
  const G = g(), S = G.s, q = G.decision;
  console.log(`== Turn ${S.turn} (${S.players[S.active].name}), ${STEP_NAMES[S.step] || 'before the game'} ==`);
  for (const p of S.players) {
    console.log(`${p.lost ? 'X ' : ''}${p.name}: ${p.life} life${p.poison ? `, ${p.poison} poison` : ''}, hand ${p.hand.length}, library ${p.library.length}, graveyard ${p.graveyard.length}${p.mana.length ? `, mana ${p.mana.join('')}` : ''}${p.tied.length ? `, only for some things: ${p.tied.map(m => m.c).join('')}` : ''}`);
    const mine = [...G.field().values()].filter(c => c.controller === p.i), l = {}; for (const c of mine.filter(c => c.types.includes('land') && !c.types.includes('creature'))) { const k = c.name + (c.tapped ? ' (tapped)' : ''); (l[k] ||= []).push(c.id); }
    if (Object.keys(l).length) console.log('   lands: ' + Object.entries(l).map(([k, v]) => `${v.length} ${k}`).join(', ')); for (const c of mine) if (!c.types.includes('land') || c.types.includes('creature')) console.log('   ' + line(c));
    if (q?.player === p.i) { if (p.hand.length) console.log('   HAND: ' + p.hand.map(i => `[${i}] ${G.name(i)} ${G.obj(i).def.cost}`).join(' | ')); if (p.graveyard.length) console.log('   graveyard: ' + p.graveyard.map(i => G.name(i)).join(', ')); }
  }
  if (S.zones.stack.length) { console.log('STACK (top first):'); for (const i of [...S.zones.stack].reverse()) { const o = G.obj(i); console.log(`   ${o.kind === 'ability' ? '*' : ''}${G.name(i)} (${S.players[o.controller].name})${o.kind === 'ability' ? ': ' + o.ability.text : ''}${o.targets?.flat().length ? ' -> ' + o.targets.flat().map(k => G.name(k)).join(', ') : ''}${o.cause ? `   [because ${o.cause}]` : ''}`); } }
  if (S.over) return console.log('*** ' + S.over.text); if (!q) return;
  console.log(`\n${S.players[q.player].name}: ${q.title}`);
  if (q.kind === 'priority') q.actions.filter(x => !['mana', 'concede'].includes(x.type)).forEach((x, i) => console.log(`  ${i}. ${x.label}${x.cost ? ' ' + x.cost : ''}${x.manual ? '  (partly by hand)' : ''}   ${x.key}`));
  else if (q.kind === 'pay') q.actions.forEach((x, i) => console.log(`  ${i}. ${x.label}   ${x.key}`));
  else if (q.kind === 'attack') console.log(`  attackers: ${q.attackers.map(o => `[${o.id}] ${o.label}`).join(', ')}; can attack: ${q.defenders.map(o => `${o.key} ${o.label}`).join(', ')}`);
  else if (q.kind === 'block') { console.log(`  attackers: ${q.attackers.map(o => `[${o.id}] ${o.label}`).join(', ')}`); q.blockers.forEach(o => console.log(`  [${o.id}] ${o.label} can block ${o.can.join(', ')}`)); }
  else if (q.kind === 'byHand') console.log('  ' + q.text); else if (q.options) q.options.forEach((o, i) => console.log(`  ${i}. ${o.label}${o.text ? ' - ' + o.text : ''}${o.cause ? ` [${o.cause}]` : ''}`));
  if (q.kind === 'choose') console.log(`  (pick ${q.min === q.max ? q.min : `${q.min} to ${q.max}`}${q.ordered ? ', in order' : ''})`); if (q.kind === 'split') console.log(`  suggestion: ${JSON.stringify(q.suggest)}`);
}
const before = g().s.log.length;
try {
  const q = g().decision, pair = x => { const i = x.indexOf(':'); return [x.slice(0, i), x.slice(i + 1)]; };
  if (cmd === 'do') { const list = q.actions.filter(x => !(q.kind === 'priority' && ['mana', 'concede'].includes(x.type))); s.answer({ do: /^\d+$/.test(a[0]) ? list[+a[0]].key : a[0] }); }
  else if (cmd === 'pick') s.answer({ pick: a[0] === 'none' ? [] : a.map(x => q.options[+x].key) }); else if (cmd === 'n') s.answer({ n: +a[0] });
  else if (cmd === 'attack') s.answer({ attacks: Object.fromEntries(a.map(pair)) }); else if (cmd === 'block') { const b = {}; for (const x of a) { const [k, v] = pair(x); (b[k] ||= []).push(+v); } s.answer({ blocks: b }); }
  else if (cmd === 'split') { const v = Object.fromEntries((q.options || []).map(o => [o.key, 0])); for (const x of a) { const [k, n] = pair(x); v[k] = +n; } s.answer({ split: a.length ? v : q.suggest }); }
  else if (cmd === 'pass') { const n = +a[0] || 1; for (let i = 0; i < n && g().decision?.kind === 'priority'; i++) { s.answer({ do: 'pass' }); runAuto(); } }
  else if (cmd === 'go') { // passes until somebody else puts something on the stack, it's your main phase, or there is a question
    let n = 0; const mine = () => { const d = g().decision; if (!d || d.kind !== 'priority') return true; const st = g().s.zones.stack; if (st.length) return g().obj(st.at(-1)).controller !== d.player; return g().s.active === d.player && ['main1', 'main2'].includes(g().s.step); };
    do { if (g().decision?.kind !== 'priority') break; s.answer({ do: 'pass' }); runAuto(); } while (!mine() && n++ < 200); }
  else if (cmd === 'to') { let n = 0; do { const d = g().decision; if (d?.kind !== 'priority') break; s.answer({ do: 'pass' }); runAuto(); } while (g().s.step !== a[0] && n++ < 200); }
  else if (cmd === 'cancel') s.answer({ cancel: true }); else if (cmd === 'done') s.answer({ done: true }); else if (cmd === 'auto') s.answer({ auto: true }); else if (cmd === 'hand') s.answer({ manual: JSON.parse(a.join(' ')) });
  else if (cmd === 'undo') for (let i = 0; i < (+a[0] || 1); i++) do s.undo(); while (g().record.length && meta.auto.includes(g().decision?.by ?? g().decision?.player)); // back to your own last decision
  if (cmd === 'why') console.log(g().whyNot(q.player, a[0]) || 'That is allowed.');
} catch (e) { console.log('NOT ALLOWED: ' + e.message); }
if (cmd !== 'undo') runAuto(); save();
if (cmd === 'log') console.log(g().s.log.slice(-(+a[0] || 30)).map(l => l.text).join('\n')); else { const n = g().s.log.slice(cmd === 'undo' || cmd === 'show' ? 1e9 : before); if (n.length) console.log(n.map(l => '  · ' + l.text).join('\n') + '\n'); show(); }
