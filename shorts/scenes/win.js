// How it ends the game: Zulaport Cutthroat arrives, is read out, drains three opponents from 40 to 0, and the goodbye.
import { clamp, smooth, out, back, lerp, ramp, during, el } from '../kit.js';

const LIFE = 40, FOES = ['Player 2', 'Player 3', 'Player 4'], MEET = [540, 905];
// Every word of the rules text on the card picture: x from, x to, y of its line.
const WORDS = [[[65, 229], [241, 297], [312, 441], [456, 489], [502, 625]], [[67, 196], [209, 267], [281, 395], [409, 480], [494, 566]],
  [[67, 220], [233, 308], [326, 336], [355, 402], [417, 475], [486, 545], [558, 625]], [[70, 80], [98, 154]]].flatMap((l, i) => l.map(([a, b]) => [a, b, 659 + i * 36.7]));
const rnd = n => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };   // the same "chance" every time
const CUT = [[100, 0], [58, 0], [47, 17], [61, 33], [40, 50], [55, 68], [44, 84], [52, 100]].map(p => p[0] + '% ' + p[1] + '%');

export default ctx => {
  const S = ctx.start('win'), add = ctx.word('win', 'Add'), zula = ctx.word('win', 'Zulaport'), read = ctx.start('z-text'), readEnd = ctx.end('z-text'),
    drain = ctx.start('drain'), over = ctx.word('over', 'Game'), bye = ctx.start('outro') - .25, end = ctx.total;
  // When each death happens: slow at first, then faster and faster, the last one exactly on "Game over".
  const first = ctx.word('drain', 'dies'), k = 40, deaths = Array.from({ length: LIFE }, (_, i) => first + (over - first) * Math.log(1 + k * i / (LIFE - 1)) / Math.log(1 + k));
  const said = ctx.words('z-text');
  let cards, dark, marks, flash, sparks, head, plus, title, sub, table, foes, you, count, gameOver, lights, all;

  // Where a card is at time t: [time it has arrived, seconds under way, x, y, width, turn, opacity, ease]
  const place = (e, t, steps) => {
    let p = steps[0].slice(2, 7);
    for (const s of steps.slice(1)) { const x = (s[7] || smooth)(clamp((t - s[0] + s[1]) / s[1])); if (t > s[0] - s[1]) p = p.map((v, i) => lerp(v, s[i + 2], x)); }
    return p;
  };
  const put = (e, [x, y, w, r, o], extra = 1) => { e.style.opacity = clamp(o); e.style.transform = `translate(${x - 372.5}px,${y - 520}px) rotate(${r}deg) scale(${w / 745 * extra})`; };
  const show = (e, o, tr = '') => { e.style.opacity = clamp(o); e.style.transform = tr; };

  const panel = (root, x, y, w, h, name, mine) => {
    const box = el(root, `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`);
    const face = clip => {
      const f = el(box, `position:absolute;inset:0;border-radius:26px;background:linear-gradient(#30333b,#22242a);border:3px solid ${mine ? 'var(--gold)' : '#4b4f5a'};text-align:center;overflow:hidden;${clip ? `clip-path:polygon(${clip})` : ''}`);
      el(f, `position:absolute;left:0;right:0;top:${mine ? 16 : 14}px;font:800 ${mine ? 54 : 46}px/1.2 Text;color:${mine ? 'var(--gold)' : 'var(--ink)'}`, name);
      const n = el(f, `position:absolute;left:0;right:0;top:${mine ? 70 : 62}px;font:${mine ? 210 : 150}px/1 Title;color:var(--ink)`, LIFE);
      const bar = mine ? null : el(el(f, 'position:absolute;left:26px;right:26px;bottom:24px;height:16px;border-radius:8px;background:#15161a;overflow:hidden'), 'height:100%;border-radius:8px;background:var(--red);transform-origin:0 0');
      const hit = el(f, `position:absolute;inset:0;background:${mine ? 'var(--green)' : 'var(--red)'};opacity:0`), grey = el(f, 'position:absolute;inset:0;background:#17181c;opacity:0');
      return { f, n, bar, hit, grey };
    };
    const whole = face(), halves = mine ? [] : [face(['0% 0%', ...CUT.slice(1), '0% 100%'].join()), face([...CUT, '100% 100%'].join())];
    const pop = el(box, `position:absolute;right:${mine ? 60 : -4}px;top:${mine ? 40 : -44}px;font:${mine ? 110 : 84}px/1 Title;color:${mine ? 'var(--green)' : 'var(--red)'};text-shadow:0 4px 14px #000`, mine ? '+1' : '−1');
    return { box, whole, halves, pop, faces: [whole, ...halves] };
  };

  return {
    from: S, to: end + 1,
    mount(root) {
      all = root; root.style.fontVariantNumeric = 'lining-nums';
      flash = el(root, 'position:absolute;left:-60px;top:160px;width:1200px;height:1200px;background:radial-gradient(circle,rgba(255,226,150,.95),rgba(233,185,73,.45) 30%,rgba(233,185,73,0) 68%)');
      cards = {};
      for (const n of ['ratadrabik', 'boromir', 'zulaport']) {
        const c = cards[n] = el(root, 'position:absolute;left:0;top:0;width:745px;height:1040px;border-radius:38px;overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.75);background:#111');
        el(c, 'position:absolute;inset:0;width:100%;height:100%', '', 'img').src = ctx.picture(n + '.png');
        c.red = el(c, 'position:absolute;inset:0;background:#c2251c;opacity:0');
      }
      const z = cards.zulaport;
      dark = el(z, 'position:absolute;left:52px;top:648px;width:640px;height:166px;box-shadow:0 0 0 1200px rgba(8,8,11,.62)');
      marks = WORDS.map(([a, b, y]) => el(z, `position:absolute;left:${a - 5}px;top:${y}px;width:${b - a + 10}px;height:35px;border-radius:7px;background:#ffcf4d;mix-blend-mode:multiply;transform-origin:0 50%`));
      sparks = Array.from({ length: 34 }, (_, i) => el(root, `position:absolute;left:540px;top:760px;width:${8 + 8 * rnd(i)}px;height:${8 + 8 * rnd(i)}px;border-radius:50%;background:#ffd778;box-shadow:0 0 14px #e9b949`));
      const big = 'position:absolute;left:0;width:1080px;text-align:center;text-shadow:0 6px 24px #000;';
      head = el(root, big + 'top:170px;font:118px/1 Title', 'How does that<br>end the game?');
      plus = el(root, big + 'top:190px;font:112px/1 Title;color:var(--gold)', 'Zulaport Cutthroat');

      table = el(root, 'position:absolute;inset:0');
      foes = FOES.map((n, i) => panel(table, 50 + i * 330, 575, 320, 262, n));
      you = panel(table, 190, 1060, 700, 310, 'You', true);
      gameOver = el(root, big + 'top:868px;font:190px/1 Title;color:var(--gold)', 'Game over.');
      // One light from each loser per death; the three melt into one on the way, because you gain just 1.
      lights = Array.from({ length: LIFE * 3 }, () => el(root, 'position:absolute;left:-13px;top:-13px;width:26px;height:26px;border-radius:50%;background:#fff3cf;box-shadow:0 0 12px 5px #ffca55,0 0 34px 12px rgba(226,82,74,.7);visibility:hidden'));
      root.append(gameOver);
      count = el(root, big + 'top:910px;font:800 58px/1.2 Text');
      title = el(root, big + 'top:150px;font:158px/.95 Title', 'Did you know<br><span style="color:var(--gold)">the combo?</span>');
      sub = el(root, big + 'top:1270px;font:800 60px/1.2 Text', 'Tell us in the comments');
    },
    draw(t) {
      const n = deaths.filter(d => t >= d).length, last = n ? deaths[n - 1] : -9, since = t - last, gone = t >= over;
      const fade = 1 - ramp(t, end - .45, .45), leave = 1 - ramp(t, bye - .1, .35);
      // Cards
      const toTable = drain + .1, fan = bye + .75, sway = Math.sin((t - S) * 1.3) * 5;
      const pr = place(0, t, [[0, 1, 285, 900, 420, -5, 0], [S + .55, .55, 285, 815, 440, -4, 1, out], [zula + .25, .5, 215, 800, 390, -11, .75], [read + .1, .45, 40, 860, 340, -16, 0], [toTable - .5, .01, 215, 240, 200, -5, 0], [toTable, .45, 215, 338, 258, -5, 1, out], [fan, .7, 262, 850, 410, -13, 1, back]]);
      const pb = place(0, t, [[0, 1, 795, 900, 420, 5, 0], [S + .7, .55, 795, 815, 440, 4, 1, out], [zula + .25, .5, 865, 800, 390, 11, .75], [read + .1, .45, 1040, 860, 340, 16, 0], [toTable - .5, .01, 865, 240, 200, 5, 0], [toTable, .45, 865, 338, 258, 5, 1, out], [fan, .7, 818, 850, 410, 13, 1, back]]);
      const pz = place(0, t, [[0, 1, 540, 560, 1500, 9, 0], [zula + .22, .3, 540, 830, 600, 0, 1, x => x * x], [read + .35, .7, 535, 420, 1110, 0, 1], [readEnd, Math.max(.5, readEnd - read - .35), 535, 397, 1150, 0, 1, x => clamp(x)], [toTable + .1, .55, 540, 338, 288, 0, 1], [fan, .65, 540, 820, 470, 0, 1, back]]);
      const land = zula + .22, thump = t > land && t < read ? Math.exp(-(t - land) * 9) * Math.sin((t - land) * 34) * .035 : 0;
      const beat = n ? Math.exp(-since * 9) : 0, soft = n > 12 ? .55 : 1;
      pr[1] += sway; pb[1] -= sway; if (t > fan) pz[1] += sway * .6;
      pb[3] += beat * 9 * soft * leave; pz[4] = ramp(t, zula - .08, .1); all.style.opacity = fade;
      put(cards.ratadrabik, pr, 1 + (n && !gone ? .05 * Math.exp(-Math.max(0, since - .12) * 9) * soft : 0)); put(cards.boromir, pb, 1 - .12 * beat * soft * leave); put(cards.zulaport, pz, 1 + thump + .05 * beat * soft * leave);
      cards.boromir.red.style.opacity = .7 * beat * leave;
      // Reading Zulaport's text
      const zoom = Math.min(ramp(t, read - .2, .5), 1 - ramp(t, readEnd + .02, .25)); dark.style.opacity = zoom;
      marks.forEach((m, i) => { const [, a, b] = said[Math.min(i, said.length - 1)]; m.style.opacity = zoom * (t < a - .03 ? 0 : lerp(1, .42, ramp(t, b, .3))); m.style.transform = `scaleX(${clamp((t - a + .03) / Math.min(.16, b - a))})`; });
      // His entrance
      const boom = t - land; show(flash, boom < 0 ? 0 : Math.exp(-boom * 2.6) * (1 - ramp(t, read, .3)), `scale(${.6 + .7 * out(boom / .7)})`);
      sparks.forEach((s, i) => { const a = rnd(i + 50) * 6.283, d = (330 + 420 * rnd(i + 90)) * out(boom / 1.3); show(s, boom < 0 ? 0 : 1 - ramp(boom, .35 + .5 * rnd(i), .4), `translate(${Math.cos(a) * d}px,${Math.sin(a) * d * 1.1 + 90 * boom * boom}px)`); });
      show(head, Math.min(ramp(t, S + .1, .4), 1 - ramp(t, add - .05, .25)), `translateY(${(1 - ramp(t, S + .1, .5, out)) * 40}px)`);
      show(plus, Math.min(ramp(t, land, .2), 1 - ramp(t, read - .3, .3)), `scale(${lerp(1.35, 1, ramp(t, land, .35, out))})`);
      // The table
      const shown = t > drain - .3 && t < bye + .4; table.style.visibility = shown ? 'inherit' : 'hidden';
      if (shown) {
        const crack = ramp(t, over + .3, .6, out);
        foes.forEach((f, i) => {
          const into = ramp(t, drain + .05 + i * .1, .5, back), jolt = gone ? 0 : beat * 7 * soft;
          show(f.box, Math.min(into * 1.5, leave), `translate(${Math.sin(since * 60 + i) * jolt}px,${(1 - into) * 120}px)`);
          f.faces.forEach((c, j) => {
            c.f.style.visibility = (j ? crack > 0 : !crack) ? 'inherit' : 'hidden'; c.n.textContent = LIFE - n; c.bar.style.transform = `scaleX(${1 - n / LIFE})`;
            c.hit.style.opacity = gone ? .9 * Math.exp(-since * 5) : .4 * beat; c.n.style.color = gone ? '#8b8d95' : LIFE - n <= 10 ? 'var(--red)' : 'var(--ink)'; c.grey.style.opacity = .5 * crack;
            if (j) c.f.style.transform = `translate(${(j > 1 ? 7 : -7) * crack}px,${(j > 1 ? 26 : 6) * crack}px) rotate(${(j > 1 ? 5 : -3) * crack}deg)`;
          });
          show(f.pop, n && !gone ? 1 - ramp(since, .2, .4) : 0, `translateY(${-24 * out(since / .5)}px)`);
        });
        const into = ramp(t, drain + .35, .5, back); show(you.box, Math.min(into * 1.5, leave), `translateY(${(1 - into) * 120}px) scale(${1 + .025 * beat * soft + .05 * during(t, over, end, .4)})`);
        you.whole.n.textContent = LIFE + n; you.whole.n.style.color = n ? 'var(--green)' : 'var(--ink)'; you.whole.hit.style.opacity = .22 * beat; show(you.pop, n && !gone ? 1 - ramp(since, .2, .4) : 0, `translateY(${-24 * out(since / .5)}px)`);
        const c = `Boromir died <span style="color:var(--gold)">${n}</span> time${n === 1 ? '' : 's'}`; if (count.innerHTML !== c) count.innerHTML = c;
        show(count, Math.min(ramp(t, first, .15), 1 - ramp(t, over - .05, .12)));
      } else show(count, 0);
      show(gameOver, Math.min(ramp(t, over, .08), leave), `scale(${lerp(1.7, 1, ramp(t, over, .28, out))})`);
      lights.forEach((l, i) => {
        const d = deaths[i / 3 | 0], x = (t - d) / .6, on = x > 0 && x < 1 && t < bye; l.style.visibility = on ? 'inherit' : 'hidden'; if (!on) return;
        const a = smooth(x / .55), b = smooth((x - .5) / .5), fx = 210 + i % 3 * 330;
        l.style.opacity = Math.min(1, x * 8, (1 - x) * 5); l.style.transform = `translate(${lerp(fx, MEET[0], a)}px,${lerp(lerp(770, MEET[1], a * a), 1068, b)}px) scale(${1 + .4 * b})`;
      });
      // Goodbye
      const hi = ramp(t, bye + .2, .55, back); show(title, ramp(t, bye + .2, .3), `scale(${lerp(.8, 1, hi)})`);
      show(sub, ramp(t, bye + 1.1, .4), `translateY(${(1 - ramp(t, bye + 1.1, .5, out)) * 30}px)`);
    },
  };
};
