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
export const frame = ch => { const c = ch?.colors || []; return c.length > 1 ? 'var(--M)' : c.length ? `var(--${c[0]})` : ch?.types?.includes('land') ? '#8b7a5c' : 'var(--C)'; };
export const pictures = { on: false };
export const picture = (def, size = 'normal') => { const id = pictures.on && def?.card?.id; if (!id) return ''; const back = def.face && /transform|modal_dfc|double/.test(def.layout) ? 'back' : 'front'; return `https://cards.scryfall.io/${size}/${back}/${id[0]}/${id[1]}/${id}.jpg`; };
/** Can this page load card pictures? A published page can't, so then the drawn cards stay. */
export const tryPictures = id => new Promise(done => { const i = new Image(), t = setTimeout(() => done(false), 4000); i.onload = () => { clearTimeout(t); pictures.on = true; done(true); }; i.onerror = () => { clearTimeout(t); done(false); }; i.src = `https://cards.scryfall.io/small/front/${id[0]}/${id[1]}/${id}.jpg`; });
const line = ch => [...ch.supertypes, ...ch.types.map(t => t[0].toUpperCase() + t.slice(1))].join(' ') + (ch.subtypes.length ? ' · ' + ch.subtypes.join(' ') : '');
/** The inside of a card. ch: how it is now; def: what is printed; o: the object (counters, damage). */
export function face(ch, def, o, big) {
  if (!ch) return '<div class="in"></div>';
  const down = o?.faceDown, img = down && !big ? '' : picture(def, big ? 'large' : 'normal'), n = Object.entries(o?.counters || {}).filter(e => e[1] > 0), field = o?.zone === 'battlefield';
  const text = def && (!down || big) ? def.text.replaceAll('~', def.name) : down && ch.keywords?.has('ward {2}') ? 'Ward {2}' : '', name = down ? def ? `Face down: ${def.name}` : 'Face down' : ch.name || 'Locked Room', was = down ? { power: 2, toughness: 2 } : def || ch;
  return `<div class="in"><div class="nm"><span>${esc(name)}</span><span>${pips(down && !big ? '' : def?.cost || '')}</span></div><div class="art">${shape(ch.types)}</div><div class="ty">${esc(line(ch))}</div><div class="tx">${pips(text)}</div></div>`
    + (img ? `<img src="${img}" alt="" draggable="false" loading="lazy">` : '')
    + (ch.power !== undefined && ch.types.includes('creature') ? `<span class="pt ${field && (ch.power > was.power || ch.toughness > was.toughness) ? 'up' : field && (ch.power < was.power || ch.toughness < was.toughness) ? 'down' : ''}">${ch.power}/${ch.toughness}</span>` : '')
    + (n.length ? `<span class="ct">${n.map(([k, v]) => `<i>${v} ${esc(k)}</i>`).join('')}</span>` : '') + (o?.damage ? `<span class="dm">−${o.damage}</span>` : '') + (field && ch.sick ? '<span class="hz" title="Summoning sick">zz</span>' : '');
}
