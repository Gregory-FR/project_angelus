import { Session } from './engine/session.js';
import { tell } from './engine/forecast.js';
import { isPlayer, STEP_NAMES } from './engine/game.js';
import { DECKS, readDeck } from './decks.js';
import { esc, pips, face, frame, shape, picture, tryPictures } from './cards.js';
const $ = s => document.querySelector(s), el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
const PHASES = [['untap', 'Untap'], ['upkeep', 'Upkeep'], ['draw', 'Draw'], ['main1', 'Main'], ['beginCombat', 'Combat'], ['attackers', 'Attack'], ['blockers', 'Block'], ['damage', 'Damage'], ['endCombat', 'End combat'], ['main2', 'Main 2'], ['end', 'End']];
$('#phases').innerHTML = PHASES.map(([k, n]) => `<li data-s="${k}">${n}</li>`).join('');

// ---------- card data ----------
let names, wanted = new Map(); const shards = new Map(), cards = new Map();
const json = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error('The card data didn\'t load.'); return r.json(); });
async function loadNames() { if (names) return names; names = new Map(); for (const [n, s] of await json('names.json')) { names.set(n.toLowerCase(), [n, s]); for (const h of n.split(' // ')) if (!names.has(h.toLowerCase())) names.set(h.toLowerCase(), [n, s]); } return names; }
const known = n => names.get(n.toLowerCase())?.[0] || false;
async function loadCards(list) {
  await loadNames(); const need = new Set(list.map(n => names.get(n.toLowerCase())?.[1]).filter(s => s !== undefined && !shards.has(s)));
  await Promise.all([...need].map(async s => { shards.set(s, true); try { for (const c of await json(`cards-${s}.json`)) cards.set(c.n, c); } catch (e) { shards.delete(s); throw e; } }));
}
const find = n => { const c = cards.get(known(n) || n); if (!c) throw new Error(`No card called ${n}.`); return c; };

// ---------- the session ----------
let S = null, ui = { sel: [], blocks: {}, attacks: {}, view: 0, stop: null, from: null }, seenStack = new Set(), auto = new Set(), timer = null;
const G = () => S.game, Q = () => S?.game.decision;
function send(a) {
  hideMenu(); try { S.answer(a); } catch (e) { toast(e.message); return false; }
  ui.sel = []; ui.attacks = {}; ui.blocks = {}; ui.num = null; keep(); next(); return true;
}
const keep = () => { try { localStorage.setItem('angelus-game', saved()); } catch { /* not kept between visits */ } };
const saved = () => JSON.stringify({ ...JSON.parse(S.save()), auto: [...auto] });
const by = (m) => send({ manual: { by: ui.view, ...m } });
/** Nothing to decide? Then don't ask. */
function boring(q) {
  if (q.kind !== 'priority') return false; const s = G().s; if (ui.stop) return true;
  if (ui.always) return false; const real = q.actions.some(a => !['pass', 'concede', 'mana'].includes(a.type));
  if (real && !(s.active !== q.player && !s.zones.stack.length && ['untap', 'upkeep', 'draw'].includes(s.step))) return false;
  return !s.zones.stack.length && !(s.active === q.player && /^main/.test(s.step)) || s.zones.stack.length && !real && G().obj(s.zones.stack.at(-1)).controller === q.player && s.zones.stack.length === 1 && ui.fast;
}
function next() {
  clearTimeout(timer); const q = Q(); if (!q) { ui.stop = null; draw(); return; }
  if (ui.stop) { const s = G().s; if (q.kind !== 'priority' && !auto.has(who(q)) || ui.stop === 'turn' && s.turn !== ui.from || ui.stop === 'stack' && !s.zones.stack.length || ui.stop === 'turn' && s.zones.stack.length && !auto.has(G().obj(s.zones.stack.at(-1)).controller) === false && s.active !== ui.view && s.zones.stack.length > 0) ui.stop = null; }
  if (auto.has(who(q))) { draw(); timer = setTimeout(() => { try { S.auto(); } catch { S.answer({ do: 'pass' }); } keep(); next(); }, q.kind === 'priority' && q.actions.length < 3 ? 60 : ui.speed ?? 450); return; }
  if (boring(q)) { S.answer({ do: 'pass' }); keep(); next(); return; }
  if (!ui.lock) ui.view = who(q); draw();
}

