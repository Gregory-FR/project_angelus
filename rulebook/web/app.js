import * as L from './lib.js';
import { SETTLED } from './settled.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const store = { get(k) { try { return JSON.parse(localStorage.getItem('rulebook.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('rulebook.' + k, JSON.stringify(v)); } catch { /* private window */ } } };

const MODELS = {
  careful: { label: 'Opus 5.6', opts: { model: 'claude-opus-5-6', modelTier: 'complex' } },
  fast: { label: 'Haiku 5.5', opts: { model: 'claude-haiku-5-5', modelTier: 'quick' } },
};
const ERRORS = {
  not_granted: 'This page needs your permission to ask Claude. Reload it and choose Allow.',
  sampling_disabled: 'Claude is not available for this account.',
  rate_limited: 'Too many questions just now, or your Claude limit is reached. Try again later.',
  session_expired: 'You are signed out of Claude. Sign in and ask again.',
  refused: 'Claude declined this one. Try wording it differently.',
  empty_completion: 'No answer came back. Try a shorter question.',
  prompt_too_large: 'That is too much text at once. Start a new chat or ask for less.',
  offline: 'The card and rules files did not load. Check your connection and ask again.',
  none: 'Claude can only be asked from the page on claude.ai, while you are signed in.',
};

// ---------- books ----------

const json = async f => { const r = await fetch('data/' + f); if (!r.ok) throw { code: 'offline' }; return r.json(); };
let books;
const loadBooks = () => books ??= (async () => {
  const [names, rules, glossary, guide] = await Promise.all(['names.json', 'rules.json', 'glossary.json', 'guide.json'].map(json));
  const shards = new Map(), cardIndex = L.makeCardIndex(names);
  return {
    guide, cardIndex, ruleIndex: L.makeRuleIndex(rules, glossary),
    async loadCard(name) {
      const s = cardIndex.shard.get(name);
      if (!shards.has(s)) shards.set(s, json(`cards-${s}.json`).catch(e => { shards.delete(s); throw e; }));
      return (await shards.get(s)).filter(c => c.n === name);
    },
  };
})().catch(() => { books = null; throw { code: 'offline' }; });

// ---------- asking ----------

const claudeReady = (async () => window.claude?.use ? window.claude.use('sample') : null)().catch(() => null);

/** One question to one model. onUpdate gets {status} while it works and {answer} as it writes. */
async function ask(question, { speed, history = [], cards = [], hideSettled = false, signal, onUpdate }) {
  onUpdate({ status: 'Opening the rulebook' });
  const [b, sample] = await Promise.all([loadBooks(), claudeReady]);
  if (!sample) throw { code: 'none' };
  const limits = await sample.limits().catch(() => ({}));
  const seen = { cards: new Set(), rules: new Set() };
  const named = [...new Set([...L.cardsInText(b.cardIndex, question), ...cards])].slice(0, 10);
  const found = await L.lookup({ cards: named, search: [question] }, { ...b, seen });
  seen.rules.clear(); // word hits on the question are only hints
  const tool = { ...L.TOOL, async execute(input) {
    const what = [...[input.cards || []].flat(), ...[input.rules || []].flat().map(r => 'rule ' + r)].slice(0, 3).join(', ');
    onUpdate({ status: what ? `Looking up ${what}` : 'Searching the rules' });
    const r = await L.lookup(input, { ...b, seen });
    onUpdate({ status: 'Working it out' });
    return r;
  } };
  onUpdate({ status: 'Working it out' });
  const { opts } = MODELS[speed];
  const res = await sample(L.buildTurns(L.instructions(b.guide, { hideSettled, tools: !!limits.tools }), history, question, found), {
    ...opts, signal, ...(limits.tools ? { tools: [tool] } : { cache: false }),
    onText: ({ text }) => { const a = L.answerPart(text); if (a) onUpdate({ answer: a }); },
  });
  const notes = [];
  if (res.truncated) notes.push('This answer was cut short. Ask again for less at a time.');
  if (opts.model && !res.modelApplied) notes.push(`${MODELS[speed].label} was not available, so another Claude model answered.`);
  if (!limits.tools) notes.push('This app could not look things up while answering, so check the rule numbers.');
  return { a: L.answerPart(res.text, true), cards: [...seen.cards], notes };
}

// ---------- showing an answer ----------

