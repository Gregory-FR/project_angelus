"""Small sounds for the triggers, made from scratch: a bell that climbs with every trigger, a low thump for life lost. Script head: 'sounds: yes'."""
import subprocess, wave
import numpy as np
RATE = 48000
SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]  # five notes to the octave: any two sound fine together


def bell(step):
    f = 440 * 2 ** (SCALE[min(step, len(SCALE) - 1)] / 12); t = np.arange(int(RATE * .7)) / RATE
    return sum(a * np.sin(2 * np.pi * f * m * t) * np.exp(-t * d) for m, a, d in ((1, .6, 7), (2.01, .25, 11), (3.02, .12, 17), (5.4, .05, 30))) * np.minimum(1, t / .004)


def thump(n):
    t = np.arange(int(RATE * .35)) / RATE; f = 62 + 70 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 13) * min(1.0, .55 + .06 * n)


def whoosh():
    r = np.random.default_rng(5); t = np.arange(int(RATE * .4)) / RATE; x = r.standard_normal(len(t)); k = np.hanning(90); x = np.convolve(x, k / k.sum(), "same") - np.convolve(x, np.ones(900) / 900, "same"); return x / np.abs(x).max() * np.sin(np.pi * t / .4) ** 2 * .5


def level(path):
    """How loud the talking in a film is: the usual height of its louder moments, 0 to 1"""
    x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], capture_output=True).stdout, "<i2") / 32768; x = x[: len(x) // 800 * 800].reshape(-1, 800)
    return float(np.percentile(np.sqrt((x ** 2).mean(1)), 75)) if len(x) else 0.0


def track(events, long, out, loud=.16):
    """events: [(time, 'bell' | 'thump' | 'whoosh', number)] -> a sound file as long as the film"""
    mix = np.zeros(int(long * RATE) + RATE)
    for t, kind, n in events: s = bell(n) if kind == "bell" else thump(n) if kind == "thump" else whoosh(); i = int(max(0, t) * RATE); s = s[: len(mix) - i]; mix[i:i + len(s)] += s
    mix = np.tanh(mix * loud * 1.6) / 1.6; data = (np.clip(mix, -1, 1) * 32767).astype("<i2")
    with wave.open(out, "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(data[: int(long * RATE)].tobytes())


def heard(cues):
    """What to hear, from a script's cues"""
    out, climb, last = [], 0, -9.0
    for c in sorted(cues, key=lambda c: c["time"]):
        d = c["do"]
        if d.get("skip"): continue
        if d.get("bar"): out.append((c["time"] - .5, "whoosh", 0))
        for i, (_, how, v) in enumerate(d.get("life", ())):
            up = how == "change" and v > 0; kind = "bell" if up else "thump"
            if any(k == kind and abs(t - c["time"]) < .05 for t, k, _ in out): continue
            if up: climb = climb + 1 if c["time"] - last < 4 else 0; last = c["time"]
            out.append((c["time"], kind, climb if up else abs(v)))
    return out
