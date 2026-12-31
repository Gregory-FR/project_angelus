// The title with both cards, then each card full screen and zoomed in on its text while it is read.
import { el, lerp, clamp, ramp, out, back, during } from '../kit.js';
// Where the words are printed (pixels in the 745x1040 picture): top, bottom, left, right, then [spoken line, printed words]. '2/2' is said as two words;
// words joined by '_' may be left out by the voice.
const PRINT = {
  ratadrabik: [[60, 98, 64, 444, ['r-name', 'Ratadrabik of Urborg']], [682, 713, 65, 317, ['r-ward', 'Vigilance, ward (2)']], [726, 758, 65, 668, ['r-others', 'Other Zombies you control have vigilance.']],
    [769, 801, 65, 659, ['r-dies', 'Whenever another legendary creature you']], [801, 833, 65, 676, ['r-dies', 'control dies, create a token that’s a copy of']],
    [833, 865, 65, 672, ['r-dies', 'that creature,'], ['r-except', 'except it’s not legendary and']], [865, 896, 65, 636, ['r-except', 'it’s a 2/2 black Zombie in addition to its']], [897, 929, 65, 386, ['r-except', 'other colors and types.']]],
  boromir: [[60, 98, 64, 592, ['b-name', 'Boromir, Warden of the Tower']], [659, 691, 65, 187, ['b-vig', 'Vigilance']], [700, 731, 65, 615, ['b-counter', 'Whenever an opponent casts a spell, if no']],
    [730, 761, 65, 651, ['b-counter', 'mana was spent to cast it, counter that spell.']], [771, 802, 65, 593, ['b-sac', 'Sacrifice Boromir,_Warden_of_the_Tower:']],
    [801, 832, 65, 677, ['b-sac', 'Creatures you control gain indestructible until']], [831, 862, 65, 223, ['b-sac', 'end of turn.']], [831, 862, 236, 515, ['b-ring', 'The Ring tempts you.']]],
};
const pen = document.createElement('canvas').getContext('2d'); pen.font = '40px serif';
const wide = s => pen.measureText(s).width;
/** Every printed line with the moment each of its words is said and where that word ends on the picture. */
const readings = (ctx, name) => {
  const total = {}, done = {}, said = w => w === '2/2' ? 2 : 1;
  const split = (id, s) => (ctx.words(id).some(w => /^warden/i.test(w[0])) ? s.replace(/_/g, ' ') : s).split(' ');
  for (const l of PRINT[name]) for (const [id, s] of l.slice(4)) for (const w of split(id, s)) total[id] = (total[id] || 0) + said(w);
  return PRINT[name].map(([top, bottom, left, right, ...parts]) => {
    const all = parts.map(p => p[1]).join(' ').replace(/_/g, ' '), words = []; let text = '';
    for (const [id, s] of parts) for (const w of split(id, s)) {
      const spoken = ctx.words(id), n = done[id] || 0, at = k => clamp(Math.round(k * spoken.length / total[id]), 0, spoken.length - 1);
      const x0 = left + (right - left) * wide(text) / wide(all); text += w.replace(/_/g, ' ');
      const a = spoken[at(n)][1], b = spoken[Math.max(at(n), at(n + said(w)) - (n + said(w) < total[id] ? 1 : 0))][2];
      words.push({ a, b, x0, x1: left + (right - left) * wide(text) / wide(all) }); text += ' '; done[id] = n + said(w);
    }
    return { top, bottom, left, right, words, a: words[0].a, b: words.at(-1).b };
  });
};
const mix = (p, q, k) => p.map((v, i) => lerp(v, q[i], k));
export default ctx => {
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
        const box = el(root, 'position:absolute;left:0;top:0;width:745px;height:1040px;transform-origin:0 0;border-radius:38px;box-shadow:0 26px 70px rgba(0,0,0,.7),0 0 0 1.5px rgba(255,255,255,.1)');
        const clip = el(box, 'position:absolute;inset:0;border-radius:38px;overflow:hidden;background:#0b0b0d;isolation:isolate');
        el(clip, 'position:absolute;inset:0;width:745px;height:1040px', '', 'img').src = ctx.picture(n + '.png');
        const mark = el(clip, 'position:absolute;left:0;top:0;height:10px;border-radius:7px;background:#ffd05c;mix-blend-mode:multiply');
        const hole = el(clip, 'position:absolute;border-radius:9px;box-shadow:0 0 0 1400px #0c0d12');
        const shade = el(clip, 'position:absolute;inset:0;background:#0c0d12');
        cards[n] = { box, mark, hole, shade, lines: readings(ctx, n) };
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
        const c = cards[n], [x, y, X, Y, s, r, o] = pose[n](t), R = n === 'ratadrabik', a = r * Math.PI / 180, cos = Math.cos(a) * s, sin = Math.sin(a) * s;
        c.box.style.transform = `matrix(${cos},${sin},${-sin},${cos},${X - cos * x + sin * y},${Y - sin * x - cos * y})`;
        c.box.style.opacity = o; c.box.style.visibility = o < .01 || X < -500 || X > 1600 ? 'hidden' : 'inherit';
        c.box.style.zIndex = R ? (t >= first && t < second || t >= tR && t < tB ? 3 : 1) : 2;
        // While one of the two is named, the other steps back a little.
        c.shade.style.opacity = R ? .5 * during(t, second, tR + .3) : .5 * during(t, first, second + .3);
        // The line being read stays bright; a marker follows the voice.
        let i = 0; while (i < c.lines.length - 1 && t >= c.lines[i + 1].a - .14) i++;
        const l = c.lines[i], next = c.lines[i + 1], p = c.lines[Math.max(0, i - 1)], k = i > 1 ? ramp(t, l.a - .14, .26) : 1, g = q => lerp(p[q], l[q], k);
        const inText = R ? during(t, c.lines[1].a - .4, E('r-except') + .3, .5, .3) : ramp(t, c.lines[1].a - .4, .5) * (1 - ramp(t, end - .4, .3));
        Object.assign(c.hole.style, { left: g('left') - 9 + 'px', width: g('right') - g('left') + 18 + 'px', top: g('top') - 1 + 'px', height: g('bottom') - g('top') + 2 + 'px', opacity: inText * (R ? .52 : lerp(.52, .3, ramp(t, S('b-ring'), .5))) });
        let to = l.left; for (const w of l.words) if (t >= w.a) to = lerp(w.x0, w.x1, clamp((t - w.a + .05) / Math.max(.12, (w.b - w.a) * .8)));
        const stop = next ? Math.min(next.a, l.b + .4) : R ? l.b + .4 : end;
        Object.assign(c.mark.style, { left: l.left - 6 + 'px', width: Math.max(0, to - l.left + 11) + 'px', top: l.top + 1 + 'px', height: l.bottom - l.top - 2 + 'px', opacity: to > l.left ? .8 * clamp(during(t, l.a - .02, stop, .08, .12)) : 0 });
      }
    },
  };
};
