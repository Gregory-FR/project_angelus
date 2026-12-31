import { Session } from './engine/session.js';
import { tell } from './engine/forecast.js';
import { isPlayer, STEP_NAMES } from './engine/game.js';
import { DECKS, readDeck } from './decks.js';
import { esc, pips, face, frame, shape, icon, picture, tryPictures } from './cards.js';
const $ = s => document.querySelector(s), el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
const PHASES = [['untap', 'Untap'], ['upkeep', 'Upkeep'], ['draw', 'Draw'], ['main1', 'Main'], ['beginCombat', 'Combat', 1], ['attackers', 'Attack'], ['blockers', 'Block'], ['damage', 'Damage'], ['endCombat', 'End combat'], ['main2', 'Main 2', 1], ['end', 'End']];
$('#phases').innerHTML = PHASES.map(([k, n, gap]) => `<li data-s="${k}"${gap ? ' class="sep"' : ''}>${n}</li>`).join('');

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
  if (ui.stop) { const s = G().s; if (q.kind !== 'priority' && !auto.has(asks(q)) || ui.stop === 'turn' && s.turn !== ui.from || ui.stop === 'stack' && !s.zones.stack.length || ui.stop === 'turn' && s.zones.stack.length && !auto.has(G().obj(s.zones.stack.at(-1)).controller) === false && s.active !== ui.view && s.zones.stack.length > 0) ui.stop = null; }
  if (auto.has(asks(q))) { draw(); timer = setTimeout(() => { try { S.auto(); } catch { S.answer({ do: 'pass' }); } keep(); next(); }, q.kind === 'priority' && q.actions.length < 3 ? 60 : ui.speed ?? 450); return; }
  if (boring(q)) { S.answer({ do: 'pass' }); keep(); next(); return; }
  if (!ui.lock) ui.view = asks(q); draw();
}

