// The "Tip" pop-up: what "The Ring tempts you" means. First the short text, then The Ring's four abilities in order.
import { clamp } from '../../studio/kit.js';
import popup from '../../studio/popup.js';
const RB = '<span style="white-space:nowrap">Ring-bearer</span>';
// Wording of the official helper card "The Ring" (rule 701.54c).
const levels = [`Your ${RB} is <b>legendary</b> and can’t be blocked by creatures with greater power.`, `Whenever your ${RB} attacks, draw a card, then discard a card.`,
  `Whenever your ${RB} becomes blocked by a creature, that creature’s controller sacrifices it at end of combat.`, `Whenever your ${RB} deals combat damage to a player, each opponent loses 3 life.`];

/** A gold band seen a little from above, swaying; the light runs round it. */
function drawRing(c, t) {
  const n = 160, R = 78, h = 19, tilt = .62 + .16 * Math.sin(t * 1.1), roll = -.35 + .12 * Math.sin(t * .8), s = Math.sin(tilt), k = Math.cos(tilt);
  c.setTransform(2, 0, 0, 2, 220, 220); c.clearRect(-110, -110, 220, 220); c.rotate(roll);
  const p = (a, r, y) => [Math.cos(a) * r, Math.sin(a) * r * s + y * k];
  const light = (a, inner) => { const l = Math.max(0, Math.cos(a - t * 1.6)) ** 10 + .7 * Math.max(0, Math.cos(a - t * 1.6 - 2.6)) ** 18; const b = (inner ? .38 : .62) + .16 * Math.cos(a * 2 + 1) + l * .6; return `rgb(${clamp(b * 290, 0, 255) | 0},${clamp(b * 225, 0, 240) | 0},${clamp(b * 70 + l * 60, 0, 170) | 0})`; };
  const quad = (a, b, r1, y1, r2, y2, col) => { c.beginPath(); c.moveTo(...p(a, r1, y1)); c.lineTo(...p(b, r1, y1)); c.lineTo(...p(b, r2, y2)); c.lineTo(...p(a, r2, y2)); c.closePath(); c.fillStyle = c.strokeStyle = col; c.fill(); c.lineWidth = .7; c.stroke(); };
  const each = (from, f) => { for (let i = 0; i < n / 2; i++) { const a = from + i / n * 2 * Math.PI; f(a, a + 2 * Math.PI / n); } };
  each(Math.PI, (a, b) => quad(a, b, R - 9, -h, R - 9, h, light(a, true)));                          // far side, inside
  each(0, (a, b) => quad(a, b, R, -h, R, h, light(a)));                                             // near side, outside
  for (const f of [Math.PI, 0]) each(f, (a, b) => quad(a, b, R - 9, -h, R, -h, light(a + .5)));      // upper edge
}

export default ctx => popup({
  from: ctx.start('b-ring') - .05, to: ctx.start('how') - .06, title: 'The Ring tempts you', icon: drawRing,
  text: 'As the Ring tempts you, you get an emblem named The Ring if you don’t have one. Then your emblem gains its next ability and ', key: `you choose a creature you control to become or remain your ${RB}.`, goldAt: ctx.word('tip', 'choose'),
  rows: levels, rowsAt: ctx.word('tip', 'and') - .35, lit: 0, litAt: ctx.word('tip', 'legendary'),
});
