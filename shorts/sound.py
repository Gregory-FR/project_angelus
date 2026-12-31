"""Music and sounds for a short, all made from sums: python sound.py out/times.json out/voice.wav out/mix.wav [--check]
Everything is placed by the ids and words in the times file, so a new voice only needs a new run."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")); from studio import sfx

T = json.load(open(sys.argv[1]))
at = lambda i: T[i]["start"]
plain = lambda s: "".join(c for c in s.lower() if c.isalnum())
def word(i, w):
    for x in T[i]["words"]:
        if plain(x[0]).startswith(plain(w)): return x[1]
    print("no word", w, "in", i, "- using its start"); return at(i)
voice = sfx.load(sys.argv[2]); LONG = max(T.get("total", 0), len(voice) / sfx.R); N = sfx.start(LONG); voice = np.pad(voice, (0, N - len(voice)))
from studio.sfx import R, bell, boom, breath, db, hall, heart, hz, lufs, pad, pluck, put, rise, shape, sweep, thud, tick, tt, high  # after start(), so they fit the length
rng = sfx.rng

# ---- music: the bars are laid so that one starts exactly at 'over'; the tempo (85 to 90) is chosen so that 's4' falls on a beat too
OVER, S4, WIN, DRAIN = at("over"), at("s4"), at("win"), at("drain")
BPM = min(np.arange(85, 90.01, .05), key=lambda b: abs((x := (OVER - S4) * b / 60) - round(x)) + .002 * abs(b - 88)); BEAT = 60 / BPM; BAR = 4 * BEAT
CHORDS = [(38, 50, 57, 64, 65), (34, 50, 58, 62, 65), (31, 50, 55, 58, 65), (33, 52, 57, 62, 64)]  # D minor with a ninth, B flat, G minor seven, A: never quite at rest
TUNE = [(74, 69, 77, 76), (74, 70, 77, 69), (74, 70, 77, 79), (76, 69, 74, 73)]
def build(t):  # 0 calm, 1 at full tension
    if S4 <= t < WIN: return .25 + .55 * (t - S4) / (WIN - S4)
    if DRAIN <= t < OVER: return .4 + .6 * (t - DRAIN) / (OVER - DRAIN)
    return 0
dry, wet = np.zeros((2, N)), np.zeros((2, N)); PADS = [(pad(c, 2 * BAR), pad(c, 2 * BAR, 2.2)) for c in CHORDS]
bars = int(np.ceil(OVER / BAR)); bars += bars % 2
for b in range(bars):
    t0 = OVER - (bars - b) * BAR; c = ((b - bars) // 2) % 4
    if b % 2 == 0:
        put(dry, PADS[c][0], t0, -3); put(wet, PADS[c][0], t0, -7); k = build(t0 + BAR)
        if k: put(dry, PADS[c][1], t0, -9 + 6 * k)
    for s in range(16):
        t = t0 + s * BEAT / 4
        if t < .2: continue
        k = build(t); n = TUNE[c][(s // 4 + b) % 4]
        if k:
            n = CHORDS[c][1 + (s * 3 + b) % 4] + 12
            if s % 2 == 0 or k > .55: put(dry, pluck(n, 9), t, -14 + 8 * k, .5 * (-1) ** s); put(wet, pluck(n, 9), t, -20 + 6 * k)
            if s % 4 == 0 or (k > .6 and s % 4 == 3): put(dry, heart(), t, -8 + 7 * k)
        elif s in ((0, 6, 11) if b % 2 == 0 else (3, 8)): put(dry, pluck(n), t, -11 - rng.random() * 3, .45 * (-1) ** (s + b)); put(wet, pluck(n), t, -9)
for a, z, g in ((S4, WIN, -15), (DRAIN, OVER, -9)): put(dry, sweep(z - a, (z - a) * .97, 250, 3000), a, g)
music = dry + hall(wet)
music = shape(music, lambda f: (1 - .5 * np.exp(-(np.log(np.maximum(f, 1) / 2200) / .8) ** 2)) * high(35)(f))  # leave room where speech is clearest
clock = np.arange(N) / R
music *= np.clip(clock / .5, 0, 1) * np.clip((OVER - clock) / .012, 0, 1)  # stops dead

# ---- effects
fx, far = np.zeros((2, N)), np.zeros((2, N))
def both(s, t, g, pan=0, room=-9): put(fx, s, t, g, pan); put(far, s, t, g + room, pan)
for k, i in enumerate(("hook", "r-name", "b-name", "win")): both(sweep(.75, .4, back=k % 2), max(0, at(i) - .55), -10, room=-12); put(fx, heart(42), max(.12, at(i) - .12), -9)
for i in ("r-ward", "b-vig"): both(sweep(.8, .55, 200, 1500), at(i) - .62, -11, room=-12)
t = word("b-ring", "Ring")
for k, n in enumerate((74, 77, 81, 84, 86, 89, 93, 96, 98)): both(bell(n, 3.2), t + .055 * k, -25 - .7 * k, .6 * (-1) ** k, -2)
both(sweep(1.3, .5, 2500, 9000), t - .1, -26); put(far, pad((50, 57, 62), 1.2), t - .1, -6)
def dies(t, g): both(thud(), t, g, room=-16); both(breath(), t + .12, g - 8, room=-8)
dies(word("s1", "Sacrifice"), -5); dies(word("results", "dies"), -9)
t = word("s2", "token"); both(rise(.9), t - .85, -13); both(sweep(.95, .85, 400, 5000), t - .85, -18); both(bell(74, 3), t, -17); both(bell(81, 3), t + .03, -21)
t = word("s3", "Ring-bearer"); both(bell(69, 1.3), t, -13, room=-4); both(bell(76, 1.6), t + .02, -20, room=-4)
# The rounds and the deaths come at exactly the moments the pictures use (scenes/how.js "loops", scenes/win.js "deaths")
a, d, k = word("s4", "Repeat"), 1.5, 0
while a < WIN - .1: both(tick(62 + k, 32), a + .15 * d, -15, .3 * (-1) ** k, -10); a += d; d = max(.42, d * .8); k += 1
a, z = at("results"), word("results", "forever")  # the counter that runs away
for k in range(1, 26): both(tick(86 + 5 * (k % 2)), a + (z - a) * (k / 25) ** .5, -25 + 5 * k / 25, .4 * (-1) ** k, -10)
FIRST = word("drain", "dies")
for i in range(40): both(tick(69 + 12 * i / 39, 45), FIRST + (OVER - FIRST) * np.log(1 + 40 * i / 39) / np.log(41), -19 + 5 * i / 39, .25 * (-1) ** i, -10)
both(boom(), OVER, -1, room=-12)
t0 = at("outro"); put(fx, pad((38, 50, 57, 62, 66), max(2, LONG - t0 - .3)), t0 - .35, -16)
for k, n in enumerate((50, 57, 62, 66, 69, 76)): both(pluck(n, 1.8), t0 - .2 + .045 * k, -22, .12 * (k - 2.5), -3)
fx += hall(far, 2.8, 5000)

# ---- the mix
done, least, (pv, pm, pf), said = sfx.mix(voice, music, fx, OVER - .1); sfx.save(done, sys.argv[3])
print(f"{LONG:.2f} s, {BPM:.2f} bpm, {lufs(done):.1f} LUFS, sample peak {20 * np.log10(np.abs(done).max()):.1f} dB, limiter at most {20 * np.log10(least):.1f} dB")
if "--check" in sys.argv:
    r = lambda p, q: 10 * np.log10(p.mean() / max(q.mean(), 1e-12))
    for i, x in T.items():
        if not isinstance(x, dict): continue
        s = slice(int(x["start"] * 10), int(x["end"] * 10) + 1); k = said[s]
        w = 10 * np.log10((pv / (pm + pf))[s][k].min())
        print(f"{i:10} voice over music {r(pv[s][k], pm[s][k]):5.1f} dB, over effects {r(pv[s][k], pf[s][k]):5.1f}, worst tenth {w:5.1f}")
