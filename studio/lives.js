// Life totals as panels: they jump, turn red or green, and a player who is out cracks in two.
import { clamp, during, el, out, ramp } from './kit.js';
const CUT = [[100, 0], [58, 0], [47, 17], [61, 33], [40, 50], [55, 68], [44, 84], [52, 100]].map(p => p[0] + '% ' + p[1] + '%');
const show = (e, o, tr = '') => { e.style.opacity = clamp(o); e.style.transform = tr; };
/** box: [left, top, width, height]; mine: the player it's about (bigger, gold edge). */
export function panel(root, { box: [x, y, w, h], name, life, mine = false, colour, full = life }) {
  const box = el(root, `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`);
  const face = clip => {
    const f = el(box, `position:absolute;inset:0;border-radius:26px;background:linear-gradient(#30333b,#22242a);border:3px solid ${mine ? 'var(--gold)' : '#4b4f5a'};text-align:center;overflow:hidden;${clip ? `clip-path:polygon(${clip})` : ''}`);
    el(f, `position:absolute;left:0;right:0;top:${mine ? 16 : 14}px;font:800 ${mine ? 54 : 46}px/1.2 Text;color:${colour || (mine ? 'var(--gold)' : 'var(--ink)')}`, name);
    const n = el(f, `position:absolute;left:0;right:0;top:${mine ? 70 : 62}px;font:${mine ? 210 : 150}px/1 Title;color:var(--ink)`, life);
    const bar = mine ? null : el(el(f, 'position:absolute;left:26px;right:26px;bottom:24px;height:16px;border-radius:8px;background:#15161a;overflow:hidden'), 'height:100%;border-radius:8px;background:var(--red);transform-origin:0 0');
    const hit = el(f, `position:absolute;inset:0;background:${mine ? 'var(--green)' : 'var(--red)'};opacity:0`), grey = el(f, 'position:absolute;inset:0;background:#17181c;opacity:0');
    return { f, n, bar, hit, grey };
  };
  const whole = face(), halves = mine ? [] : [face(['0% 0%', ...CUT.slice(1), '0% 100%'].join()), face([...CUT, '100% 100%'].join())];
  const pop = el(box, `position:absolute;right:${mine ? 60 : -4}px;top:${mine ? 40 : -44}px;font:${mine ? 110 : 84}px/1 Title;color:${mine ? 'var(--green)' : 'var(--red)'};text-shadow:0 4px 14px #000`, mine ? '+1' : '−1');
  return { box, whole, halves, pop, faces: [whole, ...halves],
    /** life now; since: seconds since it last changed (big when never); change: what it changed by; crack: 0 to 1 once this player is out; soft: smaller jumps when they come fast */
    draw({ life: now, since = 99, change = 0, crack = 0, soft = 1 }) {
      const beat = change ? Math.exp(-since * 9) : 0, dead = now <= 0;
      this.faces.forEach((c, j) => {
        c.f.style.visibility = (j ? crack > 0 : !crack || mine) ? 'inherit' : 'hidden'; c.n.textContent = Math.max(0, now); if (c.bar) c.bar.style.transform = `scaleX(${clamp(now / full)})`;
        c.hit.style.opacity = mine ? .22 * beat : dead ? .9 * Math.exp(-since * 5) : .4 * beat; c.n.style.color = mine ? change ? 'var(--green)' : 'var(--ink)' : dead ? '#8b8d95' : now <= 10 ? 'var(--red)' : 'var(--ink)'; c.grey.style.opacity = .5 * crack;
        if (j) c.f.style.transform = `translate(${(j > 1 ? 7 : -7) * crack}px,${(j > 1 ? 26 : 6) * crack}px) rotate(${(j > 1 ? 5 : -3) * crack}deg)`;
      });
      if (change) this.pop.textContent = (change > 0 ? '+' : '−') + Math.abs(change); show(this.pop, change && (mine || !dead) ? 1 - ramp(since, .2, .4) : 0, `translateY(${-24 * out(since / .5)}px)`); return beat * soft;
    } };
}
