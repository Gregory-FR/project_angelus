"""Music and sounds for a short, all made from sums: python sound.py out/times.json out/voice.wav out/mix.wav [--check]
Everything is placed by the ids and words in the times file, so a new voice only needs a new run."""
import sys, json, wave, subprocess, functools
import numpy as np
R = 48000; rng = np.random.default_rng(7)
db = lambda x: 10 ** (x / 20)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
tt = lambda s: np.arange(int(s * R)) / R

T = json.load(open(sys.argv[1]))
at = lambda i: T[i]["start"]
plain = lambda s: "".join(c for c in s.lower() if c.isalnum())
def word(i, w):
    for x in T[i]["words"]:
        if plain(x[0]).startswith(plain(w)): return x[1]
    print("no word", w, "in", i, "- using its start"); return at(i)
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[2], "-ac", "1", "-ar", str(R), "-f", "f32le", "-"], capture_output=True, check=True).stdout
voice = np.frombuffer(raw, "<f4").astype(float)
LONG = max(T.get("total", 0), len(voice) / R); N = int(round(LONG * R)); voice = np.pad(voice, (0, N - len(voice)))
F = min(m * 2 ** k for m in (1, 3, 5, 9, 15) for k in range(12, 26) if m * 2 ** k >= N + 3 * R)

# ---- tools: filters by spectrum, loudness as broadcasters measure it (K curve, gates)
def shape(x, H, n=None):
    f = F if x.shape[-1] > 8 * R else 2 ** int(np.ceil(np.log2(x.shape[-1] * 2)))
    return np.fft.irfft(np.fft.rfft(x, f) * H(np.fft.rfftfreq(f, 1 / R)), f)[..., :n or x.shape[-1]]
low = lambda c, o=2: lambda f: 1 / np.sqrt(1 + (f / c) ** (2 * o))
high = lambda c, o=2: lambda f: 1 - 1 / np.sqrt(1 + (f / c) ** (2 * o))
def biquad(b, a): return lambda f: np.polyval(b[::-1], z := np.exp(-2j * np.pi * f / R)) / np.polyval(a[::-1], z)
K1 = biquad([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585])
K2 = biquad([1, -2, 1], [1, -1.99004745483398, .99007225036621])
@functools.cache
def ears(n): f = np.fft.rfftfreq(n, 1 / R); return K1(f) * K2(f)
def power(x):
    """loudness power in blocks of 0.1 s"""
    y = np.atleast_2d(np.fft.irfft(np.fft.rfft(x, F) * ears(F), F)[..., :N]); n = y.shape[1] // 4800
    p = (y[:, :n * 4800].reshape(len(y), n, 4800) ** 2).mean(2).sum(0); return p * (2 if len(y) == 1 else 1)
def lufs(x):
    return gated(power(x))
def gated(p):
    p = np.convolve(p, np.ones(4) / 4, "valid"); p = p[p > 10 ** ((-70 + .691) / 10)]; p = p[p > p.mean() / 10]; return -.691 + 10 * np.log10(p.mean())

def put(bus, s, t, gain=0, pan=0):
    i = int(t * R)
    if i < 0: s = s[..., -i:]; i = 0
    s = np.atleast_2d(s)[:, :max(0, bus.shape[1] - i)] * db(gain); a = (pan + 1) * np.pi / 4
    bus[:, i:i + s.shape[1]] += s * np.array([[np.cos(a)], [np.sin(a)]]) * 1.414
def hall(x, long=2.4, dark=2600):
    t = tt(long); ir = rng.standard_normal((2, len(t))) * np.exp(-t * 6 / long) * np.minimum(1, t / .015)
    ir = shape(ir, lambda f: low(dark)(f) * high(180)(f)); ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
    return np.fft.irfft(np.fft.rfft(x, F) * np.fft.rfft(ir, F), F)[:, :N]

# ---- the sounds
def pad(notes, long, bright=1.0):
    n4 = int((long + 1.2) * R / 4); t = np.arange(n4) * 4 / R; out = np.zeros((2, n4))  # low notes only, so made at a quarter of the rate
    for n in notes:
        for side in (0, 1):
            for cents in (-5, 4):
                f = hz(n) * 2 ** ((cents + side * 3) / 1200)
                for h in range(1, 7):
                    if f * h < 1500 * bright: out[side] += np.sin(2 * np.pi * f * h * t + rng.random() * 6.3) * h ** -1.7 / (1 + (f * h / 700 / bright) ** 2) * (1 + .25 * np.sin(2 * np.pi * (.11 + .05 * h) * t + n))
    out *= np.clip(np.minimum(t / 1.1, (long + 1.2 - t) / 1.2), 0, 1) ** .8 / 9
    return np.fft.irfft(np.fft.rfft(out), n4 * 4) * 4
@functools.cache
def pluck(n, d=4.5):
    t = tt(1.4); f = hz(n); return sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * k) for m, a, k in ((1, .7, d), (2, .22, d * 2), (3.01, .1, d * 4), (5.02, .03, d * 7))) * np.minimum(1, t / .004)
def bell(n, d=2.2):
    t = tt(3); f = hz(n); return sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * k * d) for m, a, k in ((.5, .3, .6), (1, .6, 1), (1.19, .15, 1.6), (2.01, .3, 1.8), (2.74, .16, 2.6), (5.4, .06, 5))) * np.minimum(1, t / .003)
def heart(f0=48):
    t = tt(.4); return np.sin(2 * np.pi * np.cumsum(f0 + 60 * np.exp(-t * 35)) / R) * np.exp(-t * 11) * np.minimum(1, t / .004)
