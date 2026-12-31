// How a card looks. Pictures and symbols live here only, so that they can be swapped or reused (for videos, for example).
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const pips = s => esc(s).replace(/\{([^}]+)\}/g, (_, y) => `<i class="pip ${/^[WUBRG]$/.test(y) ? y : /[WUBRG]/.test(y) ? y.match(/[WUBRG]/)[0] : ''}" style="font-style:normal">${y === 'T' ? '↷' : y.replace('/P', 'ᵖ').replace('/', '')}</i>`);
/** Simple shapes of our own, one for each kind of card. */
export const SHAPES = {
  creature: 'M50 8c13 0 21 9 21 21 0 9-5 15-10 19 17 5 27 18 29 44H10c2-26 12-39 29-44-5-4-10-10-10-19C29 17 37 8 50 8z',
  instant: 'M58 4 18 56h26l-8 40 46-56H54z', sorcery: 'M50 4l11 33h35L68 58l10 34-28-20-28 20 10-34L4 37h35z',
  land: 'M2 86 34 26l18 30 14-20 32 50z', artifact: 'M50 6 88 28v44L50 94 12 72V28z M50 30a20 20 0 1 0 .1 0z', enchantment: 'M50 6c8 26 18 36 44 44-26 8-36 18-44 44-8-26-18-36-44-44 26-8 36-18 44-44z',
  planeswalker: 'M50 4 92 40 72 96H28L8 40z', battle: 'M10 10h80v44c0 24-22 34-40 42C32 88 10 78 10 54z',
};
export const shape = types => `<svg viewBox="0 0 100 100"><path fill-rule="evenodd" d="${SHAPES[['creature', 'planeswalker', 'land', 'instant', 'sorcery', 'enchantment', 'artifact', 'battle'].find(t => types?.includes(t))] || SHAPES.sorcery}"/></svg>`;
/** Little signs for the places cards can be. */
export const ICONS = { library: 'M18 20h52v64H18z M30 8h52v64h-6V14H30z', hand: 'M8 34l24-10 22 56-24 10z M38 16h26v62H58z M70 20l22 10-20 52-6-3z', graveyard: 'M18 92V42a32 32 0 0 1 64 0v50z M44 34v12H34v10h10v24h12V56h10V46H56V34z', exile: 'M50 6a44 44 0 1 0 .1 0z M50 20a30 30 0 0 1 18 6L26 68a30 30 0 0 1 24-48z M74 32a30 30 0 0 1-42 42z', command: 'M8 28l22 20L50 14l20 34 22-20-8 50H16z M16 84h68v8H16z' };
export const icon = z => `<svg viewBox="0 0 100 100" aria-hidden="true"><path fill-rule="evenodd" d="${ICONS[z]}"/></svg>`;
/** Lands take a tint from the mana they make, so that a Plains and an Island don't look alike. */
const LAND = { Plains: '#b9a76a', Island: '#4f86a8', Swamp: '#6d6076', Mountain: '#a8604a', Forest: '#5c8660' };
export const frame = ch => { const c = ch?.colors || []; if (c.length) return c.length > 1 ? 'var(--M)' : `var(--${c[0]})`; if (!ch?.types?.includes('land')) return 'var(--C)'; const b = (ch.subtypes || []).filter(t => LAND[t]); return b.length === 1 ? LAND[b[0]] : 'var(--L)'; };
export const pictures = { on: false };
export const picture = (def, size = 'normal') => { const id = pictures.on && def?.card?.id; if (!id) return ''; const back = def.face && /transform|modal_dfc|double/.test(def.layout) ? 'back' : 'front'; return `https://cards.scryfall.io/${size}/${back}/${id[0]}/${id[1]}/${id}.jpg`; };
/** Can this page load card pictures? A published page can't, so then the drawn cards stay. */
export const tryPictures = id => new Promise(done => { const i = new Image(), t = setTimeout(() => done(false), 4000); i.onload = () => { clearTimeout(t); pictures.on = true; done(true); }; i.onerror = () => { clearTimeout(t); done(false); }; i.src = `https://cards.scryfall.io/small/front/${id[0]}/${id[1]}/${id}.jpg`; });
const line = ch => [...ch.supertypes, ...ch.types.map(t => t[0].toUpperCase() + t.slice(1))].join(' ') + (ch.subtypes.length ? ' · ' + ch.subtypes.join(' ') : '');
const field = o => o?.zone === 'battlefield', cap = t => t.replace(/^./, c => c.toUpperCase());
/** What a tile says under its picture: a creature's keywords, anything else's type. */
const words = ch => ch.types.includes('creature') ? cap([...ch.keywords].join(', ')) || ch.subtypes.join(' ') : ch.types.includes('land') ? '' : ch.subtypes.join(' ') || cap(ch.types.at(-1));
/** A basic land shows its mana, anything else the shape of its type. */
const BASIC = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' }, sign = ch => { const b = ch.types.includes('land') && ch.supertypes.includes('Basic') ? ch.subtypes.map(t => BASIC[t]).filter(Boolean) : []; return b.length ? pips(`{${b[0]}}`) : shape(ch.types); };
/** The inside of a card. ch: how it is now; def: what is printed; o: the object (counters, damage). */
export function face(ch, def, o, big) {
  if (!ch) return '<div class="in"></div>';
  const down = o?.faceDown, img = down && !big ? '' : picture(def, big ? 'large' : 'normal'), crop = field(o) && !big ? picture(def, 'art_crop') : '', loyal = field(o) && ch.types.includes('planeswalker') && !ch.types.includes('creature') ? 'loyalty' : field(o) && ch.types.includes('battle') ? 'defense' : '', n = Object.entries(o?.counters || {}).filter(e => e[1] > 0 && e[0] !== loyal);
  const text = def && (!down || big) ? def.text.replaceAll('~', def.name) : down && ch.keywords?.has('ward {2}') ? 'Ward {2}' : '', name = down ? def ? `Face down: ${def.name}` : 'Face down' : ch.name || 'Locked Room', was = down ? { power: 2, toughness: 2 } : def || ch;
  return `<div class="in"><div class="nm"><span>${esc(name)}</span><span>${pips(down && !big ? '' : def?.cost || '')}</span></div><div class="art">${sign(ch)}${crop ? `<img class="crop" src="${crop}" alt="" draggable="false" loading="lazy">` : ''}</div><div class="ty">${esc(line(ch))}</div><div class="tx">${pips(text)}</div><div class="kw">${esc(words(ch))}</div></div>`
    + (img ? `<img src="${img}" alt="" draggable="false" loading="lazy">` : '')
    + (ch.power !== undefined && ch.types.includes('creature') ? `<span class="pt ${field(o) && (ch.power > was.power || ch.toughness > was.toughness) ? 'up' : field(o) && (ch.power < was.power || ch.toughness < was.toughness) ? 'down' : ''}">${ch.power}/${ch.toughness}</span>` : '')
    + (loyal ? `<span class="pt loy" title="${loyal}">${o.counters[loyal] || 0}</span>` : '')
    + (n.length ? `<span class="ct">${n.map(([k, v]) => `<i>${/^[+-]\d+\/[+-]\d+$/.test(k) && v > 1 ? `${v}× ${esc(k)}` : /^[+-]/.test(k) ? esc(k) : `${v} ${esc(k)}`}</i>`).join('')}</span>` : '') + (o?.damage ? `<span class="dm">−${o.damage}</span>` : '') + (field(o) && ch.sick && ch.types.includes('creature') ? '<span class="hz" title="Summoning sick">zz</span>' : '');
}