// ---------- drawing ----------
/** Who answers this question: somebody else when they control that player's turn. */
const who = q => q.by ?? q.player;
/** What this side of the table may see of a card: nothing of somebody else's face-down card. */
const shown = o => G().shown(ui.view, o.id);
const optOf = k => { const q = Q(); return q && (q.kind === 'choose' || q.kind === 'split') && !auto.has(who(q)) ? q.options.find(o => String(o.key) === String(k)) : null; };
const canSee = o => o.zone !== 'library' && (o.zone !== 'hand' || G().canLook(ui.view, o.id) && !auto.has(ui.view) || (Q()?.cards || []).includes(o.id));
function cardEl(id, extra = '') {
  const g = G(), o = g.obj(id), q = Q(), mine = q && !auto.has(who(q)), ch = g.ch(id), see = canSee(o) || o.zone === 'battlefield';
  const acts = mine && ['priority', 'pay'].includes(q.kind) ? q.actions.filter(a => a.id === id) : [], cls = ['card', extra];
  if (!see) cls.push('back'); if (o.tapped) cls.push('tap'); if (acts.some(a => a.type !== 'mana' || q.kind === 'pay')) cls.push('act'); if (optOf(id)) cls.push('pick'); if (o.attacking != null || ui.attacks[id]) cls.push('atk');
  if (mine && q.kind === 'attack' && q.attackers.some(a => a.id === id) || mine && q.kind === 'block' && (q.blockers.some(b => b.id === id) || q.attackers.some(a => a.id === id))) cls.push('pick'); if (ui.sel.map(String).includes(String(id)) || ui.blocker === id || ui.blocks[id]) cls.push('on');
  const n = q?.ordered && ui.sel.map(String).indexOf(String(id)), e = el(`<div class="${cls.join(' ')}" data-id="${id}" data-card="${o.cardId}" style="--fr:${frame(ch)}" tabindex="0" role="button" aria-label="${esc(see ? ch.name || 'Face-down card' : 'Hidden card')}">${see ? face(ch, shown(o), o) : '<div class="in"></div>'}${n >= 0 && q?.ordered && n !== false ? `<span class="no">${n + 1}</span>` : ''}</div>`);
  if (o.pos && o.zone === 'battlefield') { e.classList.add('free'); e.style.left = o.pos.x + '%'; e.style.top = o.pos.y + '%'; }
  return e;
}
function row(list) { // same untapped lands and tokens lie in a pile
  const r = el('<div class="row"></div>'), piles = new Map(), g = G();
  for (const c of list) {
    const o = g.obj(c.id), att = [...g.field().values()].filter(x => g.obj(x.id).attachedTo === c.id), plain = !att.length && !o.damage && !Object.values(o.counters).some(Boolean) && o.attacking == null && !ui.attacks[c.id] && !o.blocking?.length && !o.pos && !optOf(c.id), k = plain ? c.name + o.tapped + c.sick + c.power : 'x' + c.id;
    let p = piles.get(k); if (!p) { p = el('<div class="pilegroup"></div>'); piles.set(k, p); r.append(p); }
    if (att.length) { const w = el(`<div class="with" style="margin-top:${16 * att.length}px"></div>`); att.forEach((x, i) => { const e = cardEl(x.id, 'att'); e.style.top = -16 * (i + 1) + 'px'; e.style.zIndex = -i; w.append(e); }); w.append(cardEl(c.id, 'main')); p.append(w); } else p.append(cardEl(c.id));
  }
  return r;
}
function seat(i, me) {
  const g = G(), p = g.s.players[i], q = Q(), mine = [...g.field().values()].filter(c => c.controller === i && !(g.obj(c.id).attachedTo != null && g.field().has(g.obj(c.id).attachedTo)));
  const is = t => c => c.types.includes(t), key = 'p' + i, pick = optOf(key) || q?.kind === 'attack' && ui.sel.length && q.defenders.some(d => d.key === key);
  const e = el(`<section class="seat ${me ? 'me' : 'foe'} ${g.s.active === i ? 'turn' : ''} ${p.lost ? 'lost' : ''}" data-seat="${i}"><div class="plate ${pick ? 'pick can' : ''} ${ui.sel.includes(key) ? 'on' : ''}" data-player="${i}"><button class="life" data-life="${i}" aria-label="${esc(p.name)}: ${p.life} life">${p.life}</button><span class="who">${esc(p.name)} <small>${auto.has(i) ? 'computer' : ''}${p.poison ? ` ${p.poison} poison` : ''}${g.s.monarch === i ? ' monarch' : ''}</small></span><span class="pool">${p.mana.map(m => pips(`{${m}}`)).join('')}${p.tied.length ? `<span title="Only for some things">(${p.tied.map(m => pips(`{${m.c}}`)).join('')})</span>` : ''}</span><span class="piles">${[['library', 'Library'], ['hand', 'Hand'], ['graveyard', 'Graveyard'], ['exile', 'Exile'], ['command', 'Command']].map(([z, n]) => { const k = ['exile', 'command'].includes(z) ? g.s.zones[z].filter(x => g.obj(x).owner === i).length : p[z].length; return me && z === 'hand' || z === 'command' && !k ? '' : `<button class="pile" data-pile="${z}" data-owner="${i}">${n} <b>${k}</b></button>`; }).join('')}</span></div><div class="field" data-zone="battlefield" data-owner="${i}"></div></section>`), f = e.querySelector('.field');
  const free = mine.filter(c => g.obj(c.id).pos), rest = mine.filter(c => !g.obj(c.id).pos), cr = rest.filter(is('creature')), la = rest.filter(c => is('land')(c) && !is('creature')(c)), ot = rest.filter(c => !is('creature')(c) && !is('land')(c));
  if (cr.length) f.append(row(cr)); if (ot.length || la.length) { const r = row(la), t = row(ot); if (la.length && ot.length) r.append(el('<span class="gap"></span>')); r.append(...t.children); f.append(r); } for (const c of free) f.append(cardEl(c.id));
  return e;
}
function draw() {
  const g = G(), s = g.s, q = Q(), old = new Map([...document.querySelectorAll('#table .card, #stack .item')].map(e => [e.dataset.card, e.getBoundingClientRect()]));
  for (const l of $('#phases').children) l.classList.toggle('on', l.dataset.s === s.step || s.step === 'firstDamage' && l.dataset.s === 'damage' || s.step === 'cleanup' && l.dataset.s === 'end');
  const foes = el('<div id="foes"></div>'), n = s.players.length; for (let k = 1; k < n; k++) foes.append(seat((ui.view + k) % n, false));
  const hand = el(`<div id="hand" data-zone="hand" data-owner="${ui.view}" aria-label="Hand"></div>`); for (const id of [...s.players[ui.view].hand, ...(q?.by === ui.view ? s.players[q.player].hand : [])]) hand.append(cardEl(id)); // and the hand of a player whose turn you control
  for (const id of [...s.zones.command, ...s.zones.exile, ...s.players[q?.player ?? ui.view].graveyard]) if (q && who(q) === ui.view && q.kind === 'priority' && q.actions.some(a => a.id === id)) hand.append(cardEl(id));
  $('#table').replaceChildren(foes, seat(ui.view, true), hand);
  rail(); fit(); drawStack(); drawBar(); drawLog(); arrows(); hidePreview();
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches) for (const e of document.querySelectorAll('#table .card')) { const a = old.get(e.dataset.card); if (!a) continue; const b = e.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top; if (Math.abs(x) + Math.abs(y) > 8) e.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' }); }
}
/** Cards get as big as the space allows. */
function fit() { for (const f of document.querySelectorAll('.field')) { let w = innerWidth < 900 ? 84 : 136; f.style.setProperty('--card', w + 'px'); while (w > 40 && f.scrollHeight > f.clientHeight + 1) f.style.setProperty('--card', (w -= 6) + 'px'); } }
const thumb = (def, ch) => { const p = picture(def, 'art_crop'); return `<span class="thumb">${p ? `<img src="${p}" alt="">` : shape(ch?.types)}</span>`; };
/** "You gains" -> "You gain". */
const youSay = t => t.replace(/^(By hand: )?You (\w+)/, (_, h, v) => (h || '') + 'You ' + (v === 'has' ? 'have' : v === 'is' ? 'are' : /(ss|sh|ch|x|o)es$/.test(v) ? v.slice(0, -2) : /ies$/.test(v) ? v.slice(0, -3) + 'y' : v.replace(/s$/, '')));
const tidy = (t, n) => pips(String(t || '').replaceAll('~', n));
function drawStack() {
  const g = G(), s = g.s, st = s.zones.stack, box = $('#stack'); box.hidden = !st.length; $('#stack-n').textContent = `${st.length} ${st.length === 1 ? 'thing' : 'things'}`;
  // the same trigger several times in a row takes one line, with how often
  const like = id => { const o = g.obj(id); return o.kind === 'ability' && !(o.targets || []).flat().length && !optOf(id) ? `${g.name(id)}|${o.controller}|${o.ability.text}|${o.cause && /\b(it|that|them)\b/i.test(o.ability.text.split(',').slice(1).join()) ? o.cause : ''}` : id }, rows = []; for (const id of [...st].reverse()) { const r = rows.at(-1); r && like(r[0]) === like(id) ? r.push(id) : rows.push([id]); }
  $('#stack-items').replaceChildren(...rows.map((row, k) => { const id = row[0], times = row.length > 1 ? `<span class="times">×${row.length}</span>` : '';
    const o = g.obj(id), ch = g.ch(id), ab = o.kind === 'ability', src = ab ? o.srcDef : g.shown(ui.view, id), unknown = o.faceDown ? false : ab ? !(o.effect || o.ability.effect) : o.def.abilities.some(a => a.kind === 'spell' && a.unknown), tg = (o.targets || []).flat();
    const text = ab ? o.ability.text : o.faceDown ? `A 2/2 creature${o.down === 'disguise' ? ' with ward {2}' : ''}${src ? `. It is ${src.name}` : ''}` : o.effect?.modeText?.join(' ') || o.def.abilities.filter(a => a.kind === 'spell').map(a => a.text).join(' ') || [...ch.types].join(' '), pick = optOf(id);
    const does = k && o.trigger ? text.slice(text.indexOf(',') + 1).trim().replace(/^./, c => c.toUpperCase()) : text;
    const e = el(`<li title="${esc(text)}" class="item ${k ? 'slim' : 'next'} ${seenStack.has(id) ? '' : 'new'} ${pick ? 'pick' : ''}" data-id="${id}" data-card="s${id}" style="--fr:${frame(ch)};--who:var(--p${o.controller})" tabindex="0">${thumb(src, ch)}<div><b>${esc(g.name(id))}${o.x !== undefined && !ab ? `, X = ${o.x}` : ''}</b><small>${ab ? (o.trigger ? 'Trigger' : 'Ability') : 'Spell'}, ${esc(s.players[o.controller].name)}${o.extra ? ', additional time' : ''}</small><p>${tidy(does, g.name(id))}</p>${o.cause && !k ? `<small>Because ${esc(o.cause)}</small>` : ''}${tg.length ? `<small>Targets ${esc(tg.map(t => g.name(t)).join(', '))}</small>` : ''}${unknown ? '<small class="hand">You carry this one out by hand</small>' : ''}</div>${times}</li>`); row.forEach(i => seenStack.add(i)); return e;
  }));
  drawAhead();
  const q = Q(); $('#stack-who').textContent = q ? `Waiting for ${s.players[q.player].name === 'You' ? 'you' : s.players[q.player].name}${q.kind === 'priority' ? ' to respond or pass' : ' to choose'}` : '';
}
/** "If nobody responds": what the table looks like once all of this has resolved. Worked out on a copy, a moment after the picture is drawn. */
let aheadFor = '';
function drawAhead() {
  const box = $('#ahead'), g = G(), st = g.s.zones.stack, key = g.record.length + ':' + g.s.log.length; if (!st.length || Q()?.kind === 'pay') { box.hidden = true; aheadFor = ''; return; } if (key === aheadFor) return; aheadFor = key;
  setTimeout(() => { if (aheadFor !== key) return; let f; try { f = S.ahead(); } catch (e) { box.hidden = true; console.error('forecast ' + e.stack); return; } const lines = tell(f), many = f.count > 1 ? `<small>${f.count} things resolve: ${f.steps.map(x => esc(x.name) + (x.times > 1 ? ` <b>×${x.times}</b>` : '')).join(', ')}${f.asked ? '. Every "you may" is a yes' : ''}</small>` : ''; box.innerHTML = `<h3>If nobody responds</h3>${many}<ul>${lines.map(l => `<li class="${l.stop ? 'stop' : ''}"${l.player !== undefined ? ` style="--p:var(--p${l.player})"` : ''}>${esc(l.text)}</li>`).join('') || '<li>Nothing on the table changes</li>'}</ul>`; box.hidden = false; }, 30);
}
function arrows() {
  const g = G(), out = [], mid = r => [r.left + r.width / 2, r.top + r.height / 2], at = k => (isPlayer(k) ? $(`.life[data-life="${k.slice(1)}"]`) : $(`#table [data-id="${k}"], #stack [data-id="${k}"]`))?.getBoundingClientRect();
  const go = (a, b, kind = '') => { if (!a || !b) return; const [x, y] = mid(a), [u, v] = mid(b), c = (x + u) / 2, d = Math.min(y, v) - 40; out.push(`<path class="${kind}" d="M${x} ${y}Q${c} ${d} ${u} ${v}" marker-end="url(#tip${kind})"/>`); if (kind) { const w = kind === 'atk' ? 'attacks' : 'blocks', X = (x + 2 * c + u) / 4, Y = (y + 2 * d + v) / 4; out.push(`<g class="tag ${kind}"><rect x="${X - 30}" y="${Y - 12}" width="60" height="22" rx="4"/><text x="${X}" y="${Y + 4}">${w}</text></g>`); } };
  for (const id of g.s.zones.stack) for (const t of (g.obj(id).targets || []).flat()) { const a = $(`#stack [data-id="${id}"] .thumb`)?.getBoundingClientRect(); go(a, at(t)); }
  for (const c of g.field().values()) for (const a of g.obj(c.id).blocking || []) go(at(c.id), at(a), 'blk'); for (const [b, a] of Object.entries(ui.blocks)) for (const x of [].concat(a)) go(at(b), at(x), 'blk'); if (g.s.players.length > 2) { for (const [a, d] of Object.entries(ui.attacks)) go(at(a), at(d), 'atk'); for (const c of g.field().values()) if (g.obj(c.id).attacking != null) go(at(c.id), at(String(g.obj(c.id).attacking)), 'atk'); }
  $('#arrows g').innerHTML = out.join('');
}
function drawLog() { const g = G(), l = $('#log'); if ($('#side').hidden) return; l.replaceChildren(...g.s.log.slice(-250).map(e => { const t = e.secret !== undefined && G().decider(e.secret) === ui.view && !auto.has(ui.view) ? e.secretText : e.text; const li = el(`<li class="${e.big ? 'big' : e.trigger ? 't' : e.manual ? 'm' : ''}"></li>`); li.innerHTML = tidy(youSay(t), ''); return li; })); l.scrollTop = 1e9; }

