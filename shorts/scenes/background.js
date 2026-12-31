// Dark, blurred, slowly drifting art of whichever card is being talked about.
import { el, ramp } from '../../studio/kit.js';
export default ctx => {
  const plan = [[-9, 'ratadrabik'], [ctx.word('names', 'Boromir') - .3, 'boromir'], [ctx.start('r-name') - .3, 'ratadrabik'], [ctx.start('b-name') - .4, 'boromir'],
    [ctx.start('s2') - .2, 'ratadrabik'], [ctx.start('s3') - .2, 'boromir'], [ctx.start('win') - .3, 'zulaport']];
  const art = {};
  return {
    from: -1, to: 1e9,
    async mount(root) {
      root.style.background = 'var(--bg)'; root.style.isolation = 'isolate';
      for (const n of ['ratadrabik', 'boromir', 'zulaport']) {
        const i = new Image(); i.src = ctx.picture(n + '-art.jpg'); await i.decode();
        const c = art[n] = el(root, 'position:absolute;left:-135px;top:-240px;width:1350px;height:2400px;opacity:0', '', 'canvas'), g = c.getContext('2d');
        c.width = 270; c.height = 480; g.filter = 'blur(9px) saturate(1.25)';
        const w = 540 * i.width / i.height; g.drawImage(i, (270 - w) / 2, -30, w, 540);
      }
      el(root, 'position:absolute;inset:0;z-index:9;background:radial-gradient(ellipse 75% 55% at 50% 42%,rgba(16,17,22,.36),rgba(14,15,19,.76))');
    },
    draw(t) {
      let k = plan.length - 1; while (k && t < plan[k][0]) k--;
      const now = plan[k][1], was = k ? plan[k - 1][1] : '';
      Object.entries(art).forEach(([n, c], i) => {
        c.style.opacity = n === now ? ramp(t, plan[k][0], .9) : n === was ? 1 : 0;
        c.style.zIndex = n === now ? 2 : 1;
        c.style.transform = `translate(${55 * Math.sin(t / 9 + i * 2)}px,${70 * Math.cos(t / 11 + i)}px) scale(${1.06 + .04 * Math.sin(t / 13 + i)})`;
      });
    },
  };
};
