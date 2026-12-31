// A pop-up card that explains one rule: a tag, a title, a short text of which the spoken part turns gold, then a numbered list of which one line lights up.
import { back, clamp, during, el, lerp, out, ramp, smooth } from './kit.js';
const bulb = '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#1b1c21" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17.5c0-2-3-3.6-3-7.5a6 6 0 0 1 12 0c0 3.900-3 5.500-3 7.500z"/><path d="M9.800 21.500h4.400"/></svg>';
/** from, to: when it's there. title; text and key (the part that turns gold at goldAt); rows (html, <b> is the word that jumps) that take over at rowsAt; row `lit` lights up at litAt.
 *  icon(canvas context, seconds): a small moving picture in the corner. box: [left, top, width, height]. */
export default ({ from, to, tag = 'TIP', title, text = '', key = '', goldAt = 1e9, rows: list = [], rowsAt = 1e9, lit: which = 0, litAt = 1e9, icon, box: [L, T, W, H] = [60, 620, 960, 770], dark = .62 }) => {
  let dim, card, pic, glow, first, mark, second, rows, sheen;
  return { from, to,
    mount(root) {
      dim = el(root, 'position:absolute;inset:0;background:#08090c');
      card = el(root, `position:absolute;left:${L}px;top:${T}px;width:${W}px;height:${H}px;border-radius:38px;padding:4px;background:linear-gradient(155deg,#ffe49a,#c48f2b 30%,#8a611a 55%,#e9b949 80%,#fbe08f);box-shadow:0 34px 90px #000c;transform-origin:50% 60%`);
      const face = el(card, 'position:relative;width:100%;height:100%;border-radius:34px;overflow:hidden;background:linear-gradient(#31343c,#22242a 45%,#1d1f24)');
      glow = el(face, 'position:absolute;right:-110px;top:-200px;width:560px;height:560px;background:radial-gradient(closest-side,#e9b94955,#e9b94900)');
      el(face, 'position:absolute;left:40px;top:28px;height:54px;display:flex;align-items:center;gap:8px;padding:0 20px 0 12px;border-radius:27px;background:var(--gold);color:#1b1c21;font:800 38px/54px Text;letter-spacing:3px', bulb + tag);
      el(face, 'position:absolute;left:40px;top:86px;font:82px/92px Title;white-space:nowrap', title);
      if (icon) { pic = el(face, 'position:absolute;right:18px;top:-14px;width:220px;height:220px', '', 'canvas'); pic.width = pic.height = 440; }
      el(face, 'position:absolute;left:40px;right:40px;top:192px;height:3px;background:linear-gradient(90deg,#e9b949,#e9b94922)');
      first = el(face, `position:absolute;left:40px;top:220px;width:${W - 110}px;font:700 58px/1.36 Text`, text); mark = el(first, 'color:var(--ink)', key, 'span');
      second = el(face, `position:absolute;left:22px;top:204px;width:${W - 56}px`);
      rows = list.map((s, i) => {
        const on = i === which, r = el(second, `position:relative;padding:${on ? '19px 24px 21px 88px' : '9px 32px 9px 88px'};margin-bottom:${on ? 12 : 6}px;font:700 ${on ? 45 : 40}px/1.08 Text;`);
        r.lit = on ? el(r, 'position:absolute;inset:0;border-radius:20px;background:linear-gradient(90deg,#e9b94940,#e9b94914);border:3px solid var(--gold);box-shadow:inset 0 0 40px #e9b94930') : null;
        r.num = el(r, `position:absolute;left:18px;top:${on ? 20 : 11}px;width:52px;height:52px;border-radius:50%;border:3px solid var(--gold);color:var(--gold);text-align:center;font:800 38px/45px Text`, i + 1);
        r.word = el(r, 'position:relative', s); r.key = r.word.querySelector('b'); if (r.key) r.key.style.cssText = 'display:inline-block;font-weight:800';
        return r;
      });
      sheen = el(face, 'position:absolute;top:-100px;width:150px;height:1000px;background:linear-gradient(90deg,#fff0,#fff2,#fff0)');
    },
    draw(t) {
      const gone = ramp(t, to - .24, .24), x = t - from, s = lerp(.72, 1, back(x / .5)) * lerp(1, .94, gone);
      dim.style.opacity = dark * during(t, from, to, .35, .24); card.style.opacity = ramp(t, from, .16) * (1 - gone);
      card.style.transform = `translateY(${lerp(150, 0, out(x / .5)) + gone * 60}px) scale(${s})`;
      if (pic) { icon(pic.getContext('2d'), x); pic.style.transform = `scale(${lerp(.2, 1, back((x - .15) / .55))})`; }
      glow.style.opacity = .75 + .25 * Math.sin(x * 2.2); sheen.style.transform = `translateX(${lerp(-300, W + 240, smooth((x - .35) / .9))}px) rotate(14deg)`;
      const away = ramp(t, rowsAt, .22); first.style.opacity = ramp(t, from + .2, .3) * (1 - away); first.style.transform = `translateX(${-70 * away}px)`;
      const g = ramp(t, goldAt - .1, .3); mark.style.color = `rgb(${lerp(244, 255, g)},${lerp(239, 200, g)},${lerp(228, 88, g)})`;
      const lit = ramp(t, litAt - .05, .22);
      rows.forEach((r, i) => { const k = ramp(t, rowsAt + .14 + i * .1, .4, out); r.style.opacity = k * (i === which ? 1 : lerp(.88, .58, lit)); r.style.transform = `translateX(${lerp(90, 0, k)}px)`; });
      const a = rows[which]; if (!a) return; const pop = Math.sin(Math.PI * clamp((t - litAt) / .5));
      a.lit.style.opacity = lit; a.num.style.background = lit > .5 ? 'var(--gold)' : 'transparent'; a.num.style.color = lit > .5 ? '#1b1c21' : 'var(--gold)';
      if (a.key) { a.key.style.color = lit > .5 ? '#ffd45e' : 'inherit'; a.key.style.transform = `translateY(${-7 * pop}px) scale(${1 + .05 * pop})`; }
    } };
};