// ---------- what is being asked ----------
const btn = (t, f, c = '') => { const b = el(`<button type="button" class="${c}"></button>`); b.innerHTML = pips(t); b.onclick = f; return b; };
function drawBar() {
  const q = Q(), g = G(), a = $('#answers'), pop = $('#pop'); a.replaceChildren(); if (pop.open && pop.dataset.q) { pop.close(); delete pop.dataset.q; }
  if (g.s.over) { $('#ask').textContent = g.s.over.text; a.append(btn('New game', setup)); return; } if (!q) return;
  const name = g.s.players[q.player].name, them = auto.has(who(q)); $('#ask').innerHTML = pips((g.s.players.length - auto.size > 1 || them || q.by !== undefined ? name + ': ' : '') + (them ? 'thinking' : q.title)); if (them) return;
  const cancel = () => q.cancel && a.append(btn('Cancel', () => send({ cancel: true }), 'alt'));
  if (q.kind === 'priority') {
    const st = g.s.zones.stack; if (st.length > 1) a.append(btn('Resolve all', () => { ui.stop = 'stack'; send({ do: 'pass' }); }, 'alt')); if (!st.length) a.append(btn('Pass the turn', () => { ui.stop = 'turn'; ui.from = g.s.turn; send({ do: 'pass' }); }, 'alt'));
    a.append(btn(st.length ? (g.next(q.player) === q.player || g.s.players.length === 1 ? 'Resolve' : 'OK, resolve') : g.s.step === 'main1' && g.s.active === q.player ? 'To combat' : 'Pass', () => send({ do: 'pass' })));
  } else if (q.kind === 'pay') { $('#ask').innerHTML = pips(`${q.title}: ${q.cost}`); cancel(); if (q.auto) a.append(btn('Pay for me', () => send({ auto: true }), 'alt')); if (q.actions.some(x => x.key === 'pay')) a.append(btn('Pay', () => send({ do: 'pay' }))); }
  else if (q.kind === 'choose') choosing(q, a, cancel);
  else if (q.kind === 'number') { const i = el(`<input id="num" type="number" min="${q.min}" max="${q.max}" value="${ui.num ?? (q.what === 'x' ? Math.min(q.max, 98) : q.min)}" aria-label="Number">`), ok = () => send({ n: Math.trunc(+i.value) }); i.onkeydown = e => e.key === 'Enter' && ok(); cancel(); a.append(i, btn('OK', ok)); i.select(); }
  else if (q.kind === 'name') nameBox(q);
  else if (q.kind === 'split') { a.append(btn('Divide', () => splitBox(q))); splitBox(q); }
  else if (q.kind === 'attack') { const all = () => { q.attackers.forEach(o => { ui.attacks[o.id] = q.defenders[0].key; }); draw(); }, n = Object.keys(ui.attacks).length; $('#ask').textContent = n ? (q.defenders.length > 1 ? 'Click an attacker again to change whom it attacks' : `${n} attacking`) : 'Click the creatures that attack'; a.append(btn('All', all, 'alt'), btn(n ? 'Attack' : 'No attack', () => send({ attacks: ui.attacks }))); }
  else if (q.kind === 'block') { const n = Object.keys(ui.blocks).length; $('#ask').textContent = ui.blocker ? `Now click the attacker that ${g.name(ui.blocker)} blocks` : 'Click a blocker, then the attacker it blocks'; a.append(btn('Clear', () => { ui.blocks = {}; ui.blocker = null; draw(); }, 'alt'), btn(n ? 'Block' : 'No blocks', () => { ui.blocker = null; send({ blocks: ui.blocks }); })); }
  else if (q.kind === 'byHand') { $('#ask').innerHTML = `<small>${esc(q.title)}</small><br>${tidy(q.text, g.name(q.source))}`; cancel(); a.append(btn('Done', () => send({ done: true }))); }
}
const onTable = o => o.player !== undefined || o.id !== undefined && ['battlefield', 'stack'].includes(G().obj(o.id)?.zone) || o.id !== undefined && G().obj(o.id)?.zone === 'hand' && G().canLook(ui.view, o.id);
function choosing(q, a, cancel) {
  const g = G(), done = () => send({ pick: ui.sel }), enough = ui.sel.length >= q.min && ui.sel.length <= q.max;
  if (q.what === 'orderTriggers') return triggerBox(q);
  if (q.options.every(o => o.id === undefined && o.player === undefined)) { // plain buttons
    if (q.options.some(o => String(o.label).length > 44) || q.max > 1) return listBox(q, cancel);
    cancel(); if (q.what === 'mulligan') $('#ask').textContent = q.title; a.append(...q.options.map((o, i) => btn(o.label, () => send({ pick: [o.key] }), i ? 'alt' : '')).reverse()); return;
  }
  if (!q.options.every(onTable)) { a.append(btn('Show the cards', () => gridBox(q))); return gridBox(q); }
  cancel(); if (q.max > 1 || q.min === 0) a.append(btn(ui.sel.length ? `Done (${ui.sel.length})` : q.min ? `Pick ${q.min}` : 'None', done)); if (!enough) a.lastChild && q.max > 1 && (a.lastChild.disabled = true);
}
function toggle(k) { const q = Q(); const i = ui.sel.map(String).indexOf(String(k)); if (i >= 0) ui.sel.splice(i, 1); else { if (q.max === 1) ui.sel = []; if (ui.sel.length >= q.max) return; ui.sel.push(k); } }
function openPop(html, side) { const d = $('#pop'), f = d.querySelector('form'); f.innerHTML = html; d.classList.toggle('side', !!side); d.dataset.q = '1'; if (!d.open) d.showModal(); return f; }
const popEnd = () => { const d = $('#pop'); if (d.open) d.close(); };
function triggerBox(q) { // everything that triggered, put in order by clicking
  const g = G(), f = openPop(`<h2>${q.options.length} abilities triggered</h2><p>Click them in the order you want them to happen. Number 1 resolves first.</p><ol class="trigs"></ol><div class="acts"><button type="button" class="any">Any order</button><button type="button" class="again">Start again</button><button type="button" class="main ok" disabled>Put on the stack</button></div>`, true), ol = f.querySelector('ol');
  const kinds = new Map(); for (const o of q.options) { const k = `${o.label}|${o.text}|${/\b(it|its|that|them)\b/i.test(o.text.slice(o.text.indexOf(',') + 1)) ? o.key : ''}`; kinds.set(k, [...(kinds.get(k) || []), o]); } const groups = [...kinds.values()]; // identical ones go together, in one click
  const rank = o => { let n = 0; for (const k of ui.sel) { const x = groups.findIndex(l => l.some(o => o.key === k)); if (x !== rank.last) { n++; rank.last = x; } if (k === o.key) break; } rank.last = -1; return n; };
  const paint = () => { ol.replaceChildren(...groups.map(all => { const o = all[0], on = ui.sel.includes(o.key), ob = g.obj(o.id), ch = (ob ? g.ch(o.id) : null) || g.s.lki[o.id], why = [...new Set(all.map(x => x.cause))], b = el(`<li><button type="button" class="item ${on ? 'on' : ''}" style="--fr:${frame(ch)}"><span class="no">${on ? rank(o) : ''}</span>${thumb(ob?.zone && shown(ob), ch)}<div><b>${esc(o.label)}</b><p>${tidy(o.text, o.label)}</p><small>Because ${esc(why.join(' and '))}${all.length > 1 && why.length === 1 ? `, ${all.length} times` : ''}${o.extra ? ', additional time' : ''}</small></div>${all.length > 1 ? `<span class="times">×${all.length}</span>` : ''}</button></li>`); b.firstChild.onclick = () => { ui.sel = on ? ui.sel.filter(k => !all.some(x => x.key === k)) : [...ui.sel, ...all.map(x => x.key)]; const left = groups.filter(l => !ui.sel.includes(l[0].key)); if (left.length === 1 && !on) ui.sel.push(...left[0].map(x => x.key)); paint(); }; return b; })); f.querySelector('.ok').disabled = ui.sel.length < q.min; };
  f.querySelector('.any').onclick = () => { popEnd(); send({ pick: groups.flat().map(o => o.key) }); }; f.querySelector('.again').onclick = () => { ui.sel = []; paint(); }; f.querySelector('.ok').onclick = () => { popEnd(); send({ pick: ui.sel }); }; paint();
}
function gridBox(q) {
  const g = G(), f = openPop(`<h2>${esc(q.title)}</h2>${q.what === 'search' && q.min === 0 ? '<p>You may also find nothing.</p>' : ''}<div class="grid"></div><div class="acts"></div>`), gr = f.querySelector('.grid'), ac = f.querySelector('.acts');
  const paint = () => {
    const same = new Map(); if (q.what === 'search') for (const o of q.options) if (!o.cast) same.set(o.label, [...(same.get(o.label) || []), o]); // one picture for identical cards
    gr.replaceChildren(...q.options.filter(o => !o.cast && (!same.size || same.get(o.label)[0] === o)).map(o => { const all = same.get(o.label) || [o], picked = all.filter(x => ui.sel.includes(x.key)).length; const n = ui.sel.map(String).indexOf(String(o.key)), ob = o.id !== undefined ? g.obj(o.id) : null, e = el(ob ? `<div class="card pick ${n >= 0 ? 'on' : ''}" style="--fr:${frame(g.ch(o.id))}" tabindex="0" role="button" aria-label="${esc(o.label)}">${face(g.ch(o.id), shown(ob), ob)}${q.ordered && n >= 0 ? `<span class="no">${n + 1}</span>` : ''}${all.length > 1 ? `<span class="times">${picked && q.max > 1 ? picked + ' of ' : '×'}${all.length}</span>` : ''}</div>` : `<button type="button">${esc(o.label)}</button>`); e.onclick = () => { const x = all.find(x => !ui.sel.includes(x.key)); if (picked && (q.max === 1 || !x || ui.sel.length >= q.max)) all.forEach(x => ui.sel.includes(x.key) && toggle(x.key)); else toggle(x.key); paint(); }; e.onkeydown = k => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); e.click(); } }; if (ob) hover(e, () => [g.ch(o.id), shown(ob), ob]); return e; }));
    if (!gr.children.length) gr.innerHTML = '<p>No card fits.</p>';
    ac.replaceChildren(...q.options.filter((o, i, a) => o.cast && a.findIndex(x => x.cast && x.label === o.label) === i).map(o => btn(o.label, () => { popEnd(); send({ pick: [o.key] }); })), ...(q.cancel ? [btn('Cancel', () => { popEnd(); send({ cancel: true }); })] : []), btn(ui.sel.length ? 'Done' : q.min ? `Pick ${q.min === q.max ? q.min : q.min + ' to ' + q.max}` : 'None', () => { const p = ui.sel; popEnd(); send({ pick: p }); }, 'main')); ac.lastChild.disabled = ui.sel.length < q.min;
  }; paint();
}
function listBox(q) { const f = openPop(`<h2>${esc(q.title)}</h2><ol class="trigs"></ol><div class="acts"></div>`), ol = f.querySelector('ol'), ac = f.querySelector('.acts'); const paint = () => { ol.replaceChildren(...q.options.map(o => { const b = el(`<li><button type="button" class="item ${ui.sel.includes(o.key) ? 'on' : ''}"><div><b>${pips(o.label)}</b>${o.text ? `<p>${pips(o.text)}</p>` : ''}</div></button></li>`); b.firstChild.onclick = () => { toggle(o.key); if (q.max === 1) { const p = ui.sel; popEnd(); send({ pick: p }); } else paint(); }; return b; })); ac.replaceChildren(...(q.cancel ? [btn('Cancel', () => { popEnd(); send({ cancel: true }); })] : []), ...(q.max > 1 || !q.min ? [btn('Done', () => { const p = ui.sel; popEnd(); send({ pick: p }); }, 'main')] : [])); }; paint(); }
function nameBox(q) { const f = openPop(`<h2>${esc(q.title)}</h2><p>Type any card name. The list helps with cards you've seen.</p><div id="names"><input id="name" list="seen" autocomplete="off" aria-label="Card name"><datalist id="seen">${q.suggest.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div><p class="bad"></p><div class="acts"><button type="button" class="main">Name it</button></div>`), i = f.querySelector('#name'), ok = () => { const n = i.value.trim(), c = known(n); if (!c) { f.querySelector('.bad').textContent = n ? `I don't know a card called ${n}.` : 'Type a card name.'; return; } popEnd(); send({ name: c.split(' // ').find(h => h.toLowerCase() === n.toLowerCase()) || c.split(' // ')[0] }); }; f.querySelector('.main').onclick = ok; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }; i.focus(); }
function splitBox(q) { const v = q.suggest || Object.fromEntries(q.options.map((o, i) => [o.key, i ? 1 : q.total - q.options.length + 1])), f = openPop(`<h2>${esc(q.title)}</h2><div class="split">${q.options.map(o => `<label>${esc(o.label)}${o.lethal !== undefined ? ` (${o.lethal} is lethal)` : ''}<input id="sp-${o.key}" type="number" min="0" value="${v[o.key] || 0}"></label>`).join('')}</div><div class="acts"><button type="button" class="main">Done</button></div>`); f.querySelector('.main').onclick = () => { const s = Object.fromEntries(q.options.map(o => [o.key, Math.trunc(+f.querySelector(`#sp-${o.key}`).value) || 0])); if (send({ split: s })) popEnd(); }; }

