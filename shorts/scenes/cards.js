// The title with both cards, then each card full screen and zoomed in on its text while it is read.
import { el, lerp, clamp, ramp, out, back, during } from '../../studio/kit.js';
import { mix, place } from '../../studio/camera.js';
import { card, reading } from '../../studio/reader.js';
// Which spoken lines read which card
const READ = { ratadrabik: [{ id: 'r-name', name: true }, { id: 'r-ward' }, { id: 'r-others' }, { id: 'r-dies' }, { id: 'r-except' }], boromir: [{ id: 'b-name', name: true }, { id: 'b-vig' }, { id: 'b-counter' }, { id: 'b-sac' }, { id: 'b-ring' }] };
export default async ctx => {
  const words = Object.fromEntries(await Promise.all(Object.keys(READ).map(async n => [n, reading(await ctx.layout(n), READ[n], ctx.words)])));
  const S = ctx.start, E = ctx.end, end = S('how'), cards = {};
  // A pose: which point of the picture (x, y) is at which point of the screen (X, Y), scale, turn, visibility.
  const whole = [372, 520, 540, 765, 1.215, 0, 1], text = [372, 800, 540, 965, 1.525, 0, 1];
  const tR = S('r-name') - .3, tB = S('b-name') - .2;
  const pair = (t, side, a, b) => { // the opening: slam in, float, lift when named
    const k = lerp(.35, 1, back((t + .05) / .5)), lift = during(t, a - .12, b, .35, .35), x = (side < 0 ? 335 : 735) - side * 14 * lift, y = side < 0 ? 935 : 985;
    return [372, 520, x + side * 620 * (1 - k) + 6 * Math.sin(t * .9 + side), y + 260 * (1 - k) - 34 * lift + 9 * Math.sin(t * 1.1 + side * 2), .75 + .012 * t + .075 * lift, side * (8 - 4 * lift) + side * 14 * (1 - k), 1];
  };
  const read = (t, first, last) => mix(text, [372, 822, 540, 985, 1.59, 0, 1], clamp((t - first) / (last - first)));
  const pose = {
    ratadrabik(t) {
      let p = pair(t, -1, S('names'), ctx.word('names', 'Boromir'));
      p = mix(p, mix(whole, [372, 520, 540, 765, 1.24, 0, 1], clamp((t - tR) / 2)), ramp(t, tR, .65));
      p = mix(p, read(t, S('r-ward'), E('r-except')), ramp(t, S('r-ward') - .75, .8));
      p = mix(p, whole, ramp(t, E('r-except') + .02, .5));
      return mix(p, [372, 520, -560, 820, 1, -14, 1], ramp(t, tB, .5));
    },
    boromir(t) {
      let p = pair(t, 1, ctx.word('names', 'Boromir'), E('names') + .2);
      p = mix(p, [372, 520, 1650, 900, 1, 18, 1], ramp(t, tR, .5));
      p = mix(p, mix(whole, [372, 520, 540, 765, 1.24, 0, 1], clamp((t - tB) / 2)), ramp(t, tB, .6, out));
      p = mix(p, read(t, S('b-vig'), E('b-sac')), ramp(t, S('b-vig') - .75, .8));
      p = mix(p, mix([372, 847, 540, 480, 1.56, 0, 1], [372, 847, 540, 480, 1.62, 0, 1], clamp((t - S('b-ring')) / (end - S('b-ring')))), ramp(t, S('b-ring') - .25, .55));
      return mix(p, [372, 520, 540, 600, .9, 0, 0], ramp(t, end - .4, .4));
    },
  };
  let title, heads;
  return {
    from: -1, to: end,
    mount(root) {
      root.style.isolation = 'isolate';
      for (const n of ['ratadrabik', 'boromir']) {
        cards[n] = card(root, ctx.picture(n + '.png'), words[n], { dim: .52 });
      }
      title = el(root, 'position:absolute;left:0;top:138px;width:1080px;text-align:center;font:700 158px/.86 Title;text-shadow:0 6px 30px rgba(0,0,0,.85);z-index:5');
      heads = ['Do', 'you', 'know', 'the', 'combo?'].map((w, i) => { const s = el(title, 'display:inline-block;margin:0 17px;' + (i > 2 ? 'font-size:206px;' : '') + (i === 4 ? 'color:var(--gold)' : ''), w, 'span'); if (i === 2) el(title, '', '', 'br'); return s; });
    },
    draw(t) {
      const away = ramp(t, tR, .4), pop = lerp(1.1, 1, out((t + .05) / .4));
      title.style.opacity = 1 - away; title.style.transform = `translateY(${-160 * away}px) scale(${pop})`;
      heads.forEach((h, i) => { const a = ctx.words('hook')[i]?.[1] ?? 0, k = during(t, a - .05, a + .4, .12, .25); h.style.transform = `translateY(${-14 * k}px) scale(${1 + .05 * k})`; });
      const second = ctx.word('names', 'Boromir') - .12, first = S('names') - .12;
      for (const n in cards) {
        const c = cards[n], p = pose[n](t), R = n === 'ratadrabik'; if (p[2] < -500 || p[2] > 1600) p[6] = 0; place(c.box, p);
        c.box.style.zIndex = R ? (t >= first && t < second || t >= tR && t < tB ? 3 : 1) : 2;
        // While one of the two is named, the other steps back a little.
        c.draw(t, { back: .5 * (R ? during(t, second, tR + .3) : during(t, first, second + .3)), until: R ? E('r-except') + .35 : end, dark: R ? .52 : lerp(.52, .3, ramp(t, S('b-ring'), .5)) });
      }
    },
  };
};