// ---------- drawing ----------
/** Who answers this question: somebody else when they control that player's turn. */
const asks = q => q.by ?? q.player;
/** What this side of the table may see of a card: nothing of somebody else's face-down card. */
const faceOf = o => G().shown(ui.view, o.id);
const who = i => G().s.players[i].name, whose = i => who(i) === 'You' ? 'Your' : who(i) + "'s", touch = () => matchMedia('(pointer:coarse)').matches;
/** Alike cards lie in one pile. This says which cards each shown card stands for. */
let piles = new Map(), shown = new Map(); const pileOf = id => piles.get(id) || [id];
const ringed = id => { const q = Q(); if (!q || auto.has(asks(q))) return false; if (q.kind === 'attack') return q.attackers.some(a => a.id === id) && !ui.attacks[id]; if (q.kind === 'block') return ui.blocker ? q.blockers.find(b => b.id === ui.blocker)?.can.includes(id) : q.blockers.some(b => b.id === id) && !ui.blocks[id]; return !!optOf(id); };
/** What a card is doing in this fight, in a word or two. */
function doing(id) {
  const g = G(), o = g.obj(id), to = o.attacking ?? ui.attacks[id]; if (o.zone !== 'battlefield') return o.zone === 'command' ? ['Command zone'] : ['graveyard', 'exile'].includes(o.zone) && o.zone !== ui.pile ? [`From ${o.zone}`] : null;
  if (to != null) return [g.s.players.length > 2 || !isPlayer(to) ? '→ ' + g.name(to) : 'Attacks', isPlayer(to) ? `var(--p${to.slice(1)})` : 'var(--hot)'];
  return id === ui.blocker ? ['Blocks which?', 'var(--sel)'] : o.blocking?.length || ui.blocks[id] ? ['Blocks', 'var(--sel)'] : null;
}
const optOf = k => { const q = Q(); return q && (q.kind === 'choose' || q.kind === 'split') && !auto.has(asks(q)) ? q.options.find(o => String(o.key) === String(k)) : null; };
const canSee = o => o.zone !== 'library' && (o.zone !== 'hand' || G().canLook(ui.view, o.id) && !auto.has(ui.view) || (Q()?.cards || []).includes(o.id));
function cardEl(id, extra = '') {
  const g = G(), o = g.obj(id), q = Q(), mine = q && !auto.has(asks(q)), ch = g.ch(id), see = canSee(o) || o.zone === 'battlefield';
  const acts = mine && ['priority', 'pay'].includes(q.kind) ? q.actions.filter(a => a.id === id) : [], cls = ['card', extra], act = see && doing(id), pile = o.zone === 'battlefield' ? pileOf(id) : [id];
  if (!see) cls.push('back'); if (o.tapped) cls.push('tap'); if (acts.some(a => a.type !== 'mana' || q.kind === 'pay')) cls.push('act'); if (optOf(id)) cls.push('pick'); if (o.attacking != null || ui.attacks[id]) cls.push('atk');
  if (ringed(id) && !optOf(id)) cls.push('pick'); if (pile.some(i => ui.sel.map(String).includes(String(i))) || ui.blocker === id) cls.push('on');
  const n = q?.ordered && ui.sel.map(String).indexOf(String(id)), e = el(`<div class="${cls.join(' ')}" data-id="${id}" data-card="${o.cardId}" style="--fr:${frame(ch)}" tabindex="0" role="button" aria-label="${esc(see ? ch.name || 'Face-down card' : 'Hidden card')}">${see ? face(ch, faceOf(o), o) : '<div class="in"></div>'}${n >= 0 && q?.ordered && n !== false ? `<span class="no">${n + 1}</span>` : ''}${act ? `<span class="now"${act[1] ? ` style="--b:${act[1]}"` : ''}>${esc(act[0])}</span>` : ''}</div>`); shown.set(id, e);
  if (o.pos && o.zone === 'battlefield') { e.classList.add('free'); e.style.left = o.pos.x + '%'; e.style.top = o.pos.y + '%'; }
  return e;
}
function pileEl(ids, top) { const g = G(), n = ids.filter(i => ui.sel.map(String).includes(String(i))).length, p = el(`<div class="pilegroup many ${g.obj(ids[0]).tapped ? 'tapped' : ''}" style="--fr:${frame(g.ch(ids[0]))}"></div>`); ids.forEach(i => { piles.set(i, ids); shown.set(i, top); }); top.classList.toggle('on', n > 0); p.append(top, el(`<span class="times">${n && Q().max > 1 ? `${n} of ` : '×'}${ids.length}</span>`)); return p; }
function row(list, back) { // cards that are alike in every way lie in a pile, with a number
  const g = G(), q = Q(), r = el(`<div class="row ${back ? 'back' : ''}"></div>`), groups = new Map(), names = new Map(), fought = new Set([...g.field().values()].flatMap(c => g.obj(c.id).blocking || []).concat(...Object.values(ui.blocks)));
  for (const c of list) {
    const o = g.obj(c.id), att = [...g.field().values()].filter(x => g.obj(x.id).attachedTo === c.id), alone = att.length || o.blocking?.length || ui.blocks[c.id] || ui.blocker === c.id || fought.has(c.id) || q?.ordered && optOf(c.id);
    const k = alone ? 'x' + c.id : [c.name, o.def?.text, !!o.tapped, !!c.sick, c.power, c.toughness, JSON.stringify(o.counters), o.damage || 0, o.attacking ?? ui.attacks[c.id], ringed(c.id), c.colors.join(''), [...c.keywords].sort()].join('|');
    if (!names.has(c.name)) names.set(c.name, names.size); if (!groups.has(k)) groups.set(k, { ids: [], att, at: names.get(c.name) }); groups.get(k).ids.push(c.id);
  }
  for (const { ids, att } of [...groups.values()].sort((a, b) => a.at - b.at)) {
    const id = ids[0]; if (ids.length > 1) { piles.set(id, ids); r.append(pileEl(ids, cardEl(id))); continue; } const p = el('<div class="pilegroup"></div>');
    if (att.length) { const up = `max(17px,calc(var(--card)*.16))`, w = el(`<div class="with" style="margin-top:calc(${up}*${att.length})"></div>`); att.forEach((x, i) => { const e = cardEl(x.id, 'att'); e.style.top = `calc(${up}*${-(i + 1)})`; e.style.zIndex = 4 - i; w.append(e); }); w.append(cardEl(id, 'host')); p.append(w); } else p.append(cardEl(id));
    r.append(p);
  }
  return r;
}
/** Damage on its way to each player: what unblocked attackers will deal. */
function coming() { const g = G(), m = {}; if (!['attackers', 'blockers', 'firstDamage'].includes(g.s.step)) return m; const stopped = new Set([...g.field().values()].flatMap(c => g.obj(c.id).blocking || []).concat(...Object.values(ui.blocks))); for (const c of g.field().values()) { const to = g.obj(c.id).attacking ?? ui.attacks[c.id]; if (isPlayer(to) && !stopped.has(c.id) && !g.s.combat?.blocked?.[c.id]) m[to] = (m[to] || 0) + Math.max(0, c.power) * (c.keywords.has('double strike') && g.s.step !== 'firstDamage' ? 2 : 1); } return m; }
let flash = {}; // life that just changed floats beside the total for a moment
const ZONES = [['library', 'Library'], ['hand', 'Hand'], ['graveyard', 'Graveyard'], ['exile', 'Exile'], ['command', 'Command']];
function seat(i, me, due) {
  const g = G(), p = g.s.players[i], q = Q(), mine = [...g.field().values()].filter(c => c.controller === i && !(g.obj(c.id).attachedTo != null && g.field().has(g.obj(c.id).attachedTo))), is = t => c => c.types.includes(t), key = 'p' + i, pick = optOf(key), hit = due[key], f0 = flash[i], old = f0 && performance.now() - f0.at;
  const facts = [p.lost ? 'Out of the game' : g.s.active === i ? `<b>${me && who(i) === 'You' ? 'Your turn' : 'Their turn'}</b>` : '', !p.lost && auto.has(i) ? q?.player === i && g.s.active !== i ? 'thinking' : 'computer' : '', p.poison ? `${p.poison} poison` : '', p.energy ? `${p.energy} energy` : '', g.s.monarch === i ? 'monarch' : '', ...Object.entries(p.cmdDamage || {}).filter(e => e[1]).map(([k, n]) => `${n} from ${esc(Object.values(g.s.objs).find(o => o.cardId === +k)?.def?.name || 'a commander')}`)].filter(Boolean);
  const count = z => ['exile', 'command'].includes(z) ? g.s.zones[z].filter(x => g.obj(x).owner === i).length : p[z].length;
  const e = el(`<section class="seat ${me ? 'me' : 'foe'} ${g.s.active === i ? 'turn' : ''} ${p.lost ? 'lost' : ''}" style="--who:var(--p${i})" data-seat="${i}"><div class="plate ${pick ? 'pick can' : ''} ${ui.sel.includes(key) ? 'on' : ''}" data-player="${i}"><button class="life ${p.life <= 5 ? 'low' : ''}" data-life="${i}" title="Change life, draw, make a token" aria-label="${esc(p.name)}: ${p.life} life">${p.life}${f0 && old < 2400 ? `<i class="${f0.n < 0 ? 'minus' : ''}" style="animation-delay:${-Math.round(old)}ms">${f0.n < 0 ? '−' : '+'}${Math.abs(f0.n)}</i>` : ''}</button><span class="who">${esc(p.name)}<small>${hit ? `<span class="due">${hit} coming${hit >= p.life ? ': lethal' : ''}</span>` : facts.join(' · ') || '&nbsp;'}</small></span><span class="pool">${p.mana.map(m => pips(`{${m}}`)).join('')}${p.tied.length ? `<span title="Only for some things">(${p.tied.map(m => pips(`{${m.c}}`)).join('')})</span>` : ''}</span><span class="piles">${ZONES.map(([z, n]) => { const k = count(z); return me && z === 'hand' || z === 'command' && !k ? '' : `<button class="pile ${k ? '' : 'none'}" data-pile="${z}" data-owner="${i}" title="${n}" aria-label="${n}: ${k}">${icon(z)}<span>${n}</span><b>${k}</b></button>`; }).join('')}</span></div><div class="field" data-zone="battlefield" data-owner="${i}"></div></section>`), f = e.querySelector('.field');
  const free = mine.filter(c => g.obj(c.id).pos), rest = mine.filter(c => !g.obj(c.id).pos), la = rest.filter(c => is('land')(c) && !is('creature')(c)), ot = rest.filter(c => !is('creature')(c) && !is('land')(c)), back = row(la, true); if (la.length && ot.length) back.append(el('<span class="gap"></span>')); back.append(...row(ot, true).children);
  const front = row(rest.filter(is('creature'))); f.append(...(me ? [front, back] : [back, front])); // creatures meet in the middle
  for (const c of free) f.append(cardEl(c.id)); return e;
}
const inHand = ids => { const g = G(), rank = id => { const d = g.obj(id).def, c = g.ch(id); return [d.types.includes('land') ? 0 : 1, c?.mv ?? 0, d.name]; }; return [...ids].sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]) || a - b; }); };
function draw() {
  const g = G(), s = g.s, q = Q(), old = new Map([...document.querySelectorAll('#table .card, #stack .item')].map(e => [e.dataset.card, e.getBoundingClientRect()]));
  piles = new Map(); shown = new Map(); s.players.forEach((p, i) => { const f = flash[i] ||= { life: p.life, n: 0, at: -1e9 }; if (f.life !== p.life) { const t = performance.now(), going = t - f.at < 1800; Object.assign(f, { n: (going ? f.n : 0) + p.life - f.life, at: going ? t - 300 : t, life: p.life }); } });
  const step = s.step === 'firstDamage' ? 'damage' : s.step === 'cleanup' ? 'end' : s.step, at = PHASES.findIndex(x => x[0] === step), top = $('header').style; [...$('#phases').children].forEach((l, k) => { l.classList.toggle('on', k === at); l.classList.toggle('past', k < at); });
  top.setProperty('--who', `var(--p${s.active})`); $('#turn').innerHTML = s.turn ? `${esc(whose(s.active))} turn <small>Turn ${s.turn}</small>` : 'Opening hands';
  const foes = el('<div id="foes"></div>'), n = s.players.length, due = coming(); for (let k = 1; k < n; k++) foes.append(seat((ui.view + k) % n, false, due));
  const scroll = $('#foes')?.scrollLeft || 0, hand = el(`<div id="hand" data-zone="hand" data-owner="${ui.view}" aria-label="Hand"></div>`); const lands = new Map(); for (const id of [...inHand(s.players[ui.view].hand), ...(q?.by === ui.view ? s.players[q.player].hand : [])]) { const d = g.obj(id).def, k = d.types.includes('land') && !(q?.ordered && optOf(id)) && canSee(g.obj(id)) ? d.name : id; lands.set(k, [...lands.get(k) || [], id]); } for (const ids of lands.values()) hand.append(ids.length > 1 ? pileEl(ids, cardEl(ids[0])) : cardEl(ids[0]));
  for (const id of [...s.zones.command, ...s.zones.exile, ...s.players[q?.player ?? ui.view].graveyard]) if (q && asks(q) === ui.view && q.kind === 'priority' && q.actions.some(a => a.id === id)) hand.append(cardEl(id));
  // On a phone only one of the others fits: a row of names with life totals says who else there is, who has something to pick, and who is being attacked.
  const tabs = el('<nav id="tabs" aria-label="The other players"></nav>'), hit = i => [...g.field().values()].filter(c => g.obj(c.id)?.attacking === 'p' + i || ui.attacks[c.id] === 'p' + i).length, near = () => { const m = foes.scrollLeft + foes.clientWidth / 2; [...foes.children].forEach((x, k) => tabs.children[k]?.classList.toggle('on', x.offsetLeft - foes.offsetLeft <= m && x.offsetLeft - foes.offsetLeft + x.offsetWidth > m)); };
  if (n > 2) for (const f of foes.children) { const i = +f.dataset.seat, p = s.players[i], b = btn('', () => foes.scrollTo({ left: f.offsetLeft - foes.offsetLeft, behavior: 'smooth' })); b.innerHTML = `<b>${p.life}</b> ${esc(p.name)}${hit(i) ? `<em>⚔ ${hit(i)}</em>` : ''}`; b.style.setProperty('--who', `var(--p${i})`); b.classList.toggle('lost', p.lost); b.classList.toggle('turn', s.active === i); b.classList.toggle('can', !!f.querySelector('.pick')); tabs.append(b); }
  document.body.classList.toggle('many', n > 2);
  $('#table').replaceChildren(...(n > 2 ? [tabs] : []), foes, seat(ui.view, true, due), hand); foes.scrollLeft = scroll; foes.onscroll = near; near();
  drawBar(); rail(); fit(); drawStack(); drawLog(); arrows(); hidePreview();
  if (!matchMedia('(prefers-reduced-motion:reduce)').matches) for (const e of document.querySelectorAll('#table .card')) { const a = old.get(e.dataset.card); if (!a) continue; const b = e.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top; if (Math.abs(x) + Math.abs(y) > 8) e.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' }); }
}
/** Cards get as big as the space allows: whole cards if they can be read, otherwise tiles. */
function fit() {
  const small = innerWidth < 900, sizes = [...(small ? [] : [152, 144, 136, 128, 120, 112].map(w => [w, false])), ...Array.from({ length: 22 }, (_, k) => [(small ? 104 : 126) - k * 4, true])];
  for (const f of document.querySelectorAll('.field')) for (const [w, tiles] of sizes) { f.style.setProperty('--c', w + 'px'); f.classList.toggle('tiles', tiles); if (w < 44 || f.scrollHeight <= f.clientHeight + 1 && f.scrollWidth <= f.clientWidth + 1) break; }
  const h = $('#hand'), n = h?.children.length; if (n > 1) { const w = h.firstChild.offsetWidth, room = h.clientWidth - 30 - n * w; h.style.setProperty('--lap', Math.max(-w * .75, Math.min(9, room / (n - 1))) + 'px'); }
}
const thumb = (def, ch) => { const p = picture(def, 'art_crop'); return `<span class="thumb">${p ? `<img src="${p}" alt="">` : shape(ch?.types)}</span>`; };
/** "You gains" -> "You gain". */
const youSay = t => t.replace(/^(By hand: )?You (\w+)/, (_, h, v) => (h || '') + 'You ' + (v === 'has' ? 'have' : v === 'is' ? 'are' : /(ss|sh|ch|x|o)es$/.test(v) ? v.slice(0, -2) : /ies$/.test(v) ? v.slice(0, -3) + 'y' : v.replace(/s$/, '')));
const tidy = (t, n) => pips(String(t || '').replaceAll('~', n));
function drawStack() {
  const g = G(), s = g.s, st = s.zones.stack, box = $('#stack'); box.hidden = !st.length; $('#stack-n').textContent = `${st.length} ${st.length === 1 ? 'thing' : 'things'}`;
  // the same trigger several times in a row takes one line, with how often
  const like = id => { const o = g.obj(id); return o.kind === 'ability' && !(o.targets || []).flat().length && !optOf(id) ? `${g.name(id)}|${o.controller}|${o.ability.text}|${o.cause && /\b(it|that|them)\b/i.test(o.ability.text.split(',').slice(1).join()) ? o.cause : ''}` : id }, rows = []; for (const id of [...st].reverse()) { const r = rows.at(-1); r && like(r[0]) === like(id) ? r.push(id) : rows.push([id]); }
  const line = (row, k) => { const id = row[0], times = row.length > 1 ? `<span class="times">×${row.length}</span>` : '';
    const o = g.obj(id), ch = g.ch(id), ab = o.kind === 'ability', src = ab ? o.srcDef : g.shown(ui.view, id), unknown = o.faceDown ? false : ab ? !(o.effect || o.ability.effect) : o.def.abilities.some(a => a.kind === 'spell' && a.unknown), tg = (o.targets || []).flat();
    const text = ab ? o.ability.text : o.faceDown ? `A 2/2 creature${o.down === 'disguise' ? ' with ward {2}' : ''}${src ? `. It is ${src.name}` : ''}` : o.effect?.modeText?.join(' ') || o.def.abilities.filter(a => a.kind === 'spell').map(a => a.text).join(' ') || [...ch.types].join(' '), pick = optOf(id);
    const does = k && o.trigger ? text.slice(text.indexOf(',') + 1).trim().replace(/^./, c => c.toUpperCase()) : text;
    const e = el(`<li title="${esc(text.replaceAll('~', g.name(id)))}" class="item ${k ? 'slim' : 'next'} ${seenStack.has(id) ? '' : 'new'} ${pick ? 'pick' : ''}" data-id="${id}" data-card="s${id}" style="--fr:${frame(ch)};--who:var(--p${o.controller})" tabindex="0">${thumb(src, ch)}<div><b>${esc(g.name(id))}${o.x !== undefined && !ab ? `, X = ${o.x}` : ''}</b><small>${ab ? (o.trigger ? 'Trigger' : 'Ability') : 'Spell'}, ${esc(s.players[o.controller].name)}${o.extra ? ', additional time' : ''}</small><p>${tidy(does, g.name(id))}</p>${o.cause && !k ? `<small>Because ${esc(o.cause)}</small>` : ''}${tg.length ? `<small>Targets ${esc(tg.map(t => g.name(t)).join(', '))}</small>` : ''}${unknown ? '<small class="hand">You carry this one out by hand</small>' : ''}</div>${times}</li>`); row.forEach(i => { seenStack.add(i); shown.set(i, e); }); return e; };
  // a run that repeats (Warden, Attendant, Warden, Attendant) is shown once, with how often
  const kinds = rows.map(r => like(r[0]) + '#' + r.length), lines = []; for (let i = 0; i < rows.length;) {
    let best = null; for (let p = 2; p <= 5; p++) { let n = 1; while (i + (n + 1) * p <= rows.length && kinds.slice(i, i + p).every((x, j) => x === kinds[i + n * p + j])) n++; if (n > 1 && (!best || n * p > best.n * best.p)) best = { n, p }; }
    if (!best) { lines.push(line(rows[i], i)); i++; continue; } const e = el(`<li class="round"><ol></ol><span class="times">×${best.n}<small>in turn</small></span></li>`); e.firstChild.append(...rows.slice(i, i + best.p).map((r, j) => line(r, i + j))); rows.slice(i, i + best.n * best.p).flat().forEach(k => seenStack.add(k)); lines.push(e); i += best.n * best.p;
  }
  $('#stack-items').replaceChildren(...lines);
  drawAhead();
  const q = Q(); $('#stack').classList.toggle('aside', q?.kind === 'attack' || q?.kind === 'block' || q?.kind === 'choose' && q.options.some(o => o.id !== undefined && g.obj(o.id)?.zone === 'battlefield')); $('#stack-who').textContent = q ? `Waiting for ${who(q.player) === 'You' ? 'you' : who(q.player)}${q.kind === 'priority' ? ' to respond or pass' : ' to choose'}` : '';
}
/** "If nobody responds": what the table looks like once all of this has resolved. Worked out on a copy, a moment after the picture is drawn. */
let aheadFor = '';
function drawAhead() {
  const box = $('#ahead'), g = G(), st = g.s.zones.stack, key = g.record.length + ':' + g.s.log.length; if (!st.length || Q()?.kind !== 'priority') { box.hidden = true; aheadFor = ''; return; } if (key === aheadFor) return; aheadFor = key;
  setTimeout(() => { if (aheadFor !== key) return; let f; try { f = S.ahead(); } catch (e) { box.hidden = true; console.error('forecast ' + e.stack); return; } const lines = tell(f), many = f.count > 1 ? `<small>${f.count} things resolve: ${f.steps.map(x => esc(x.name) + (x.times > 1 ? ` <b>×${x.times}</b>` : '')).join(', ')}${f.asked ? '. Every "you may" is a yes' : ''}</small>` : ''; box.innerHTML = `<h3>If nobody responds</h3>${many}<ul>${lines.map(l => `<li class="${l.stop ? 'stop' : ''}"${l.player !== undefined ? ` style="--p:var(--p${l.player})"` : ''}>${esc(youSay(l.text))}</li>`).join('') || '<li>Nothing on the table changes</li>'}</ul>`; box.hidden = false; }, 30);
}
function arrows() {
  const g = G(), out = [], mid = r => [r.left + r.width / 2, r.top + r.height / 2], at = k => (isPlayer(k) ? $(`.life[data-life="${k.slice(1)}"]`) : shown.get(+k))?.getBoundingClientRect(), seen = new Set();
  const go = (a, b, kind = '') => { if (!a || !b) return; let [x, y] = mid(a), [u, v] = mid(b); if (kind === 'atk') { const up = y > v; y = up ? a.top : a.bottom; v = up ? b.bottom + 8 : b.top - 4; } if (kind === 'blk') { const up = y > v; y = up ? a.top + 6 : a.bottom - 6; v = up ? b.bottom - 14 : b.top + 14; } const c = (x + u) / 2, d = Math.min(y, v) - (Math.abs(y - v) < 90 ? 60 : 0), key = [x, y, u, v].map(Math.round).join(); if (seen.has(key)) return; seen.add(key); out.push(`<path class="${kind}" d="M${x} ${y}Q${c} ${d} ${u} ${v}" marker-end="url(#tip${kind})"/>`); };
  for (const id of g.s.zones.stack) for (const t of (g.obj(id).targets || []).flat()) { const a = $(`#stack [data-id="${id}"] .thumb`)?.getBoundingClientRect(); go(a, at(t)); }
  for (const c of g.field().values()) for (const a of g.obj(c.id).blocking || []) go(at(c.id), at(a), 'blk'); for (const [b, a] of Object.entries(ui.blocks)) for (const x of [].concat(a)) go(at(b), at(x), 'blk'); if (g.s.players.length > 2) { for (const [a, d] of Object.entries(ui.attacks)) go(at(a), at(d), 'atk'); for (const c of g.field().values()) if (g.obj(c.id).attacking != null && g.obj(c.id).attacking !== 'p' + ui.view) go(at(c.id), at(String(g.obj(c.id).attacking)), 'atk'); }
  $('#arrows g').innerHTML = out.join('');
}
function drawLog() { const g = G(), l = $('#log'); if ($('#side').hidden) return; l.replaceChildren(...g.s.log.slice(-250).map(e => { const t = e.secret !== undefined && G().decider(e.secret) === ui.view && !auto.has(ui.view) ? e.secretText : e.text; const i = e.player ?? (e.manual ? -1 : g.s.players.findIndex(p => t.startsWith(p.name + ' '))), li = el(`<li class="${e.big ? 'big' : e.trigger ? 't' : e.manual ? 'm' : ''}"${i >= 0 ? ` style="--who:var(--p${i})"` : ''}></li>`); li.innerHTML = tidy(youSay(t), ''); return li; })); l.scrollTop = 1e9; }

// ---------- what is being asked ----------
const btn = (t, f, c = '', key) => { const b = el(`<button type="button" class="${c}"></button>`); b.innerHTML = pips(t) + (key ? `<kbd>${key}</kbd>` : ''); if (key) b.dataset.key = key; b.onclick = f; return b; };
/** What the big line says when a player may act. */
const mayAct = q => { const s = G().s, st = s.zones.stack; if (st.length) return `Respond to ${G().name(st.at(-1))}, or let it happen`; const can = q.actions.some(a => !['pass', 'concede', 'mana'].includes(a.type)); return s.active === q.player && /^main/.test(s.step) ? (can ? 'Play something, or go on' : 'Nothing left to play. Go on?') : can ? 'You may act now, or pass' : 'Pass to go on'; };
function drawBar() {
  const q = Q(), g = G(), s = g.s, a = $('#answers'), pop = $('#pop'), bar = $('#bar'), ask = $('#ask'); a.replaceChildren(); if (pop.open && pop.dataset.q) { pop.close(); delete pop.dataset.q; }
  bar.className = ''; const say = (t, html) => { ask.innerHTML = `<small>${where}</small>${html ? t : esc(t)}`; };
  let where = `<b>${esc(whose(s.active))} turn</b> · ${STEP_NAMES[s.step] || ''}`;
  if (s.over) { where = `Turn ${s.turn}`; say(youSay(s.over.text)); a.append(btn('New game', setup)); if (ui.ended !== s.over.text) { ui.ended = s.over.text; endBox(); } return; } ui.ended = null; if (!q) return;
  const name = who(q.player), them = auto.has(asks(q)), several = s.players.length - auto.size > 1 || q.by !== undefined; if (them) return say(`${name} is thinking…`); if (several) where = `<b>${esc(name)}</b>, it's up to you · ${where.replace(/<\/?b>/g, '')}`;
  bar.className = 'mine ' + (q.kind === 'priority' && s.zones.stack.length ? 'choose' : ['choose', 'split', 'number', 'name'].includes(q.kind) ? 'choose' : q.kind); say(pips(q.title), true);
  const cancel = () => q.cancel && a.append(btn('Cancel', () => send({ cancel: true }), 'alt', 'Esc'));
  if (q.kind === 'priority') {
    const st = s.zones.stack, mine = s.active === q.player; say(mayAct(q)); if (st.length > 1) a.append(btn(`Resolve all ${st.length}`, () => { ui.stop = 'stack'; send({ do: 'pass' }); }, 'alt', 'R')); if (!st.length) a.append(btn(mine ? 'End turn' : 'Skip to next turn', () => { ui.stop = 'turn'; ui.from = s.turn; send({ do: 'pass' }); }, 'alt', 'E'));
    a.append(btn(st.length ? 'Resolve' : s.step === 'main1' && mine ? 'To combat' : s.step === 'main2' && mine ? 'To end step' : 'Pass', () => send({ do: 'pass' }), '', 'Space'));
  } else if (q.kind === 'pay') { say(pips(`${q.title}: ${q.cost}`), true); cancel(); if (q.actions.some(x => x.key === 'pay')) { if (q.auto) a.append(btn('Pay for me', () => send({ auto: true }), 'alt')); a.append(btn('Pay', () => send({ do: 'pay' }), '', 'Space')); } else if (q.auto) a.append(btn('Pay for me', () => send({ auto: true }), '', 'Space')); }
  else if (q.kind === 'choose') choosing(q, a, cancel);
  else if (q.kind === 'number') { const i = el(`<input id="num" type="number" min="${q.min}" max="${q.max}" value="${ui.num ?? (q.what === 'x' ? Math.min(q.max, 98) : q.min)}" aria-label="Number">`), ok = () => send({ n: Math.trunc(+i.value) }); i.onkeydown = e => e.key === 'Enter' && ok(); cancel(); a.append(i, btn('OK', ok)); i.select(); }
  else if (q.kind === 'name') nameBox(q);
  else if (q.kind === 'split') { a.append(btn('Divide', () => splitBox(q))); splitBox(q); }
  else if (q.kind === 'attack') {
    const n = Object.keys(ui.attacks).length, all = k => { q.attackers.forEach(o => { ui.attacks[o.id] = k; }); draw(); }; say(n ? `${n} ${n === 1 ? 'creature attacks' : 'creatures attack'}${q.defenders.length > 1 ? '. Click one again to change its target' : ''}` : 'Click the creatures that should attack');
    if (n) a.append(btn('Clear', () => { ui.attacks = {}; draw(); }, 'alt', 'Esc')); if (q.defenders.length < 2) a.append(btn('All attack', () => all(q.defenders[0].key), 'alt', 'A')); else a.append(btn('All attack…', e => menuAt(e.clientX, e.clientY, [head('Everything attacks'), ...q.defenders.map(d => btn(esc(d.label), () => { hideMenu(); all(d.key); }))]), 'alt', 'A')); a.append(btn(n ? 'Attack' : 'No attack', () => send({ attacks: ui.attacks }), '', 'Space'));
  } else if (q.kind === 'block') { const n = Object.keys(ui.blocks).length; say(ui.blocker ? `Click the attacker that ${g.name(ui.blocker)} should block` : n ? `${n} ${n === 1 ? 'creature blocks' : 'creatures block'}` : 'Click a creature that should block'); if (n || ui.blocker) a.append(btn('Clear', () => { ui.blocks = {}; ui.blocker = null; draw(); }, 'alt', 'Esc')); a.append(btn(n ? 'Block' : 'No blocks', () => { ui.blocker = null; send({ blocks: ui.blocks }); }, '', 'Space')); }
  else if (q.kind === 'byHand') { where = esc(q.title); say(tidy(q.text, g.name(q.source)), true); cancel(); a.append(btn('Done', () => send({ done: true }), '', 'Space')); }
}
function endBox() { const g = G(), s = g.s, w = s.over.winner, f = openPop(`<h2>${esc(youSay(s.over.text))}</h2><p>After ${s.turn} ${s.turn === 1 ? 'turn' : 'turns'}.</p><div class="ends">${s.players.map((p, i) => [p, i]).sort((a, b) => (b[1] === w) - (a[1] === w)).map(([p, i]) => { const why = s.log.findLast(l => l.text.startsWith(`${p.name} loses the game`))?.text.split(': ')[1]; return `<div class="${i === w ? 'won' : ''}" style="--who:var(--p${i})"><b>${p.life}</b><span>${esc(p.name)}</span><small>${i === w ? 'Winner' : esc((why || 'lost').replace(/^has 0 or less life\.?$/, 'out of life').replace(/\.$/, ''))}</small></div>`; }).join('')}</div><div class="acts"><button type="button" class="back left">Undo</button><button type="button" class="look">Look at the table</button><button type="button" class="main">New game</button></div>`); delete $('#pop').dataset.q; f.querySelector('.look').onclick = popEnd; f.querySelector('.back').onclick = () => { popEnd(); $('#b-undo').click(); }; f.querySelector('.main').onclick = () => { popEnd(); setup(); }; }
const onTable = o => o.player !== undefined || o.id !== undefined && ['battlefield', 'stack'].includes(G().obj(o.id)?.zone) || o.id !== undefined && G().obj(o.id)?.zone === 'hand' && G().canLook(ui.view, o.id);
function choosing(q, a, cancel) {
  const g = G(), done = () => send({ pick: ui.sel }), enough = ui.sel.length >= q.min && ui.sel.length <= q.max;
  if (q.what === 'orderTriggers') return triggerBox(q);
  if (q.options.every(o => o.id === undefined && o.player === undefined)) { // plain buttons
    if (q.options.some(o => String(o.label).length > 44) || q.max > 1) return listBox(q, cancel);
    cancel(); if (q.what === 'mulligan') $('#ask').innerHTML = `<small><b>Opening hand</b> · ${esc(who(q.player))}</small>${pips(q.title.replace(`${who(q.player)}: `, '').replace(/^./, c => c.toUpperCase()))}`; a.append(...q.options.map((o, i) => btn(o.label, () => send({ pick: [o.key] }), i ? 'alt' : '', i ? '' : 'Space')).reverse()); return;
  }
  if (!q.options.every(onTable)) { a.append(btn('Show the cards', () => gridBox(q))); return gridBox(q); }
  cancel(); if (q.max > 1 || q.min === 0) a.append(btn(ui.sel.length ? `Done (${ui.sel.length})` : q.min ? `Pick ${q.min}` : 'None', done, '', 'Space')); if (!enough) a.lastChild && q.max > 1 && (a.lastChild.disabled = true);
}
function toggle(k) { const q = Q(); const i = ui.sel.map(String).indexOf(String(k)); if (i >= 0) ui.sel.splice(i, 1); else { if (q.max === 1) ui.sel = []; if (q.apart) { const same = [...G().byOwner([...ui.sel, k]).values()].find(l => l.some(x => String(x) === String(k))) || []; ui.sel = ui.sel.filter(x => !same.some(y => String(y) === String(x))); } if (ui.sel.length >= q.max) return; ui.sel.push(k); } }
function openPop(html, side) { const d = $('#pop'), f = d.querySelector('form'); f.innerHTML = html; d.className = side ? 'side' : ''; d.dataset.q = '1'; if (!d.open) d.showModal(); return f; }
const popEnd = () => { const d = $('#pop'); if (d.open) d.close(); };
function triggerBox(q) { // everything that triggered, put in order by clicking
  const g = G(), f = openPop(`<h2>${q.options.length} abilities triggered</h2><p>Click them in the order you want them to happen. Number 1 resolves first.</p><ol class="trigs"></ol><div class="acts"><button type="button" class="any left">Any order</button><button type="button" class="again">Start again</button><button type="button" class="main ok" disabled>Put on the stack</button></div>`, true), ol = f.querySelector('ol');
  const kinds = new Map(); for (const o of q.options) { const k = `${o.label}|${o.text}|${/\b(it|its|that|them)\b/i.test(o.text.slice(o.text.indexOf(',') + 1)) ? o.key : ''}`; kinds.set(k, [...(kinds.get(k) || []), o]); } const groups = [...kinds.values()]; // identical ones go together, in one click
  const rank = o => { let n = 0; for (const k of ui.sel) { const x = groups.findIndex(l => l.some(o => o.key === k)); if (x !== rank.last) { n++; rank.last = x; } if (k === o.key) break; } rank.last = -1; return n; };
  const paint = () => { ol.replaceChildren(...groups.map(all => { const o = all[0], on = ui.sel.includes(o.key), ob = g.obj(o.id), ch = (ob ? g.ch(o.id) : null) || g.s.lki[o.id], why = [...new Set(all.map(x => x.cause))], b = el(`<li><button type="button" class="item ${on ? 'on' : ''}" style="--fr:${frame(ch)};--who:var(--p${q.player})"><span class="no">${on ? rank(o) : ''}</span>${thumb(ob?.zone && faceOf(ob), ch)}<div><b>${esc(o.label)}</b><p>${tidy(o.text, o.label)}</p><small>Because ${esc(why.join(' and '))}${all.length > 1 && why.length === 1 ? `, ${all.length} times` : ''}${o.extra ? ', additional time' : ''}</small></div>${all.length > 1 ? `<span class="times">×${all.length}</span>` : ''}</button></li>`); b.firstChild.onclick = () => { ui.sel = on ? ui.sel.filter(k => !all.some(x => x.key === k)) : [...ui.sel, ...all.map(x => x.key)]; const left = groups.filter(l => !ui.sel.includes(l[0].key)); if (left.length === 1 && !on) ui.sel.push(...left[0].map(x => x.key)); paint(); }; return b; })); f.querySelector('.ok').disabled = ui.sel.length < q.min; };
  f.querySelector('.any').onclick = () => { popEnd(); send({ pick: groups.flat().map(o => o.key) }); }; f.querySelector('.again').onclick = () => { ui.sel = []; paint(); }; f.querySelector('.ok').onclick = () => { popEnd(); send({ pick: ui.sel }); }; paint();
}
function gridBox(q) {
  const g = G(), f = openPop(`<h2>${esc(q.title)}</h2>${q.what === 'search' && q.min === 0 ? '<p>You may also find nothing.</p>' : ''}<div class="grid"></div><div class="acts"></div>`), gr = f.querySelector('.grid'), ac = f.querySelector('.acts');
  const paint = () => {
    const same = new Map(); if (q.what === 'search') for (const o of q.options) if (!o.cast) same.set(o.label, [...(same.get(o.label) || []), o]); // one picture for identical cards
    gr.replaceChildren(...q.options.filter(o => !o.cast && (!same.size || same.get(o.label)[0] === o)).map(o => { const all = same.get(o.label) || [o], picked = all.filter(x => ui.sel.includes(x.key)).length; const n = ui.sel.map(String).indexOf(String(o.key)), ob = o.id !== undefined ? g.obj(o.id) : null, e = el(ob ? `<div class="card pick ${n >= 0 ? 'on' : ''}" style="--fr:${frame(g.ch(o.id))}" tabindex="0" role="button" aria-label="${esc(o.label)}">${face(g.ch(o.id), faceOf(ob), ob)}${q.ordered && n >= 0 ? `<span class="no">${n + 1}</span>` : ''}${all.length > 1 ? `<span class="times">${picked && q.max > 1 ? picked + ' of ' : '×'}${all.length}</span>` : ''}</div>` : `<button type="button">${esc(o.label)}</button>`); e.onclick = () => { const x = all.find(x => !ui.sel.includes(x.key)); if (picked && (q.max === 1 || !x || ui.sel.length >= q.max)) all.forEach(x => ui.sel.includes(x.key) && toggle(x.key)); else toggle(x.key); paint(); }; e.onkeydown = k => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); e.click(); } }; if (ob) hover(e, () => [g.ch(o.id), faceOf(ob), ob]); return e; }));
    if (!gr.children.length) gr.innerHTML = '<p>No card fits.</p>';
    ac.replaceChildren(...q.options.filter((o, i, a) => o.cast && a.findIndex(x => x.cast && x.label === o.label) === i).map(o => btn(o.label, () => { popEnd(); send({ pick: [o.key] }); })), ...(q.cancel ? [btn('Cancel', () => { popEnd(); send({ cancel: true }); })] : []), btn(ui.sel.length ? 'Done' : q.min ? `Pick ${q.min === q.max ? q.min : q.min + ' to ' + q.max}` : 'None', () => { const p = ui.sel; popEnd(); send({ pick: p }); }, 'main')); ac.lastChild.disabled = ui.sel.length < q.min;
  }; paint();
}
function listBox(q) { const f = openPop(`<h2>${esc(q.title)}</h2><ol class="trigs"></ol><div class="acts"></div>`), ol = f.querySelector('ol'), ac = f.querySelector('.acts'); const paint = () => { ol.replaceChildren(...q.options.map(o => { const b = el(`<li><button type="button" class="item ${ui.sel.includes(o.key) ? 'on' : ''}"><div><b>${pips(o.label)}</b>${o.text ? `<p>${pips(o.text)}</p>` : ''}</div></button></li>`); b.firstChild.onclick = () => { toggle(o.key); if (q.max === 1) { const p = ui.sel; popEnd(); send({ pick: p }); } else paint(); }; return b; })); ac.replaceChildren(...(q.cancel ? [btn('Cancel', () => { popEnd(); send({ cancel: true }); })] : []), ...(q.max > 1 || !q.min ? [btn('Done', () => { const p = ui.sel; popEnd(); send({ pick: p }); }, 'main')] : [])); }; paint(); }
function nameBox(q) { const f = openPop(`<h2>${esc(q.title)}</h2><p>Type any card name. The list helps with cards you've seen.</p><div id="names"><input id="name" list="seen" autocomplete="off" aria-label="Card name"><datalist id="seen">${q.suggest.map(n => `<option value="${esc(n)}">`).join('')}</datalist></div><p class="bad"></p><div class="acts"><button type="button" class="main">Name it</button></div>`), i = f.querySelector('#name'), ok = () => { const n = i.value.trim(), c = known(n); if (!c) { f.querySelector('.bad').textContent = n ? `I don't know a card called ${n}.` : 'Type a card name.'; return; } popEnd(); send({ name: c.split(' // ').find(h => h.toLowerCase() === n.toLowerCase()) || c.split(' // ')[0] }); }; f.querySelector('.main').onclick = ok; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }; i.focus(); }
function splitBox(q) { // everything that can be hit, with what it takes to kill it; Done waits until it adds up
  const g = G(), v = { ...(q.suggest || Object.fromEntries(q.options.map((o, i) => [o.key, i ? 1 : q.total - q.options.length + 1]))) }, sum = () => q.options.reduce((n, o) => n + (v[o.key] || 0), 0);
  const f = openPop(`<h2>${esc(q.title)}</h2><div class="split">${q.options.map(o => { const c = o.id !== undefined && g.ch(o.id), ob = c && g.obj(o.id); return `<div class="deal" data-k="${o.key}" style="--fr:${c ? frame(c) : `var(--p${o.player})`}">${c ? thumb(ob.def, c) : `<span class="thumb">${shape(['creature'])}</span>`}<div><b>${esc(o.label)}</b><small></small></div><button type="button" class="less" aria-label="One less">−</button><input id="sp-${o.key}" type="number" inputmode="numeric" min="0" aria-label="${esc(o.label)}"><button type="button" class="more" aria-label="One more">+</button></div>`; }).join('')}</div><div class="acts"><span class="left-over left"></span><button type="button" class="again">Suggest</button><button type="button" class="main">Done</button></div>`, true), first = { ...v };
  const paint = typed => { const left = q.total - sum(); for (const o of q.options) { const r = f.querySelector(`[data-k="${o.key}"]`), n = v[o.key] || 0, c = o.id !== undefined && g.ch(o.id), i = r.querySelector('input'), m = r.querySelector('small'); if (i !== typed) i.value = n; r.querySelector('.less').disabled = !n; r.querySelector('.more').disabled = left < 1; const life = o.player !== undefined ? g.s.players[o.player].life : 0, dead = o.lethal !== undefined ? n >= o.lethal : o.player !== undefined && n >= life; m.className = dead ? 'dead' : ''; m.textContent = o.lethal !== undefined ? (dead ? `Lethal (${o.lethal} needed)` : `${o.lethal} is lethal`) : o.player !== undefined ? (dead ? 'Lethal' : `${life} life${n ? ` → ${life - n}` : ''}`) : c ? `${c.power}/${c.toughness}` : ''; } const l = f.querySelector('.left-over'); l.textContent = left > 0 ? `${left} left to give` : left ? `${-left} too many` : `All ${q.total} given`; l.classList.toggle('off', !!left); f.querySelector('.main').disabled = !!left; };
  for (const o of q.options) { const r = f.querySelector(`[data-k="${o.key}"]`); r.querySelector('.less').onclick = () => { v[o.key]--; paint(); }; r.querySelector('.more').onclick = () => { v[o.key] = (v[o.key] || 0) + 1; paint(); }; const i = r.querySelector('input'); i.oninput = () => { v[o.key] = Math.max(0, Math.trunc(+i.value) || 0); paint(i); }; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (sum() === q.total) f.querySelector('.main').click(); } }; }
  f.querySelector('.again').onclick = () => { Object.assign(v, Object.fromEntries(q.options.map(o => [o.key, first[o.key] || 0]))); paint(); };
  f.querySelector('.main').onclick = () => { if (send({ split: Object.fromEntries(q.options.map(o => [o.key, v[o.key] || 0])) })) popEnd(); }; paint(); f.querySelector('.main').focus();
}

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
    const a = q?.kind === 'priority' && asks(q) === ui.view ? q.actions.filter(a => a.id === o.id && ['play', 'cast'].includes(a.type)) : [];
    if (a.length === 1) return send({ do: a[0].key }); if (a.length) return actMenu(a, e.clientX, e.clientY);
    const why = g.whyNot(q?.player ?? ui.view, (o.def.types.includes('land') ? 'play:' : 'cast:') + o.id) || 'Not possible right now.'; return toast(why, 'Move it anyway', move);
  }
  move();
}
function clickCard(id, e) {
  const q = Q(), g = G(); if (!q || auto.has(asks(q))) return; const o = optOf(id);
  if (o) { const all = pileOf(id).map(optOf).filter(Boolean), picked = x => ui.sel.map(String).includes(String(x.key)), more = all.find(x => !picked(x)); if (q.max === 1 || more && ui.sel.length < q.max) toggle((q.max === 1 ? o : more).key); else all.filter(picked).forEach(x => toggle(x.key)); if (q.max === 1 && q.min === 1) return send({ pick: ui.sel }); return draw(); } // in a pile, each click takes one more
  if (q.kind === 'attack' && q.attackers.some(a => a.id === id)) {
    const all = pileOf(id), many = q.defenders.length > 1, set = (ids, k) => { hideMenu(); ids.forEach(i => { if (k === undefined) delete ui.attacks[i]; else ui.attacks[i] = k; }); draw(); };
    if (all.length > 1) return menuAt(e.clientX, e.clientY, [head(`${all.length} × ${g.name(id)}`), ...q.defenders.filter(d => ui.attacks[id] !== d.key).map(d => two(btn(`1 attacks${many ? ' ' + esc(d.label) : ''}`, () => set([id], d.key)), btn(`All ${all.length}`, () => set(all, d.key)))), ...(ui.attacks[id] !== undefined ? [two(btn('1 stays home', () => set([id])), btn(`All ${all.length}`, () => set(all)))] : [])]);
    return set([id], q.defenders[q.defenders.findIndex(d => d.key === ui.attacks[id]) + 1]?.key);
  }
  if (q.kind === 'block') { if (q.blockers.some(b => b.id === id)) { if (ui.blocker === id) ui.blocker = null; else if (ui.blocks[id]) { delete ui.blocks[id]; ui.blocker = null; } else ui.blocker = id; return draw(); } if (q.attackers.some(a => a.id === id)) { if (!ui.blocker) return toast('First click the creature that should block.'); const why = g.whyNotBlock(ui.blocker, id); if (why) return toast(why); const most = q.blockers.find(b => b.id === ui.blocker).most; ui.blocks[ui.blocker] = most > 1 ? [...new Set([...(ui.blocks[ui.blocker] || []), id])] : [id]; if (most < 2) ui.blocker = null; return draw(); } }
  const a = ['priority', 'pay'].includes(q.kind) ? q.actions.filter(x => x.id === id) : [];
  if (a.length && e.pointerType === 'touch' && g.obj(id).zone !== 'battlefield') return cardMenu(id, e.clientX, e.clientY, a); if (a.length === 1) return a[0].options ? actMenu(a, e.clientX, e.clientY) : send({ do: a[0].key }); if (a.length) return actMenu(a, e.clientX, e.clientY);
  const c = g.obj(id); if (q.kind === 'priority' && ['hand', 'battlefield'].includes(c?.zone) && c.zone === 'hand' && canSee(c)) toast(g.whyNot(q?.player ?? ui.view, (c.def.types.includes('land') ? 'play:' : 'cast:') + id) || 'Nothing to do with it now.', 'Move it by hand', () => cardMenu(id, e.clientX, e.clientY)); else if (c && e.pointerType === 'touch') { showCard(id); } else if (c) cardMenu(id, e.clientX, e.clientY);
}
document.addEventListener('contextmenu', e => { const c = e.target.closest('#table .card, #stack .item'); if (!c) return; e.preventDefault(); clearTimeout(drag?.hold); drag = null; cardMenu(+c.dataset.id, e.clientX, e.clientY); });
document.addEventListener('click', e => {
  const p = e.target.closest('.plate'), pile = e.target.closest('.pile'), life = e.target.closest('.life'), it = e.target.closest('#stack .item'), q = Q(); if (!S) return;
  if (it && optOf(it.dataset.id)) return clickCard(+it.dataset.id, e); if (pile) return pileBox(pile.dataset.pile, +pile.dataset.owner);
  if (p && optOf('p' + p.dataset.player)) { const k = 'p' + p.dataset.player; toggle(k); return q.max === 1 && q.min === 1 ? send({ pick: ui.sel }) : draw(); }
  if (life) playerMenu(+life.dataset.life, e.clientX, e.clientY);
});
const KEYS = [['Space', 'The gold button: pass, resolve, attack, block, done'], ['E', 'End the turn (stops if something happens)'], ['R', 'Resolve everything on the stack'], ['A', 'Attack with everything'], ['Esc', 'Cancel, or clear what you picked'], ['Z', 'Undo'], ['L', 'Show or hide the log'], ['Tab, Enter', 'Walk through the cards, use one'], ['?', 'This list']];
const keyBox = () => { hideMenu(); const f = openPop(`<h2>Keys and mouse</h2><dl class="keys">${KEYS.map(([k, t]) => `<dt>${k.split(', ').map(x => `<kbd>${x}</kbd>`).join(' ')}</dt><dd>${t}</dd>`).join('')}<dt>Click</dt><dd>Use a card, or choose it</dd><dt>Right click</dt><dd>Everything you can do by hand with a card</dd><dt>Drag</dt><dd>Play a card, or move it anywhere</dd></dl><div class="acts"><button type="button" class="main">Close</button></div>`); delete $('#pop').dataset.q; f.querySelector('.main').onclick = popEnd; };
document.addEventListener('keydown', e => {
  if (e.target.matches('input,textarea,select') || $('#pop').open || e.repeat || !S) return; const c = document.activeElement?.closest?.('#table .card'), press = k => { const b = $(`#answers [data-key="${k}"]`); if (b && !b.disabled) { e.preventDefault(); b.click(); return true; } }, mod = e.ctrlKey || e.metaKey || e.altKey, k = e.key.toLowerCase();
  if (e.key === 'Enter' && c) { const r = c.getBoundingClientRect(); clickCard(+c.dataset.id, { clientX: r.left, clientY: r.bottom }); }
  else if (e.key === ' ' && !e.target.closest('button')) press('Space'); else if (e.key === 'Escape') { const m = !$('#menu').hidden; hideMenu(); if (!m) press('Esc'); }
  else if (k === 'z' && !e.altKey) { e.preventDefault(); $('#b-undo').click(); } else if (mod) return; else if ('era'.includes(k)) press(k.toUpperCase()); else if (k === 'l') $('#b-log').click(); else if (k === '?') keyBox();
});
// a mouse click shouldn't leave the focus on a button, or Space would press it again
document.addEventListener('click', e => { if (e.detail) e.target.closest('header button')?.blur(); });
/** A big card beside the pointer. */
const hover = (e, get) => { e.onpointerenter = p => { if (p.pointerType === 'mouse' && !drag?.on) showPreview(e, ...get()); }; e.onpointerleave = hidePreview; };
document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || drag?.on || !S) return; const c = e.target.closest('#table .card, #stack .item'); if (!c) { if (!e.target.closest('#pop')) hidePreview(); return; } const o = G().obj(+c.dataset.id); if (!o) return; const src = o.kind === 'ability' ? G().obj(o.source) : o; if (src?.def && (canSee(src) || src.zone === 'battlefield')) showPreview(c, G().ch(src.id), faceOf(src), src); });
const showCard = id => { const o = G().obj(id), e = shown.get(id); if (e && o?.def && (canSee(o) || o.zone === 'battlefield')) showPreview(e, G().ch(id), o.def, o); };
function showPreview(at, ch, def, o) {
  const g = G(), p = $('#preview'), r = at.getBoundingClientRect(), more = [], on = o?.zone === 'battlefield', w = innerWidth < 900 ? 270 : 288;
  if (on) {
    if (ch.keywords.size) more.push(`<b>Has now:</b> ${esc([...ch.keywords].join(', '))}`); if (ch.sick && ch.types.includes('creature')) more.push('<b>Summoning sick:</b> no attack, no tap abilities yet');
    const held = [...g.field().values()].filter(x => g.obj(x.id).attachedTo === o.id); if (held.length) more.push(`<b>Attached:</b> ${esc(held.map(x => x.name + (x.controller !== ch.controller ? ` (${who(x.controller)})` : '')).join(', '))}`); if (o.attachedTo != null) more.push(`<b>Attached to:</b> ${esc(g.name(o.attachedTo))}`);
    if (o.damage) more.push(`<b>Damage:</b> ${o.damage} of ${ch.toughness}`); if (o.owner !== ch.controller) more.push(`<b>Owned by:</b> ${esc(who(o.owner))}`); if (o.attacking != null) more.push(`<b>Attacks:</b> ${esc(g.name(o.attacking))}`); if (o.blocking?.length) more.push(`<b>Blocks:</b> ${esc(o.blocking.map(b => g.name(b)).join(', '))}`);
  }
  (at.closest('dialog') || document.body).append(p); p.className = ''; p.innerHTML = `<div class="card" style="--fr:${frame(ch)}">${face(ch, def, o, true)}</div>${more.length ? `<div class="extra">${more.join('<br>')}</div>` : ''}`; p.hidden = false; const t = p.querySelector('.tx'); if (t && t.scrollHeight > t.clientHeight + 2 && !p.querySelector('img')) p.className = 'tall';
  const h = p.offsetHeight; if (document.body.classList.contains('rail') && at.closest('#table')) { p.style.left = innerWidth - parseInt(getComputedStyle(document.body).getPropertyValue('--rail')) / 2 - w / 2 + 'px'; p.style.top = Math.max(8, $('#bar').getBoundingClientRect().top - h - 10) + 'px'; return; } // always the same place, over the log
  p.style.left = (innerWidth < 900 ? (innerWidth - w) / 2 : r.right + w + 20 < innerWidth ? r.right + 14 : Math.max(8, r.left - w - 14)) + 'px'; p.style.top = Math.max(8, Math.min(innerHeight - h - 8, innerWidth < 900 ? 8 : r.top - 40)) + 'px';
}
const hidePreview = () => { $('#preview').hidden = true; };

