"""Instruments, room, loudness and the final mix, all made from sums. Used by every film: from studio import sfx.
Say first how long the piece is: sfx.start(seconds). Then put(bus, sound, when, dB, left-right) on a bus made with bus()."""
import functools, wave
import numpy as np
R = 48000; rng = np.random.default_rng(7); N = F = 0
db = lambda x: 10 ** (x / 20)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
tt = lambda s: np.arange(int(s * R)) / R
def start(long, seed=7):
    """The length of the piece in seconds; everything after this fits it."""
    global N, F, rng
    N = int(round(long * R)); F = min(m * 2 ** k for m in (1, 3, 5, 9, 15) for k in range(12, 26) if m * 2 ** k >= N + 3 * R); rng = np.random.default_rng(seed); return N
bus = lambda: np.zeros((2, N))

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

# ---- the mix: voice first, everything else makes way for it
V = -16.0
def limit(x, top):
    p = np.abs(x).max(0); need = np.minimum(1, top / np.maximum(p, 1e-9)); h = 48; q = need[:N // h * h].reshape(-1, h).min(1)
    q = np.min([np.roll(q, k) for k in range(-4, 5)], 0); y, s = [], 1.0
    for a in q: s = a if a < s else s + (a - s) * .012; y.append(s)
    c = np.convolve(np.pad(np.array(y), 4, "edge"), np.ones(5) / 5, "same")[4:-4]; return x * np.interp(np.arange(N), (np.arange(len(c)) + .5) * h, c), min(y)
def mix(voice, music, fx, until=1e9, fade=1.1, aim=-14.8):
    """Puts voice (one channel), music and effects together: music and effects step back while somebody talks. Gives (sound, how hard the limiter worked, loudness of each part, where there is speech)."""
    voice = shape(voice, high(60)); voice *= db(V - gated(power(voice)))
    hop = 480; v = np.sqrt((voice[:N // hop * hop].reshape(-1, hop) ** 2).mean(1) + 1e-12); talk = np.clip((20 * np.log10(v) + 46) / 14, 0, 1)
    ahead = np.max([np.roll(talk, -k) for k in range(8)], 0); g, x = [], 0.0
    for q in ahead: x += (q - x) * (.35 if q > x else .035); g.append(x)
    duck = np.interp(np.arange(N), np.arange(len(g)) * hop, g)
    music = music * db(-7 * duck); fx = fx * db(-5 * duck)
    pv, pm, pf = power(voice), power(music), power(fx); said = pv > 10 ** ((V - 14) / 10); m = said & (np.arange(len(pv)) / 10 < until)
    if pm.max() > 0: gain = 10 * np.log10(pv[m].mean() / pm[m].mean()) - 20; music *= db(gain); pm = pm * 10 ** (gain / 10)
    out = np.stack([voice, voice]) + music + fx; out *= np.clip((N / R - np.arange(N) / R) / fade, 0, 1) ** 1.5; up = 0.0
    for _ in range(2): done, least = limit(out * db(up), db(-2)); up += aim - lufs(done)
    done, least = limit(out * db(up), db(-2)); return done, least, (pv, pm, pf), said
def save(x, path):
    with wave.open(path, "wb") as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((np.clip(x.T, -1, 1) * 32767).round().astype("<i2").tobytes())
def load(path):
    """A sound file as one channel of numbers"""
    import subprocess
    return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(R), "-f", "f32le", "-"], capture_output=True, check=True).stdout, "<f4").astype(float)