function inline(parent, text) {
  for (const p of L.parseInline(text)) {
    let n = p.text;
    if (p.rule) {
      n = el('a', { className: 'rule', href: '#', textContent: p.text }); // a link, so that brackets stay with it
      n.dataset.rule = p.rule;
    }
    if (p.italic) n = el('em', {}, n);
    if (p.bold) n = el('strong', {}, n);
    parent.append(n);
  }
  return parent;
}
function answerNodes(text) {
  return L.parseAnswer(text).map(b => b.items ? el(b.type, {}, ...b.items.map(i => inline(el('li'), i))) : inline(el(b.type === 'quote' ? 'blockquote' : 'p'), b.text));
}
/** Marks rule numbers that are not in the official rules, so an invented one stands out. */
async function checkRules(box) {
  const b = await loadBooks().catch(() => null); if (!b) return;
  const bad = [...box.querySelectorAll('.rule')].filter(r => !b.ruleIndex.byNumber.has(r.dataset.rule));
  bad.forEach(r => r.classList.add('none'));
  if (bad.length) box.append(el('p', { className: 'note bad', textContent: `Warning: ${[...new Set(bad.map(r => r.textContent))].join(', ')} is not in the official rules.` }));
}
function fill(box, t) {
  box.replaceChildren();
  if (t.a) box.append(el('div', { className: 'a' }, ...answerNodes(t.a)));
  if (t.status) box.append(el('p', { className: 'wait', textContent: t.status }));
  for (const n of t.notes || []) box.append(el('p', { className: 'note', textContent: n }));
  if (t.error) box.append(el('p', { className: 'note bad', textContent: t.error }));
  if (t.cards?.length) box.append(el('div', { className: 'seen' }, 'Cards read:', ...t.cards.map(c => { const x = el('button', { type: 'button', textContent: c }); x.dataset.card = c; return x; })));
  if (t.a && !t.status) checkRules(box);
}
const reason = e => ERRORS[e?.code] || 'The connection to Claude broke off. Ask again.';

// ---------- the sheet with official text ----------

document.addEventListener('click', async e => {
  const { rule, card } = e.target.dataset || {};
  if (!rule && !card) return;
  e.preventDefault();
  const body = $('sheet-body');
  $('sheet-title').textContent = card || 'Rule ' + rule;
  body.textContent = 'Loading';
  if (!$('sheet').open) $('sheet').showModal();
  try {
    const b = await loadBooks();
    if (card) {
      const list = await b.loadCard(card);
      body.replaceChildren(...list.map(c => el('p', { textContent: L.cardText(c).replace(/^CARD: .*\n/, '') })),
        el('a', { href: 'https://scryfall.com/search?q=' + encodeURIComponent(`!"${card}"`), textContent: 'See it on Scryfall' }));
    } else {
      const whole = L.getRule(b.ruleIndex, rule.replace(/[a-z]$/, ''));
      body.replaceChildren(...whole.length ? whole.map(r => el('p', { className: r.n === rule ? 'hit' : '', textContent: L.ruleText(r) })) : [`There is no rule ${rule} in the official rules.`]);
      body.querySelector('.hit')?.scrollIntoView({ block: 'start' });
    }
  } catch { body.textContent = ERRORS.offline; }
});
$('sheet-close').onclick = () => $('sheet').close();
$('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').close(); };

// ---------- the chat ----------

let turns = [], ctl = null, view = 'chat';
const box = $('question');
const speed = () => $('speed-fast').checked ? 'fast' : 'careful';
const save = () => { const s = { turns: turns.filter(t => !t.status).slice(-30), draft: box.value, speed: speed() }; store.set('chat', s); return s; };

function show() {
  const start = view === 'chat' && !turns.length;
  document.body.classList.toggle('start', start);
  $('start').hidden = !start; $('chat').hidden = view !== 'chat'; $('test').hidden = view !== 'test'; $('ask').hidden = view !== 'chat';
  $('new-chat').hidden = view !== 'chat' || !turns.length;
  $('open-test').textContent = view === 'test' ? 'Back to chat' : 'Test models';
}
function grow() { box.style.height = 'auto'; box.style.height = Math.min(180, box.scrollHeight + 2) + 'px'; }
function drawTurn(t) {
  const out = el('div');
  $('chat').append(el('article', { className: 'turn' }, el('h2', { className: 'q', textContent: t.q }), out));
  fill(out, t);
  return out;
}
async function send(question) {
  question = question.trim();
  if (!question || ctl) return;
  const history = turns.filter(t => t.a && !t.error);
  const t = { q: question, status: 'Opening the rulebook' };
  turns.push(t); ctl = new AbortController(); const mine = ctl;
  box.value = ''; grow(); $('send').textContent = 'Stop'; show();
  const out = drawTurn(t);
  out.parentElement.scrollIntoView({ block: 'start' });
  try {
    const r = await ask(question, {
      speed: speed(), history, cards: [...new Set(history.slice(-4).flatMap(h => h.cards || []))], signal: ctl.signal,
      onUpdate: u => { if (u.answer) { t.a = u.answer; t.status = 'Writing'; } else t.status = u.status; fill(out, t); },
    });
    Object.assign(t, r);
  } catch (e) {
    if (e?.code === 'refused') delete t.a;
    t.error = e?.code === 'cancelled' ? 'Stopped.' : reason(e);
    if (e?.code !== 'cancelled' && !box.value) { box.value = question; grow(); }
  }
  delete t.status;
  if (ctl === mine) { ctl = null; $('send').textContent = 'Ask'; }
  if (turns.includes(t)) { fill(out, t); save(); }
}
$('ask').onsubmit = e => { e.preventDefault(); if (ctl) ctl.abort(); else send(box.value); };
box.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); if (!ctl) send(box.value); } };
box.oninput = () => { grow(); save(); };
document.querySelectorAll('[name=speed]').forEach(r => r.onchange = save);
$('new-chat').onclick = () => { ctl?.abort(); ctl = null; $('send').textContent = 'Ask'; turns = []; $('chat').replaceChildren(); save(); show(); box.focus(); };
$('open-test').onclick = () => { view = view === 'test' ? 'chat' : 'test'; show(); scrollTo(0, view === 'chat' && turns.length ? document.body.scrollHeight : 0); };

