// "How it works": our own overview with a camera gliding over it, and above it the same step played out with cards.
import { clamp, smooth, out, back, lerp, ramp, during, el } from '../../studio/kit.js';
const IW = 1926, IH = 1252, TOP = 706, H = 702;               // the graphic, and the window it is seen through (1080 x 702, same shape)
const CW = 308, CH = 430, CY = 140, RX = 60, SX = 420;        // cards: Ratadrabik's place and Boromir's place
const GX = 825, GY = 196, GW = 160, MID = 905;                // graveyard, and the middle of the right column
/** Our own overview: what you need, the steps, what you get. In the graphic's own pixels. */
function drawn(map) {
  const line = (x, y, text, size = 38, more = '') => el(map, `position:absolute;left:${x}px;top:${y - size * .75}px;white-space:nowrap;font:700 ${size}px/1.5 Text;color:#f1eee6;${more}`, text);
  const dot = (x, y, text) => el(map, `position:absolute;left:${x - 25}px;top:${y - 25}px;width:50px;height:50px;border-radius:50%;background:var(--gold);color:#1d1808;text-align:center;font:800 34px/49px Text;font-variant-numeric:lining-nums`, text);
  const head = (x, text, sub) => { line(x, 78, text, 74, 'font-family:Title;color:var(--gold)'); line(x, 148, sub, 34, 'color:#a9adb8'); };
  const wire = (x, a, b) => el(map, `position:absolute;left:${x - 2}px;top:${a}px;width:4px;height:${b - a}px;background:#6b6652`);
  for (const [x, w] of [[14, 598], [664, 598], [1314, 598]]) el(map, `position:absolute;left:${x}px;top:14px;width:${w}px;height:${IH - 28}px;border-radius:26px;background:#23262d;border:2px solid #3c404a`);
  head(66, 'You need', 'On the battlefield'); head(716, 'Steps', 'How it goes round'); head(1366, 'You get', 'As often as you like');
  dot(90, 301, '✓'); line(130, 277, 'Ratadrabik of Urborg and'); line(130, 336, 'Boromir on the battlefield.');
  wire(741, 257, 1155); dot(741, 257, 1); line(780, 232, 'Sacrifice Boromir to his'); line(780, 291, 'own ability.');
  dot(741, 526, 2); ['A legendary creature died,', 'so Ratadrabik triggers and', 'makes a token that’s a copy', 'of Boromir. It’s a 2/2 Zombie', 'as well, but it isn’t', 'legendary.'].forEach((l, i) => line(780, 382 + i * 59.4, l));
  dot(741, 915, 3); ['Boromir’s ability resolves.', 'The Ring tempts you: choose', 'the new Boromir as your', 'Ring-bearer. A Ring-bearer', 'is legendary, so he can', 'come back again.'].forEach((l, i) => line(780, 771 + i * 59.4, l));
  dot(741, 1155, 4); line(780, 1158, 'Repeat.');
  wire(1391, 272, 576); [[272, 'Creatures dying'], [364, 'Creatures entering'], [455, 'Creatures leaving'], [576, 'Creatures sacrificed']].forEach(([y, l]) => { dot(1391, y, '∞'); line(1432, y + 3, l); });
}