// ---------- pointing, clicking, dragging ----------
let drag = null;
document.addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('dialog,#menu')) return; hideMenuUnless(e);
  const c = e.target.closest('#table .card'), grip = e.target.closest('.grip');
  if (grip && !e.target.closest('button')) { const b = grip.parentElement, r = b.getBoundingClientRect(); drag = { box: b, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top }; return; }
  if (c) { drag = { id: +c.dataset.id, el: c, x: e.clientX, y: e.clientY }; if (e.pointerType === 'touch') drag.hold = setTimeout(() => { if (drag && !drag.on) { const d = drag; drag = null; cardMenu(d.id, d.x, d.y); } }, 480); }
});
document.addEventListener('pointermove', e => {
  if (!drag) return; if (drag.box) { if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return; drag.on = true; drag.box.style.inset = `${Math.max(0, Math.min(innerHeight - 60, e.clientY - drag.dy))}px auto auto ${Math.max(0, Math.min(innerWidth - 80, e.clientX - drag.dx))}px`; arrows(); return; }
  if (!drag.on) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return; clearTimeout(drag.hold); hidePreview(); drag.on = true; const r = drag.el.getBoundingClientRect(); drag.gx = drag.x - r.left; drag.gy = drag.y - r.top; drag.ghost = drag.el.cloneNode(true); drag.ghost.style.cssText += `;position:fixed;z-index:45;pointer-events:none;width:${drag.el.offsetWidth}px;opacity:.92;margin:0;left:0;top:0;transition:none`; document.body.append(drag.ghost); drag.el.style.opacity = .3; }
  drag.ghost.style.translate = `${e.clientX - drag.gx}px ${e.clientY - drag.gy}px`; const z = zoneAt(e); document.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); z?.el.classList.add('drop');
});
const zoneAt = e => { const t = document.elementsFromPoint(e.clientX, e.clientY); for (const x of t) { const p = x.closest('.pile'); if (p) return { el: p, zone: p.dataset.pile, owner: +p.dataset.owner }; const s = x.closest('#stack'); if (s) return { el: s, zone: 'stack' }; const z = x.closest('[data-zone]'); if (z) return { el: z, zone: z.dataset.zone, owner: +z.dataset.owner }; } return null; };
document.addEventListener('pointerup', e => { const d = drag; drag = null; if (!d) return; clearTimeout(d.hold); if (d.box) { if (!d.on && d.box.id === 'stack') { d.box.classList.toggle('small'); arrows(); } return; } if (!d.on) return clickCard(d.id, e); d.ghost.remove(); d.el.style.opacity = ''; document.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); const z = zoneAt(e); if (z) dropCard(d, z, e); });
document.addEventListener('pointercancel', () => { if (drag?.ghost) { drag.ghost.remove(); drag.el.style.opacity = ''; } clearTimeout(drag?.hold); drag = null; });
function dropCard(d, z, e) {
  const g = G(), o = g.obj(d.id), q = Q(); if (!o) return; const r = z.el.getBoundingClientRect(), x = Math.round(Math.max(0, Math.min(94, (e.clientX - d.gx - r.left) / r.width * 100)) * 10) / 10, y = Math.round(Math.max(0, Math.min(80, (e.clientY - d.gy - r.top) / r.height * 100)) * 10) / 10;
  if (z.zone === o.zone && z.zone === 'battlefield' && z.owner === g.ch(o.id).controller) return by({ op: 'place', id: o.id, x, y });
  if (z.zone === o.zone && z.zone !== 'battlefield') return; if (z.zone === o.zone) return by({ op: 'control', id: o.id, player: z.owner });
  const move = () => by({ op: 'move', id: o.id, to: z.zone, ...(z.zone === 'battlefield' ? { controller: z.owner } : {}) });
  if (z.zone === 'battlefield' && ['hand', 'command', 'graveyard', 'exile'].includes(o.zone) || z.zone === 'stack' && o.zone === 'hand') {
    const a = q?.kind === 'priority' && who(q) === ui.view ? q.actions.filter(a => a.id === o.id && ['play', 'cast'].includes(a.type)) : [];
    if (a.length === 1) return send({ do: a[0].key }); if (a.length) return actMenu(a, e.clientX, e.clientY);
    const why = g.whyNot(q?.player ?? ui.view, (o.def.types.includes('land') ? 'play:' : 'cast:') + o.id) || 'Not possible right now.'; return toast(why, 'Move it anyway', move);
  }
  move();
}
function clickCard(id, e) {
  const q = Q(), g = G(); if (!q || auto.has(who(q))) return; const o = optOf(id);
  if (o) { toggle(o.key); if (q.max === 1 && q.min === 1) return send({ pick: ui.sel }); return draw(); }
  if (q.kind === 'attack') { const i = q.defenders.findIndex(d => d.key === ui.attacks[id]); if (q.attackers.some(a => a.id === id)) { if (i + 1 < q.defenders.length) ui.attacks[id] = q.defenders[i + 1].key; else delete ui.attacks[id]; return draw(); } }
  if (q.kind === 'block') { if (q.blockers.some(b => b.id === id)) { if (ui.blocks[id]) { delete ui.blocks[id]; ui.blocker = null; } else ui.blocker = id; return draw(); } if (ui.blocker && q.attackers.some(a => a.id === id)) { const why = g.whyNotBlock(ui.blocker, id); if (why) return toast(why); const most = q.blockers.find(b => b.id === ui.blocker).most; ui.blocks[ui.blocker] = most > 1 ? [...new Set([...(ui.blocks[ui.blocker] || []), id])] : [id]; if (most < 2) ui.blocker = null; return draw(); } }
  const a = ['priority', 'pay'].includes(q.kind) ? q.actions.filter(x => x.id === id) : [];
  if (a.length === 1) return a[0].options ? actMenu(a, e.clientX, e.clientY) : send({ do: a[0].key }); if (a.length) return actMenu(a, e.clientX, e.clientY);
  const c = g.obj(id); if (q.kind === 'priority' && ['hand', 'battlefield'].includes(c?.zone) && c.zone === 'hand' && canSee(c)) toast(g.whyNot(q?.player ?? ui.view, (c.def.types.includes('land') ? 'play:' : 'cast:') + id) || 'Nothing to do with it now.', 'Move it by hand', () => cardMenu(id, e.clientX, e.clientY)); else if (c) cardMenu(id, e.clientX, e.clientY);
}
document.addEventListener('contextmenu', e => { const c = e.target.closest('#table .card, #stack .item'); if (!c) return; e.preventDefault(); clearTimeout(drag?.hold); drag = null; cardMenu(+c.dataset.id, e.clientX, e.clientY); });
document.addEventListener('click', e => {
  const p = e.target.closest('.plate'), pile = e.target.closest('.pile'), life = e.target.closest('.life'), it = e.target.closest('#stack .item'), q = Q(); if (!S) return;
  if (it && optOf(it.dataset.id)) return clickCard(+it.dataset.id, e); if (pile) return pileBox(pile.dataset.pile, +pile.dataset.owner);
  if (p && optOf('p' + p.dataset.player)) { const k = 'p' + p.dataset.player; toggle(k); return q.max === 1 && q.min === 1 ? send({ pick: ui.sel }) : draw(); }
  if (life) playerMenu(+life.dataset.life, e.clientX, e.clientY);
});
document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select') || $('#pop').open) return; const c = document.activeElement?.closest?.('#table .card');
  if (e.key === 'Enter' && c) { const r = c.getBoundingClientRect(); clickCard(+c.dataset.id, { clientX: r.left, clientY: r.bottom }); } else if (e.key === ' ' && Q()?.kind === 'priority' && !auto.has(who(Q()))) { e.preventDefault(); send({ do: 'pass' }); } else if (e.key === 'Escape') { hideMenu(); if (Q()?.cancel) send({ cancel: true }); } else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) $('#b-undo').click();
});
/** A big card beside the pointer. */
const hover = (e, get) => { e.onpointerenter = p => { if (p.pointerType === 'mouse' && !drag?.on) showPreview(e, ...get()); }; e.onpointerleave = hidePreview; };
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || drag?.on || !S) return; const c = e.target.closest('#table .card, #stack .item'); if (!c) { if (!e.target.closest('#pop')) hidePreview(); return; } const o = G().obj(+c.dataset.id); if (!o) return; const src = o.kind === 'ability' ? G().obj(o.source) : o; if (src?.def && (canSee(src) || src.zone === 'battlefield')) showPreview(c, G().ch(src.id), shown(src), src); });
function showPreview(at, ch, def, o) { const p = $('#preview'), r = at.getBoundingClientRect(), extra = o?.zone === 'battlefield' ? [...ch.keywords].join(', ') : ''; (at.closest('dialog') || document.body).append(p); p.innerHTML = `<div class="card" style="--fr:${frame(ch)}">${face(ch, def, o, true)}</div>${extra ? `<div class="extra">Has now: ${esc(extra)}</div>` : ''}`; p.hidden = false; const w = 250, h = p.offsetHeight; p.style.left = (r.right + w + 16 < innerWidth ? r.right + 10 : Math.max(8, r.left - w - 10)) + 'px'; p.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.top - 40)) + 'px'; }
const hidePreview = () => { $('#preview').hidden = true; };

