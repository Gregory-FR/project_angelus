// Shared by all mockups: card pictures and small helpers. Pictures come from Scryfall while you look at them.
const pic = (n, k = 'normal') => `https://cards.scryfall.io/${k}/front/${IDS[n][0]}/${IDS[n][1]}/${IDS[n]}.jpg`;
const C = (n, o = {}) => `<figure class="c ${o.cls || ''}" style="${o.style || ''}"><img src="${pic(n)}" alt="${n}">${o.pt ? `<b class="pt">${o.pt}</b>` : ''}${o.extra || ''}</figure>`;
const A = n => `<img class="a" src="${pic(n, 'art_crop')}" alt="">`;
document.querySelectorAll('[data-c]').forEach(e => { e.outerHTML = C(e.dataset.c, { pt: e.dataset.pt, cls: e.dataset.k || '', style: e.getAttribute('style') || '' }); });
document.querySelectorAll('[data-a]').forEach(e => { e.outerHTML = A(e.dataset.a); });