// ---------- five sample questions, one for each colour ----------

const FIELDS = [
  ['w', 'I control Giada, Font of Hope and one other Angel. How big is my new Serra Angel?', '<circle cx="50" cy="50" r="20"/><path d="M46 4h8l-1 20h-6zM46 96h8l-1-20h-6zM4 46v8l20-1v-6zM96 46v8l-20-1v-6zM15 21l6-6 14 15-5 5zM85 21l-6-6-14 15 5 5zM15 79l6 6 14-15-5-5zM85 79l-6 6-14-15 5-5z"/>'],
  ['u', 'My spell was countered. Do I get back the mana and the creature I sacrificed to cast it?', '<path d="M50 4C36 30 20 44 20 64a30 30 0 0 0 60 0C80 44 64 30 50 4zm-14 62c1 10 7 16 16 18-14 2-24-6-24-18z"/>'],
  ['b', 'My commander died before combat. Can I cast it again and still attack this turn?', '<path d="M50 6C27 6 12 22 12 44c0 13 6 22 15 27v17h11V77h7v11h10V77h7v11h11V71c9-5 15-14 15-27C88 22 73 6 50 6zM34 58a10 10 0 1 1 0-20 10 10 0 0 1 0 20zm32 0a10 10 0 1 1 0-20 10 10 0 0 1 0 20zM50 56l6 11H44z"/>'],
  ['r', 'If I kill a creature in response to its ability, does the ability still happen?', '<path d="M54 3c4 18-6 26-14 37-4-4-5-9-4-15C22 37 16 49 16 62c0 20 15 34 34 34s34-14 34-34c0-14-7-23-14-31 0 7-2 12-6 15 2-17-2-32-10-43zM50 88c-9 0-15-6-15-14 0-9 8-13 12-23 9 7 18 14 18 23 0 8-6 14-15 14z"/>'],
  ['g', 'My 5/5 with trample and deathtouch is blocked by a 4/4. How much damage goes through?', '<path d="M50 4c-13 0-22 8-24 19C14 24 6 33 6 44c0 13 10 22 23 22 5 0 9-1 12-3l3 19-10 14h32L56 82l3-19c3 2 7 3 12 3 13 0 23-9 23-22 0-11-8-20-20-21C72 12 63 4 50 4z"/>'],
];
$('fields').append(...FIELDS.map(([c, q, svg]) => {
  const b = el('button', { type: 'button', className: c });
  b.innerHTML = `<svg viewBox="0 0 100 100" aria-hidden="true">${svg}</svg>`; // our own fixed drawings
  b.prepend(el('span', { textContent: q }));
  b.onclick = () => send(q);
  return b;
}));

// ---------- testing the models ----------

$('cases').append(...SETTLED.map((c, i) => {
  const pair = el('div', { className: 'pair' }), known = el('p', { className: 'known', hidden: true, textContent: 'Settled answer: ' + c.a });
  const go = el('button', { type: 'button', id: 'case-' + i, textContent: 'Ask both' });
  go.onclick = async () => {
    go.disabled = true; pair.replaceChildren(); known.hidden = true;
    await Promise.all(Object.entries(MODELS).map(async ([k, m]) => {
      const out = el('div'), t0 = performance.now(), title = el('h4', { textContent: m.label }), t = {};
      pair.append(el('div', {}, title, out));
      try {
        Object.assign(t, await ask(c.q, { speed: k, hideSettled: true, onUpdate: u => { if (u.answer) { t.a = u.answer; t.status = 'Writing'; } else t.status = u.status; fill(out, t); } }));
        title.textContent = `${m.label}, ${Math.round((performance.now() - t0) / 1000)} seconds`;
      } catch (e) { t.error = reason(e); }
      delete t.status; fill(out, t);
    }));
    known.hidden = false; go.disabled = false; go.textContent = 'Ask both again';
  };
  return el('div', { className: 'case' }, el('h3', { textContent: c.name }), el('p', { textContent: c.q }), go, pair, known);
}));

// ---------- start, also after a new version of the page arrives ----------

function boot(d) {
  const s = d?.turns ? d : store.get('chat');
  if (s) {
    turns = (s.turns || []).filter(t => t?.q); box.value = s.draft || ''; $(s.speed === 'fast' ? 'speed-fast' : 'speed-careful').checked = true;
    turns.forEach(drawTurn); grow();
  }
  show();
  if (turns.length) scrollTo(0, document.body.scrollHeight);
}
const hot = window.claude?.hot;
hot?.snapshot?.(save);
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
loadBooks().then(b => { $('edition').textContent = `Rules of ${b.guide.edition}. Cards of ${b.guide.cards}.`; }, () => {});