def sweep(long, top, lo=300, hi=2600, back=False):
    """moving air: noise whose colour rises to the top moment and falls again"""
    t = tt(long); x = rng.standard_normal((2, len(t))); bands = np.geomspace(lo, hi, 6); p = np.where(t < top, t / top, 1 - (t - top) / (long - top)); out = 0
    for k, c in enumerate(bands): out = out + shape(x, lambda f: np.exp(-(np.log(np.maximum(f, 1) / c) / .32) ** 2)) * np.exp(-((p * 5 - k) / 1.3) ** 2)
    env = p ** 2.2; pan = np.linspace(-.6, .6, len(t)) * (-1 if back else 1); out = out * env * np.stack([1 - pan, 1 + pan]); return out / np.abs(out).max()
def thud():
    t = tt(.6); return np.sin(2 * np.pi * np.cumsum(58 + 95 * np.exp(-t * 28)) / R) * np.exp(-t * 9) * np.minimum(1, t / .003) + .25 * shape(rng.standard_normal(len(t)), low(500)) * np.exp(-t * 40)
def breath(long=1.3):
    t = tt(long); x = rng.standard_normal((2, len(t))); x = shape(x, lambda f: np.exp(-((f - 330) / 110) ** 2) + .6 * np.exp(-((f - 760) / 160) ** 2) + .12 * np.exp(-((f - 2300) / 500) ** 2)); x *= np.minimum(1, t / .25) * np.clip(1 - t / long, 0, 1) ** 1.6; return x / np.abs(x).max()
def tick(n, d=70):
    t = tt(.12); f = hz(n) * (1 + .5 * np.exp(-t * 160)); return (np.sin(2 * np.pi * np.cumsum(f) / R) + .3 * np.sin(4.7 * np.pi * np.cumsum(f) / R) * np.exp(-t * 90)) * np.exp(-t * d) * np.minimum(1, t / .0015)
def rise(long):
    t = tt(long); u = t / long; x = sum(np.sin(2 * np.pi * np.cumsum(hz(n) * 2 ** (-1 + u ** 1.5)) / R + n) for n in (62, 69, 74)) / 3; return x * u ** 2 * np.minimum(1, (long - t) / .05)
def boom():
    t = tt(3); return np.sin(2 * np.pi * np.cumsum(38 + 90 * np.exp(-t * 16)) / R) * np.exp(-t * 1.9) + .35 * np.sin(2 * np.pi * np.cumsum(110 + 90 * np.exp(-t * 20)) / R) * np.exp(-t * 7) + .4 * shape(rng.standard_normal(len(t)), low(900)) * np.exp(-t * 20)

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

# ---- the mix: voice first, everything else makes way for it
V = -16.0; voice = shape(voice, high(60)); voice *= db(V - gated(power(voice)))
hop = 480; v = np.sqrt((voice[:N // hop * hop].reshape(-1, hop) ** 2).mean(1) + 1e-12); talk = np.clip((20 * np.log10(v) + 46) / 14, 0, 1)
ahead = np.max([np.roll(talk, -k) for k in range(8)], 0); g, x = [], 0.0
for q in ahead: x += (q - x) * (.35 if q > x else .035); g.append(x)
duck = np.interp(np.arange(N), np.arange(len(g)) * hop, g)
music *= db(-7 * duck); fx *= db(-5 * duck)
speech = np.stack([voice, voice]); pv, pm, pf = power(voice), power(music), power(fx)
said = pv > 10 ** ((V - 14) / 10); m = said & (np.arange(len(pv)) / 10 < OVER - .1)
music *= db(gain := 10 * np.log10(pv[m].mean() / pm[m].mean()) - 20); pm *= 10 ** (gain / 10)
mix = speech + music + fx; mix *= np.clip((LONG - clock) / 1.1, 0, 1) ** 1.5
def limit(x, top):
    p = np.abs(x).max(0); need = np.minimum(1, top / np.maximum(p, 1e-9)); h = 48; q = need[:N // h * h].reshape(-1, h).min(1)
    q = np.min([np.roll(q, k) for k in range(-4, 5)], 0); y, s = [], 1.0
    for a in q: s = a if a < s else s + (a - s) * .012; y.append(s)
    c = np.convolve(np.pad(np.array(y), 4, "edge"), np.ones(5) / 5, "same")[4:-4]; return x * np.interp(np.arange(N), (np.arange(len(c)) + .5) * h, c), min(y)
AIM, up = -14.8, 0.0
for _ in range(2): done, least = limit(mix * db(up), db(-2)); up += AIM - lufs(done)
done, least = limit(mix * db(up), db(-2))
with wave.open(sys.argv[3], "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((np.clip(done.T, -1, 1) * 32767).round().astype("<i2").tobytes())
print(f"{LONG:.2f} s, {BPM:.2f} bpm, {lufs(done):.1f} LUFS, sample peak {20 * np.log10(np.abs(done).max()):.1f} dB, limiter at most {20 * np.log10(least):.1f} dB")
if "--check" in sys.argv:
    r = lambda p, q: 10 * np.log10(p.mean() / max(q.mean(), 1e-12))
    for i, x in T.items():
        if not isinstance(x, dict): continue
        s = slice(int(x["start"] * 10), int(x["end"] * 10) + 1); k = said[s]
        w = 10 * np.log10((pv / (pm + pf))[s][k].min())
        print(f"{i:10} voice over music {r(pv[s][k], pm[s][k]):5.1f} dB, over effects {r(pv[s][k], pf[s][k]):5.1f}, worst tenth {w:5.1f}")