export default ctx => {
  const S = ctx.start, W = ctx.word, from = S('how'), to = S('win');
  // [when, zoom, left, top (in the graphic's own pixels), lit part x, y, w, h]
  const cam = [
    [from, 1080 / IW, 0, 0, 0, 0, IW, IH],
    [W('how', 'You'), 1.7, 0, 0, 44, 236, 520, 142],
    [S('s1') - .2, 1.6, 655, 28, 702, 203, 524, 120],
    [S('s2') - .2, 1.6, 655, 312, 702, 352, 524, 356],
    [S('s3') - .2, 1.62, 655, 698.5, 702, 742, 524, 356],
    [S('s4') - .2, 1.6, 655, 812, 702, 1122, 524, 72],
    [S('results') - .3, 1.7, 1291, 24, 1348, 243, 500, 393],
    [S('results') + .75, 1.7, 1291, 234, 1348, 243, 500, 393]];
  const tSac = W('s1', 'Sacrifice'), tRat = W('s2', 'Ratadrabik'), tTok = W('s2', 'token'), tTwo = W('s2', 'two', 1), tNot = W('s2', 'not');
  const tRing = W('s3', 'Ring'), tLand = Math.max(tRing + .8, W('s3', 'token')), tLeg = W('s3', 'legendary'), tRep = W('s4', 'Repeat'), tInf = W('results', 'forever');
  const loops = []; for (let a = tRep, d = 1.5; a < to; a += d, d = Math.max(.42, d * .8)) loops.push([a, d]); // each round shorter than the one before
  let e = {};
  const pill = (p, x, y, text, bg, fg) => el(p, `position:absolute;left:${x}px;top:${y}px;transform-origin:0 50%;white-space:nowrap;font:800 40px/50px Text;padding:0 18px;border-radius:12px;background:${bg};color:${fg}`, text);
  const put = (n, o, x = 0, y = 0, s = 1, r = 0, c = '') => { n.style.opacity = clamp(o); n.style.transform = `translate(${x}px,${y}px) ${c} rotate(${r}deg) scale(${s})`; };
  const card = (p, src) => { const n = el(p, `position:absolute;left:0;top:0;width:${CW}px;height:${CH}px;border-radius:16px`, '', src.getContext ? 'div' : 'img'); if (src.getContext) { src.style.cssText = 'width:100%;height:100%;display:block'; n.append(src); } else n.src = src.src; return n; };
  return { from, to,
    async mount(root) {
      const load = async n => { const i = new Image(); i.src = ctx.picture(n); await i.decode(); return i; };
      const [bor, rat] = await Promise.all([load('boromir.png'), load('ratadrabik.png'), document.fonts.load('40px Title')]);
      const paint = (filter, token) => { // the changed cards are painted once
        const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 745; c.height = 1040; g.beginPath(); g.roundRect(0, 0, 745, 1040, 38); g.clip(); g.filter = filter; g.drawImage(bor, 0, 0);
        if (token) { g.filter = 'none'; g.fillStyle = '#b9c7b4'; g.fillRect(58, 592, 558, 44); g.fillRect(596, 934, 90, 42); g.fillStyle = '#10140f'; g.font = '33px Title'; g.fillText('Creature — Human Soldier Zombie', 64, 626); g.font = '46px Title'; g.textAlign = 'center'; g.fillText('2/2', 641, 971);
          g.strokeStyle = '#7fae7c'; g.lineWidth = 16; g.beginPath(); g.roundRect(8, 8, 729, 1024, 34); g.stroke(); }
        return c; };
      e.all = el(root, 'position:absolute;inset:0');
      // the graphic
      e.win = el(e.all, `position:absolute;left:0;top:${TOP}px;width:1080px;height:${H}px;overflow:hidden;background:#353a45;box-shadow:0 0 0 3px #4a5060`);
      e.map = el(e.win, `position:absolute;left:0;top:0;width:${IW}px;height:${IH}px;transform-origin:0 0`);
      drawn(e.map);
      e.lit = el(e.map, 'position:absolute;left:0;top:0;border-radius:16px;box-shadow:0 0 0 3px #e9b949,0 0 0 3000px rgba(18,19,25,.66)');
      // the play above it
      e.title = el(e.all, 'position:absolute;left:0;width:1080px;top:330px;text-align:center;font:150px/1 Title;color:var(--gold)', 'How it works');
      e.grave = el(e.all, 'position:absolute;inset:0', `<div style="position:absolute;left:785px;width:240px;top:138px;text-align:center;font:800 40px/50px Text;color:#a9adb8">Graveyard</div><div style="position:absolute;left:${GX}px;top:${GY}px;width:${GW}px;height:${GW / CW * CH}px;border:3px dashed #5a5f6c;border-radius:12px"></div>`);
      e.glow = el(e.all, `position:absolute;left:${RX}px;top:${CY}px;width:${CW}px;height:${CH}px;border-radius:16px;box-shadow:0 0 0 6px #6fce7b,0 0 46px 14px rgba(111,206,123,.75)`);
      e.rat = card(e.all, rat); e.ratP = pill(e.all, RX + 74, 584, 'triggers!', '#6fce7b', '#10201a');
      e.dead = card(e.all, paint('grayscale(1) brightness(.55)')); e.bor = card(e.all, bor); e.tok = card(e.all, paint('grayscale(.72) sepia(.35) hue-rotate(62deg) saturate(1.25) brightness(.86)', 1));
      e.leg0 = pill(e.all, 0, 584, 'Legendary', 'var(--gold)', '#1d1808'); e.zom = pill(e.all, 0, 584, '2/2 Zombie token', '#8fb28b', '#10201a');
      e.not = pill(e.all, 0, 642, 'Not legendary', 'var(--red)', '#fff'); e.leg = pill(e.all, 0, 642, 'Ring-bearer: legendary', 'var(--gold)', '#1d1808');
      for (const n of [e.leg0, e.zom, e.not, e.leg]) { n.style.left = SX + CW / 2 + 'px'; n.style.transformOrigin = '50% 50%'; n.mid = 'translateX(-50%)'; }
      e.wait = el(e.all, 'position:absolute;left:775px;width:260px;top:642px;text-align:center;font:800 40px/50px Text;color:var(--gold)', 'The Ring waits');
      e.ring = el(e.all, 'position:absolute;left:-115px;top:-115px;width:230px;height:230px', `<svg viewBox="0 0 230 230"><defs><linearGradient id="hg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".35" stop-color="#e9b949"/><stop offset=".62" stop-color="#9a6a14"/><stop offset="1" stop-color="#ffdf85"/></linearGradient></defs><circle cx="115" cy="115" r="98" fill="none" stroke="#2a1c04" stroke-opacity=".7" stroke-width="30"/><circle cx="115" cy="115" r="98" fill="none" stroke="url(#hg)" stroke-width="24"/><circle cx="115" cy="115" r="103" fill="none" stroke="#fff6cf" stroke-opacity=".6" stroke-width="3"/></svg>`);
      e.cnt = el(e.all, 'position:absolute;left:785px;width:240px;top:440px;text-align:center;font:800 42px/50px Text;color:var(--ink)', '<div>Deaths</div>');
      e.num = el(e.cnt, 'font:120px/130px Title;color:var(--gold);transform-origin:50% 50%');
      e.inf = el(e.cnt, 'position:absolute;left:10px;top:56px;width:220px', '<svg viewBox="0 0 220 120"><path d="M110 60C86 26 70 16 52 16a44 44 0 0 0 0 88c18 0 34-10 58-44s40-44 58-44a44 44 0 0 1 0 88c-18 0-34-10-58-44z" fill="none" stroke="#e9b949" stroke-width="18" stroke-linejoin="round"/></svg>');
    },
    draw(t) {
      put(e.all, 1 - ramp(t, to - .3, .28));
      // camera
      let k = 0; while (k < cam.length - 1 && t >= cam[k + 1][0]) k++;
      const p = k ? ramp(t, cam[k][0], .75) : 0, a = cam[Math.max(0, k - 1)], b = cam[k], v = b.map((x, i) => k ? lerp(a[i], x, p) : x);
      e.win.style.transform = `translateX(${lerp(1100, 0, ramp(t, from, .7, out))}px)`;
      e.map.style.transform = `scale(${v[1]}) translate(${-v[2]}px,${-v[3]}px)`;
      Object.assign(e.lit.style, { left: v[4] + 'px', top: v[5] + 'px', width: v[6] + 'px', height: v[7] + 'px', opacity: k > 1 ? 1 : k ? p : 0 });
      // the two cards arrive
      const tCards = W('how', 'You'), inR = ramp(t, tCards + .25, .6, back), inB = ramp(t, tCards + .45, .6, back);
      put(e.title, during(t, from + .1, tCards + .3, .5, .3), 0, lerp(40, 0, ramp(t, from + .1, .6, out)));
      put(e.grave, ramp(t, tCards + .8, .4));
      // which round are we in?
      let n = -1; while (n < loops.length - 1 && t >= loops[n + 1][0]) n++;
      const q = n < 0 ? 0 : clamp((t - loops[n][0]) / loops[n][1]), sees = n < 0 ? during(t, tRat - .1, tTwo + .6, .3, .5) : smooth((q - .22) / .15) * (1 - smooth((q - .6) / .25));
      put(e.rat, inR * 3, RX, CY + lerp(60, 0, inR), 1 + .025 * sees); put(e.glow, sees, 0, 0, 1 + .025 * sees); put(e.ratP, n < 0 ? sees : 0);
      // step 1: Boromir himself tips over and falls into the graveyard
      const tip = ramp(t, tSac, .35), fall = ramp(t, tSac + .35, .75), x = lerp(SX, GX - (CW - GW) / 2, fall), y = lerp(CY, GY - (CH - GW / CW * CH) / 2, fall) + 90 * Math.sin(Math.PI * fall), s = lerp(1, GW / CW, fall), r = 13 * tip * (1 - fall);
      put(e.dead, t > tSac + .35 ? 1 : 0, x, y, s, r); put(e.bor, inB * 3 * (1 - ramp(t, tSac + .5, .6)), x, y + lerp(60, 0, inB), s, r);
      put(e.leg0, ramp(t, tCards + .9, .3) * (1 - tip), 0, 0, 1, 0, e.leg0.mid);
      // steps 2 and 3 with the token, then again and again
      const born = n < 0 ? ramp(t, tTok - .15, .7, out) : smooth((q - .32) / .26), dying = n < 0 ? 0 : smooth(q / .3), old = n >= 0 && q < .31;
      if (old) put(e.tok, 1 - dying, SX + 40 * dying, CY + 70 * dying, 1 - .18 * dying, 13 * dying);
      else put(e.tok, born, lerp(RX + 120, SX, born), CY, lerp(.55, 1, born));
      const g = n < 0 ? ramp(t, tRing, tLand - tRing) : old ? 1 : smooth((q - .62) / .26), worn = n < 0 ? ramp(t, tLeg - .1, .3) : old ? 1 - dying * 2 : smooth((q - .78) / .2), here = n < 0 ? ramp(t, tTwo - .1, .3) : old ? 1 - dying * 4 : smooth((q - .45) / .15);
      const pop = v => lerp(.8, 1, back(v));
      put(e.zom, here, 0, 0, pop(here), 0, e.zom.mid);
      put(e.not, (n < 0 ? ramp(t, tNot - .1, .3) : old ? 0 : here) * (1 - clamp(worn * 2)), 0, 0, 1, 0, e.not.mid);
      put(e.leg, worn * 2 - 1, 0, 0, pop(worn), 0, e.leg.mid);
      // the Ring: its ability waits from step 1 on, and is only carried out in step 3
      const tW = tSac + 1.1, w = ramp(t, tW, .5, back), breathe = .03 * Math.sin((t - tW) * 3) * (1 - g);
      if (n < 0) put(e.ring, w * 2, lerp(MID, SX + CW / 2, g), lerp(565, CY + 142, g), lerp(.52 * w, .82, g) + breathe, -90 * g);
      else put(e.ring, old ? 1 - dying : clamp(g * 2), old ? SX + CW / 2 + 40 * dying : SX + CW / 2, CY + 142 + (old ? 70 * dying : 0), old ? .82 - .15 * dying : lerp(1.3, .82, g), old ? 0 : -60 * (1 - g));
      put(e.wait, ramp(t, tW + .2, .3) * (1 - ramp(t, tRing - .1, .3)));
      // deaths: one so far, then one for each round, then no longer countable
      const inf = ramp(t, tInf - .1, .4, back), run = clamp((t - S('results')) / (tInf - S('results'))), c = 1 + (n < 0 ? 0 : n + (q > .15)), num = Math.round(run > 0 ? c + 990 * run ** 3 : c), since = n < 0 ? 9 : t - loops[n][0];
      put(e.cnt, ramp(t, tRep - .4, .35)); if (e.num.textContent !== '' + num) e.num.textContent = num;
      put(e.num, 1 - inf * 2, 0, 0, 1 + .12 * Math.exp(-since * 7)); put(e.inf, inf * 2, 0, 0, lerp(.6, 1, inf) + .03 * Math.sin((t - tInf) * 5) * clamp(t - tInf));
    } };
};