// ---------- menus: everything by hand ----------
function hideMenu() { if (!$('#menu').hidden && innerWidth < 900) hidePreview(); $('#menu').hidden = true; } const hideMenuUnless = e => { if (!e.target.closest('#menu')) { hideMenu(); if (e.pointerType === 'touch') hidePreview(); } };
function menuAt(x, y, parts) { const m = $('#menu'); m.replaceChildren(...parts); m.hidden = false; m.style.left = Math.max(8, Math.min(x, innerWidth - 290)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px'; }
const head = t => el(`<p>${esc(t)}</p>`), two = (...b) => { const d = el('<div class="two"></div>'); d.append(...b); return d; };
const doBtns = list => list.flatMap(a => a.options ? a.options.map((m, i) => btn(`${esc(a.label.split(':')[0])}: ${m.map(c => `{${c}}`).join('')}`, () => send({ do: a.key, option: i }), 'do')) : [btn(tidyLabel(a), () => send({ do: a.key }), 'do')]);
const tidyLabel = a => a.label.replaceAll('~', 'this') + (a.cost ? ` ${a.cost}` : '');
const actMenu = (a, x, y) => menuAt(x, y, doBtns(a));
function cardMenu(id, x, y) {
  if (innerWidth < 900) { showCard(id); y = innerHeight; x = (innerWidth - 280) / 2; } // on a phone the card shows above its menu
  const g = G(), o = g.obj(id), q = Q(); if (!o) return; const acts = q?.kind === 'priority' && asks(q) === ui.view ? q.actions.filter(a => a.id === id) : [], b = (t, m) => btn(t, () => by({ id, ...m })), field = o.zone === 'battlefield', to = [['hand', 'Hand'], ['battlefield', 'Battlefield'], ['graveyard', 'Graveyard'], ['exile', 'Exile'], ['library', 'Top of library']].filter(z => z[0] !== o.zone);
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
  const g = G(), p = g.s.players[owner]; let list = z === 'graveyard' ? [...p[z]].reverse() : ['exile', 'command'].includes(z) ? g.s.zones[z].filter(x => g.obj(x).owner === owner) : [...p[z]]; const secret = z === 'library' || z === 'hand' && (auto.has(ui.view) || !p.hand.every(x => g.canLook(ui.view, x)));
  const show = open => { const f = openPop(`<h2>${esc(whose(owner))} ${z}</h2>${open ? `<p>${list.length === 1 ? '1 card' : `${list.length} cards`}${z === 'graveyard' && list.length > 1 ? ', newest first' : ''}. Click one to move or use it.</p>` : `<p>${list.length} cards. Looking here is not something the rules normally allow.</p>`}<div class="grid"></div><div class="acts">${open ? '' : '<button type="button" class="look">Look anyway</button>'}${z === 'library' ? '<button type="button" class="dr">Draw a card</button><button type="button" class="sh">Shuffle</button>' : ''}<button type="button" class="main">Close</button></div>`); delete $('#pop').dataset.q; const gr = f.querySelector('.grid');
    if (open) gr.append(...list.map(id => { const o = g.obj(id), e = el(`<div class="card can" style="--fr:${frame(g.ch(id))}" tabindex="0" role="button" aria-label="${esc(g.name(id))}">${face(g.ch(id), faceOf(o), o)}</div>`); e.onkeydown = k => { if (k.key === 'Enter') e.click(); }; e.onclick = ev => { popEnd(); cardMenu(id, ev.clientX, ev.clientY); }; hover(e, () => [g.ch(id), faceOf(o), o]); return e; })); if (open && !list.length) gr.innerHTML = '<p>Empty.</p>';
    f.querySelector('.look')?.addEventListener('click', () => { S.answer({ manual: { op: 'note', by: ui.view, text: `${g.s.players[ui.view].name} looks at ${p.name}'s ${z}.` } }); show(true); }); f.querySelector('.dr')?.addEventListener('click', () => { popEnd(); by({ op: 'draw', player: owner }); }); f.querySelector('.sh')?.addEventListener('click', () => { popEnd(); by({ op: 'shuffle', player: owner }); }); f.querySelector('.main').onclick = popEnd; }; show(!secret);
}
let tt; function toast(t, label, f) { const x = $('#toast'); x.replaceChildren(el(`<span>${pips(t)}</span>`)); if (label) x.append(btn(label, e => { x.hidden = true; f(e); })); ($('#pop').open ? $('#pop') : document.body).append(x); x.hidden = false; clearTimeout(tt); tt = setTimeout(() => { x.hidden = true; }, label ? 7000 : 4500); }

// ---------- starting, saving ----------
$('#b-undo').onclick = () => { if (!S) return; clearTimeout(timer); const r = G().record; let n = 1; if (auto.size) { while (n < r.length) { S.undo(1); const d = Q(); if (d && !auto.has(asks(d)) && !boring(d)) break; n++; } } else { S.undo(1); while (G().record.length && Q()?.kind === 'priority' && boring(Q())) S.undo(1); } ui.sel = []; ui.attacks = {}; ui.blocks = {}; ui.stop = null; popEnd(); keep(); if (!ui.lock && Q() && !auto.has(asks(Q()))) ui.view = Q().player; draw(); };
const showLog = on => { $('#side').hidden = !on; $('#b-log').setAttribute('aria-expanded', on); if (S) draw(); else rail(); }; $('#b-log').onclick = () => showLog($('#side').hidden); $('#log-close').onclick = () => showLog(false);
$('#b-menu').onclick = e => { const o = S ? [btn('Copy this game', async () => { hideMenu(); try { await navigator.clipboard.writeText(saved()); toast('Copied. Paste it to Claude and it can replay exactly this game.'); } catch { form('Copy this text', [['t', 'The whole game', saved(), true]], () => {}); } }), btn(ui.always ? 'Stop asking at every step' : 'Ask me at every step', () => { ui.always = !ui.always; hideMenu(); next(); })] : []; menuAt(innerWidth - 292, 56, [btn('New game', setup), btn('Keys and mouse', keyBox), btn('Open a copied game', () => form('Open a copied game', [['t', 'Paste it here', '', true]], v => openGame(v.t).catch(x => toast(x.message)), 'Open')), ...o]); };
async function openGame(t) { const d = JSON.parse(t); await loadCards(d.setup.players.flatMap(p => [...p.deck, ...p.commanders || []])); S = Session.load(t, find); auto = new Set(d.auto || []); ui = { sel: [], blocks: {}, attacks: {}, view: Q()?.player ?? 0 }; flash = {}; next(); }
async function begin(players, opts = {}) {
  await loadCards(players.flatMap(p => [...p.deck, ...p.commanders])); auto = new Set(players.map((p, i) => p.computer ? i : -1).filter(i => i >= 0));
  S = new Session({ seed: opts.seed ?? crypto.getRandomValues(new Uint32Array(1))[0], format: players.some(p => p.commanders.length) ? 'commander' : 'constructed', first: opts.first, players: players.map(({ name, deck, commanders }) => ({ name, deck, commanders })) }, find);
  ui = { sel: [], blocks: {}, attacks: {}, view: players.findIndex(p => !p.computer) < 0 ? 0 : players.findIndex(p => !p.computer), speed: opts.speed }; seenStack = new Set(); flash = {}; keep(); next();
}
let last = null; // the choices of the last game, so that "New game" starts from them
async function setup() {
  hideMenu(); await loadNames(); const D = Object.keys(DECKS); last ||= ['You', 'Ben', 'Cal', 'Dee'].map((name, i) => ({ name, deck: D[i % D.length], text: '', computer: i > 0 })); last.n ||= 2;
  const f = openPop(`<h2>New game</h2><p>The rules are enforced, and you can always move a card by hand.</p><div class="count">Players${[2, 3, 4].map(n => `<button type="button" data-np="${n}">${n}</button>`).join('')}<button type="button" class="pod">Commander table</button></div><div class="set"></div><p class="bad"></p><div class="acts">${S ? '<button type="button" class="no">Back</button>' : ''}<button type="button" class="main">Play</button></div>`), box = f.querySelector('.set'); delete $('#pop').dataset.q;
  const one = i => { const p = last[i], e = el(`<fieldset data-i="${i}" style="--who:var(--p${i})"><input class="nameit" id="n${i}" value="${esc(p.name)}" aria-label="Name of player ${i + 1}"><label>Deck<select id="d${i}">${D.map(d => `<option${d === p.deck ? ' selected' : ''}>${esc(d)}</option>`).join('')}<option value="own"${p.deck === 'own' ? ' selected' : ''}>My own list</option></select></label><p class="note"></p><textarea id="t${i}" placeholder="4 Lightning Bolt&#10;20 Mountain" aria-label="Deck list">${esc(p.text)}</textarea><div class="by" role="group" aria-label="Played by"><button type="button">Person</button><button type="button">Computer</button></div></fieldset>`), by = e.querySelectorAll('.by button');
    const paint = () => { const d = DECKS[p.deck]; e.querySelector('.note').innerHTML = d ? `${pips([...d.colors].map(c => `{${c}}`).join(''))} ${esc(d.note)}` : ''; e.querySelector('.note').hidden = !d; e.querySelector('textarea').hidden = !!d; by.forEach((b, k) => { b.classList.toggle('on', !!k === p.computer); b.setAttribute('aria-pressed', !!k === p.computer); }); }; paint();
    e.oninput = () => { p.name = e.querySelector('.nameit').value; p.text = e.querySelector('textarea').value; p.deck = e.querySelector('select').value; paint(); }; by.forEach((b, k) => { b.onclick = () => { p.computer = !!k; paint(); }; }); return e; };
  const fill = () => { box.style.setProperty('--n', last.n); box.replaceChildren(...Array.from({ length: last.n }, (_, i) => one(i))); f.querySelectorAll('[data-np]').forEach(b => { b.classList.toggle('on', +b.dataset.np === last.n); b.setAttribute('aria-pressed', +b.dataset.np === last.n); }); }; fill(); $('#pop').classList.add('wide'); f.querySelectorAll('[data-np]').forEach(b => { b.onclick = () => { last.n = +b.dataset.np; fill(); }; });
  f.querySelector('.pod').onclick = () => { last.n = 4; D.filter(d => DECKS[d].commander).slice(0, 4).forEach((d, i) => { last[i].deck = d; }); fill(); };
  f.querySelector('.no')?.addEventListener('click', popEnd); f.querySelector('.main').focus();
  f.querySelector('.main').onclick = async () => { const bad = [], ps = last.slice(0, last.n).map((p, i) => { const own = p.deck === 'own', r = readDeck(own ? p.text : DECKS[p.deck].list, known); if (r.bad.length) bad.push(`Not found: ${r.bad.slice(0, 5).join(', ')}.`); if (r.main.length < 7) bad.push(`${p.name || `Player ${i + 1}`} needs at least seven cards.`); return { name: p.name.trim() || `Player ${i + 1}`, deck: r.main, commanders: own ? r.commanders : DECKS[p.deck].commander ? [DECKS[p.deck].commander] : [], computer: p.computer }; }); if (bad.length) { f.querySelector('.bad').textContent = bad.join(' '); return; } popEnd(); await begin(ps).catch(e => toast(e.message)); };
}
function rail() { const r = document.documentElement.style; document.body.classList.toggle('rail', !$('#side').hidden && innerWidth >= 1200); r.setProperty('--top', $('header').offsetHeight + 'px'); r.setProperty('--bar', $('#bar').offsetHeight + 'px'); }
if (innerWidth >= 1200) $('#side').hidden = false; rail();
addEventListener('resize', () => { rail(); if (S) { fit(); arrows(); } }); $('#pop').addEventListener('cancel', e => { if ($('#pop').dataset.q || !S) e.preventDefault(); });
window.angelus = { begin, openGame, get session() { return S; }, send, draw, get ui() { return ui; }, readDeck, DECKS };
try {
  await loadNames(); await tryPictures('ce711943-c1a1-43a0-8b89-8d169cfb8e06'); let old = null; try { old = localStorage.getItem('angelus-game'); } catch { /* none kept */ }
  if (old && !location.hash) await openGame(old).catch(setup); else if (location.hash !== '#empty') await setup();
} catch (e) { toast(e.message); }
