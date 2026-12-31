// The "Tip" pop-up: what "The Ring tempts you" means. First the short text, then The Ring's four abilities in order.
import { clamp, smooth, out, back, lerp, ramp, during, el } from '../kit.js';
const RB = '<span style="white-space:nowrap">Ring-bearer</span>';
// Wording of the official helper card "The Ring" (rule 701.54c).
const levels = [`Your ${RB} is <b>legendary</b> and can’t be blocked by creatures with greater power.`, `Whenever your ${RB} attacks, draw a card, then discard a card.`,
  `Whenever your ${RB} becomes blocked by a creature, that creature’s controller sacrifices it at end of combat.`, `Whenever your ${RB} deals combat damage to a player, each opponent loses 3 life.`];
const bulb = '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#1b1c21" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17.5c0-2-3-3.6-3-7.5a6 6 0 0 1 12 0c0 3.900-3 5.500-3 7.500z"/><path d="M9.800 21.500h4.400"/></svg>';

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

export default ctx => {
  const from = ctx.start('b-ring') - .05, to = ctx.start('how') - .06, choose = ctx.word('tip', 'choose'), swap = ctx.word('tip', 'and') - .35, legend = ctx.word('tip', 'legendary');
  let dim, card, ring, glow, first, mark, second, rows, sheen;
  return {
    from, to,
    mount(root) {
      dim = el(root, 'position:absolute;inset:0;background:#08090c');
      card = el(root, 'position:absolute;left:60px;top:620px;width:960px;height:770px;border-radius:38px;padding:4px;background:linear-gradient(155deg,#ffe49a,#c48f2b 30%,#8a611a 55%,#e9b949 80%,#fbe08f);box-shadow:0 34px 90px #000c;transform-origin:50% 60%');
      const face = el(card, 'position:relative;width:100%;height:100%;border-radius:34px;overflow:hidden;background:linear-gradient(#31343c,#22242a 45%,#1d1f24)');
      glow = el(face, 'position:absolute;right:-110px;top:-200px;width:560px;height:560px;background:radial-gradient(closest-side,#e9b94955,#e9b94900)');
      el(face, 'position:absolute;left:40px;top:28px;height:54px;display:flex;align-items:center;gap:8px;padding:0 20px 0 12px;border-radius:27px;background:var(--gold);color:#1b1c21;font:800 38px/54px Text;letter-spacing:3px', bulb + 'TIP');
      el(face, 'position:absolute;left:40px;top:86px;font:82px/92px Title;white-space:nowrap', 'The Ring tempts you');
      ring = el(face, 'position:absolute;right:18px;top:-14px;width:220px;height:220px', '', 'canvas'); ring.width = ring.height = 440;
      el(face, 'position:absolute;left:40px;right:40px;top:192px;height:3px;background:linear-gradient(90deg,#e9b949,#e9b94922)');
      first = el(face, 'position:absolute;left:40px;top:220px;width:850px;font:700 58px/1.36 Text', `As the Ring tempts you, you get an emblem named The Ring if you don’t have one. Then your emblem gains its next ability and `);
      mark = el(first, 'color:var(--ink)', `you choose a creature you control to become or remain your ${RB}.`, 'span');
      second = el(face, 'position:absolute;left:22px;top:204px;width:904px');
      rows = levels.map((s, i) => {
        const r = el(second, `position:relative;padding:${i ? '9px 32px 9px 88px' : '19px 24px 21px 88px'};margin-bottom:${i ? 6 : 12}px;font:700 ${i ? 40 : 45}px/1.08 Text;`);
        r.lit = i ? null : el(r, 'position:absolute;inset:0;border-radius:20px;background:linear-gradient(90deg,#e9b94940,#e9b94914);border:3px solid var(--gold);box-shadow:inset 0 0 40px #e9b94930');
        r.num = el(r, `position:absolute;left:18px;top:${i ? 11 : 20}px;width:52px;height:52px;border-radius:50%;border:3px solid var(--gold);color:var(--gold);text-align:center;font:800 38px/45px Text`, i + 1);
        r.word = el(r, 'position:relative', s); r.key = r.word.querySelector('b'); if (r.key) r.key.style.cssText = 'display:inline-block;font-weight:800';
        return r;
      });
      sheen = el(face, 'position:absolute;top:-100px;width:150px;height:1000px;background:linear-gradient(90deg,#fff0,#fff2,#fff0)');
    },
    draw(t) {
      const gone = ramp(t, to - .24, .24), x = t - from, s = lerp(.72, 1, back(x / .5)) * lerp(1, .94, gone);
      dim.style.opacity = .62 * during(t, from, to, .35, .24);
      card.style.opacity = ramp(t, from, .16) * (1 - gone);
      card.style.transform = `translateY(${lerp(150, 0, out(x / .5)) + gone * 60}px) scale(${s})`;
      drawRing(ring.getContext('2d'), x); ring.style.transform = `scale(${lerp(.2, 1, back((x - .15) / .55))})`;
      glow.style.opacity = .75 + .25 * Math.sin(x * 2.2);
      sheen.style.transform = `translateX(${lerp(-300, 1200, smooth((x - .35) / .9))}px) rotate(14deg)`;
      // The short text; the part the voice says turns gold.
      const away = ramp(t, swap, .22);
      first.style.opacity = ramp(t, from + .2, .3) * (1 - away); first.style.transform = `translateX(${-70 * away}px)`;
      const g = ramp(t, choose - .1, .3); mark.style.color = `rgb(${lerp(244, 255, g)},${lerp(239, 200, g)},${lerp(228, 88, g)})`;
      // The four abilities; the first lights up on the word "legendary".
      const lit = ramp(t, legend - .05, .22);
      rows.forEach((r, i) => {
        const k = ramp(t, swap + .14 + i * .1, .4, out);
        r.style.opacity = k * (i ? lerp(.88, .58, lit) : 1); r.style.transform = `translateX(${lerp(90, 0, k)}px)`;
      });
      const [a] = rows, pop = Math.sin(Math.PI * clamp((t - legend) / .5));
      a.lit.style.opacity = lit; a.num.style.background = lit > .5 ? 'var(--gold)' : 'transparent'; a.num.style.color = lit > .5 ? '#1b1c21' : 'var(--gold)';
      a.key.style.color = lit > .5 ? '#ffd45e' : 'inherit'; a.key.style.transform = `translateY(${-7 * pop}px) scale(${1 + .05 * pop})`;
    }
  };
};