// ---------- menus: everything by hand ----------
function hideMenu() { $('#menu').hidden = true; } const hideMenuUnless = e => { if (!e.target.closest('#menu')) hideMenu(); };
function menuAt(x, y, parts) { const m = $('#menu'); m.replaceChildren(...parts); m.hidden = false; m.style.left = Math.min(x, innerWidth - 280) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px'; }
const head = t => el(`<p>${esc(t)}</p>`), two = (...b) => { const d = el('<div class="two"></div>'); d.append(...b); return d; };
const doBtns = list => list.flatMap(a => a.options ? a.options.map((m, i) => btn(`${esc(a.label.split(':')[0])}: ${m.map(c => `{${c}}`).join('')}`, () => send({ do: a.key, option: i }), 'do')) : [btn(tidyLabel(a), () => send({ do: a.key }), 'do')]);
const tidyLabel = a => a.label.replaceAll('~', 'this') + (a.cost ? ` ${a.cost}` : '');
const actMenu = (a, x, y) => menuAt(x, y, doBtns(a));
function cardMenu(id, x, y) {
  const g = G(), o = g.obj(id), q = Q(); if (!o) return; const acts = q?.kind === 'priority' && who(q) === ui.view ? q.actions.filter(a => a.id === id) : [], b = (t, m) => btn(t, () => by({ id, ...m })), field = o.zone === 'battlefield', to = [['hand', 'Hand'], ['battlefield', 'Battlefield'], ['graveyard', 'Graveyard'], ['exile', 'Exile'], ['library', 'Top of library']].filter(z => z[0] !== o.zone);
  if (o.zone === 'stack') return menuAt(x, y, [head(g.name(id)), btn('Counter it', () => by({ op: 'counterSpell', id })), b('Take it off the stack', { op: 'move', to: 'graveyard' })]);
  menuAt(x, y, [...doBtns(acts), head('By hand'), ...(field ? [two(b(o.tapped ? 'Untap' : 'Tap', { op: o.tapped ? 'untap' : 'tap' }), b('Turn over', { op: 'flip' })), two(b('+1/+1 counter', { op: 'counters', kind: '+1/+1', n: 1 }), b('Remove', { op: 'counters', kind: '+1/+1', n: -1 })), btn('Other counters', () => ask3(id)), ...(g.ch(id).types.includes('creature') ? [b('Can attack now', { op: 'ready' })] : []), btn('Attach to', () => pickOn('Click what it goes on', k => by({ op: 'attach', id, to: k }))), b('Copy as a token', { op: 'copy' }), ...g.s.players.filter(p => p.i !== g.ch(id).controller && !p.lost).map(p => btn(`Give to ${esc(p.name)}`, () => by({ op: 'control', id, player: p.i }))), btn('Put an ability on the stack', () => abilityBox(id))] : []), head('Move to'), ...to.map(([z, n]) => b(n, { op: 'move', to: z, ...(z === 'battlefield' ? { controller: ui.view } : {}) })), b('Bottom of library', { op: 'move', to: 'library', where: 'bottom' }), ...(field && o.pos ? [btn('Back in line', () => { by({ op: 'place', id, x: null, y: null }); })] : [])]);
}
function pickOn(t, f) { hideMenu(); toast(t); const h = e => { const c = e.target.closest('#table .card, .plate'); document.removeEventListener('pointerdown', h, true); if (!c) return; e.stopPropagation(); e.preventDefault(); f(c.dataset.id ? +c.dataset.id : 'p' + c.dataset.player); }; setTimeout(() => document.addEventListener('pointerdown', h, true)); }
function playerMenu(i, x, y) { const p = G().s.players[i], l = n => btn((n > 0 ? '+' : '−') + Math.abs(n), () => by({ op: 'life', player: i, n })); menuAt(x, y, [head(`${p.name}: life`), two(l(-1), l(1)), two(l(-5), l(5)), btn('Draw a card', () => by({ op: 'draw', player: i })), btn('Shuffle the library', () => by({ op: 'shuffle', player: i })), two(btn('Poison +1', () => by({ op: 'counters', id: 'p' + i, kind: 'poison', n: 1 })), btn('−1', () => by({ op: 'counters', id: 'p' + i, kind: 'poison', n: -1 }))), btn('Make a token', () => tokenBox(i)), btn('Add mana', () => form('Add mana', [['mana', 'Mana, such as GGU', '']], v => by({ op: 'mana', player: i, ...v }))), btn(p.payByHand ? 'Tap lands for me' : 'I tap my own lands', () => by({ op: 'payByHand', player: i, on: !p.payByHand })), btn('Put an ability on the stack', () => abilityBox())]); }
function form(title, fields, done, main = 'OK') { hideMenu(); const f = openPop(`<h2>${esc(title)}</h2><div class="split" style="grid-template-columns:1fr">${fields.map(([k, n, v, big]) => `<label style="grid-template-columns:1fr">${esc(n)}${big ? `<textarea id="f-${k}">${esc(v)}</textarea>` : `<input id="f-${k}" value="${esc(v)}">`}</label>`).join('')}</div><div class="acts"><button type="button" class="no">Cancel</button><button type="button" class="main">${esc(main)}</button></div>`); delete $('#pop').dataset.q; f.querySelector('.no').onclick = popEnd; f.querySelector('.main').onclick = () => { const v = Object.fromEntries(fields.map(([k]) => [k, f.querySelector('#f-' + k).value])); popEnd(); done(v); }; f.querySelector('input,textarea')?.focus(); }
const ask3 = id => form('Counters', [['kind', 'Kind', 'charge'], ['n', 'How many (minus takes away)', '1']], v => by({ op: 'counters', id, ...v }));
const tokenBox = i => form('Make a token', [['types', 'Types', 'Creature — Goblin'], ['colors', 'Colours (WUBRG)', 'R'], ['pt', 'Power/toughness', '1/1'], ['text', 'Text', ''], ['n', 'How many', '1']], v => by({ op: 'token', player: i, ...v }), 'Make it');
const abilityBox = id => form('Put an ability on the stack', [['text', 'What it does. If the words are understood, it happens by itself.', 'Draw a card.', true]], v => by({ op: 'ability', source: id, ...v }), 'Put on the stack');
function pileBox(z, owner) {
  const g = G(), p = g.s.players[owner]; let list = ['exile', 'command'].includes(z) ? g.s.zones[z].filter(x => g.obj(x).owner === owner) : [...p[z]]; const secret = z === 'library' || z === 'hand' && (auto.has(ui.view) || !p.hand.every(x => g.canLook(ui.view, x)));
  const show = open => { const f = openPop(`<h2>${esc(p.name)}: ${z}</h2>${open ? '' : `<p>${list.length} cards. Looking here is not something the rules normally allow.</p>`}<div class="grid"></div><div class="acts">${open ? '' : '<button type="button" class="look">Look anyway</button>'}${z === 'library' ? '<button type="button" class="dr">Draw a card</button><button type="button" class="sh">Shuffle</button>' : ''}<button type="button" class="main">Close</button></div>`); delete $('#pop').dataset.q; const gr = f.querySelector('.grid');
    if (open) gr.append(...list.map(id => { const o = g.obj(id), e = el(`<div class="card pick" style="--fr:${frame(g.ch(id))}">${face(g.ch(id), shown(o), o)}</div>`); e.onclick = ev => { popEnd(); cardMenu(id, ev.clientX, ev.clientY); }; hover(e, () => [g.ch(id), shown(o), o]); return e; })); if (open && !list.length) gr.innerHTML = '<p>Empty.</p>';
    f.querySelector('.look')?.addEventListener('click', () => { S.answer({ manual: { op: 'note', by: ui.view, text: `${g.s.players[ui.view].name} looks at ${p.name}'s ${z}.` } }); show(true); }); f.querySelector('.dr')?.addEventListener('click', () => { popEnd(); by({ op: 'draw', player: owner }); }); f.querySelector('.sh')?.addEventListener('click', () => { popEnd(); by({ op: 'shuffle', player: owner }); }); f.querySelector('.main').onclick = popEnd; }; show(!secret);
}
let tt; function toast(t, label, f) { const x = $('#toast'); x.replaceChildren(el(`<span>${pips(t)}</span>`)); if (label) x.append(btn(label, e => { x.hidden = true; f(e); })); ($('#pop').open ? $('#pop') : document.body).append(x); x.hidden = false; clearTimeout(tt); tt = setTimeout(() => { x.hidden = true; }, label ? 7000 : 4500); }

// ---------- starting, saving ----------
$('#b-undo').onclick = () => { if (!S) return; clearTimeout(timer); const r = G().record; let n = 1; if (auto.size) { while (n < r.length) { S.undo(1); const d = Q(); if (d && !auto.has(who(d)) && !boring(d)) break; n++; } } else { S.undo(1); while (G().record.length && Q()?.kind === 'priority' && boring(Q())) S.undo(1); } ui.sel = []; ui.attacks = {}; ui.blocks = {}; ui.stop = null; popEnd(); keep(); if (!ui.lock && Q() && !auto.has(who(Q()))) ui.view = Q().player; draw(); };
const showLog = on => { $('#side').hidden = !on; $('#b-log').setAttribute('aria-expanded', on); if (S) draw(); else rail(); }; $('#b-log').onclick = () => showLog($('#side').hidden); $('#log-close').onclick = () => showLog(false);
$('#b-menu').onclick = e => { const o = S ? [btn('Copy this game', async () => { hideMenu(); try { await navigator.clipboard.writeText(saved()); toast('Copied. Paste it to Claude and it can replay exactly this game.'); } catch { form('Copy this text', [['t', 'The whole game', saved(), true]], () => {}); } }), btn(ui.always ? 'Stop asking at every step' : 'Ask me at every step', () => { ui.always = !ui.always; hideMenu(); next(); })] : []; menuAt(innerWidth - 290, 54, [btn('New game', setup), btn('Open a copied game', () => form('Open a copied game', [['t', 'Paste it here', '', true]], v => openGame(v.t).catch(x => toast(x.message)), 'Open')), ...o]); };
async function openGame(t) { const d = JSON.parse(t); await loadCards(d.setup.players.flatMap(p => [...p.deck, ...p.commanders || []])); S = Session.load(t, find); auto = new Set(d.auto || []); ui = { sel: [], blocks: {}, attacks: {}, view: Q()?.player ?? 0 }; next(); }
async function begin(players, opts = {}) {
  await loadCards(players.flatMap(p => [...p.deck, ...p.commanders])); auto = new Set(players.map((p, i) => p.computer ? i : -1).filter(i => i >= 0));
  S = new Session({ seed: opts.seed ?? crypto.getRandomValues(new Uint32Array(1))[0], format: players.some(p => p.commanders.length) ? 'commander' : 'constructed', first: opts.first, players: players.map(({ name, deck, commanders }) => ({ name, deck, commanders })) }, find);
  ui = { sel: [], blocks: {}, attacks: {}, view: players.findIndex(p => !p.computer) < 0 ? 0 : players.findIndex(p => !p.computer), speed: opts.speed }; seenStack = new Set(); keep(); next();
}
async function setup() {
  hideMenu(); await loadNames(); const D = Object.keys(DECKS), one = i => `<fieldset data-i="${i}"><legend>Player ${i + 1}</legend><label>Name<input id="n${i}" value="${['You', 'Ben', 'Cal', 'Dee'][i]}"></label><label>Deck<select id="d${i}">${D.map((d, k) => `<option ${k === i % D.length ? 'selected' : ''}>${esc(d)}</option>`).join('')}<option value="own">My own list</option></select></label><label>Played by<select id="c${i}"><option value="">A person</option><option value="1" ${i ? 'selected' : ''}>The computer</option></select></label><textarea id="t${i}" hidden placeholder="4 Lightning Bolt&#10;20 Mountain" aria-label="Deck list"></textarea></fieldset>`;
  const f = openPop(`<h2>New game</h2><p>Pick two to four decks. The rules are enforced, and you can always move a card by hand.</p><label style="max-width:160px;margin-bottom:12px">Players<select id="np"><option>2</option><option>3</option><option>4</option></select></label><div class="set"></div><p class="bad"></p><div class="acts">${S ? '<button type="button" class="no">Back</button>' : ''}<button type="button" class="main">Play</button></div>`); delete $('#pop').dataset.q; const box = f.querySelector('.set');
  const fill = () => { const n = +f.querySelector('#np').value; while (box.children.length < n) box.append(el(one(box.children.length))); while (box.children.length > n) box.lastChild.remove(); }; fill(); f.querySelector('#np').onchange = fill; f.onchange = e => { if (/^d\d$/.test(e.target.id)) f.querySelector('#t' + e.target.id[1]).hidden = e.target.value !== 'own'; };
  f.querySelector('.no')?.addEventListener('click', popEnd);
  f.querySelector('.main').onclick = async () => { const bad = []; const ps = [...box.children].map((_, i) => { const k = f.querySelector('#d' + i).value, own = k === 'own', r = readDeck(own ? f.querySelector('#t' + i).value : DECKS[k].list, known); if (r.bad.length) bad.push(`Not found: ${r.bad.slice(0, 5).join(', ')}`); if (r.main.length < 7) bad.push(`Player ${i + 1} needs at least seven cards.`); return { name: f.querySelector('#n' + i).value || `Player ${i + 1}`, deck: r.main, commanders: own ? r.commanders : DECKS[k].commander ? [DECKS[k].commander] : [], computer: !!f.querySelector('#c' + i).value }; }); if (bad.length) { f.querySelector('.bad').textContent = bad.join(' '); return; } popEnd(); await begin(ps).catch(e => toast(e.message)); };
}
function rail() { const r = document.documentElement.style; document.body.classList.toggle('rail', !$('#side').hidden && innerWidth >= 1200); r.setProperty('--top', $('header').offsetHeight + 'px'); r.setProperty('--bar', $('#bar').offsetHeight + 'px'); }
if (innerWidth >= 1200) $('#side').hidden = false; rail();
addEventListener('resize', () => { rail(); if (S) { fit(); arrows(); } }); $('#pop').addEventListener('cancel', e => { if ($('#pop').dataset.q || !S) e.preventDefault(); });
window.angelus = { begin, openGame, get session() { return S; }, send, draw, ui, readDeck, DECKS };
try {
  await loadNames(); await tryPictures('ce711943-c1a1-43a0-8b89-8d169cfb8e06'); let old = null; try { old = localStorage.getItem('angelus-game'); } catch { /* none kept */ }
  if (old && !location.hash) await openGame(old).catch(setup); else if (location.hash !== '#empty') await setup();
} catch (e) { toast(e.message); }
