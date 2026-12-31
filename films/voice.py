"""Speaks the lines of a story, and makes them sound less like a machine: python3 films/voice.py story.mjs out.wav times.json
The voice is Pico, a free voice by SVOX that comes with Linux (package libttspico-utils)."""
import json, os, random, re, subprocess, sys, tempfile, wave
RATE = 48000
# how it should be said, where the voice gets it wrong
SAY = {"Thune": "Thoon", "Krenko": "Krenkoh", "Zulaport": "Zoolaport", "Gravecrawler": "grave crawler", "Loxodon": "Loxo-don", "untaps": "un taps", "Bloodghast": "blood gast",
       "Rakdos": "Rack-doss", "Emrakul": "Emra-kool", "Teferi's": "Tefferies", "Phage": "Fayj", "Hellrider": "hell rider", "Hellkite": "hell kite", "Flickerwisp": "flicker wisp", "Dockside": "dock side", "Extortionist": "ex tortionist", "Pegasus": "Peggasus", "untap": "un tap", "Mogg": "Mog"}
VOICES = {"me": ("en-US", 1.0, .97), "low": ("en-GB", .88, .95), "Ben": ("en-US", .84, .97)}


def run(*a): subprocess.run([*a], check=True, capture_output=True)


def line(text, who, out, seed=0):
    r = random.Random(seed); lang, pitch, speed = VOICES.get(who, VOICES["me"])
    for a, b in SAY.items(): text = re.sub(rf"\b{a}\b", b, text)
    bits = [b for b in re.split(r"(?<=[.!?])\s+", text) if b]; parts = []; d = tempfile.mkdtemp()
    for i, b in enumerate(bits):  # each sentence a little different in pitch and speed, with a breath between
        up = pitch * (1 + r.uniform(-.025, .035)) * (1.03 if b.endswith("!") else 1); sp = speed * r.uniform(.96, 1.05); f = f"{d}/{i}.wav"; short = len(b.split()) < 4
        run("pico2wave", "-l", lang, "-w", f, f'<volume level="80">{b}</volume>'); run("ffmpeg", "-y", "-i", f, "-af", f"silenceremove=1:0:-45dB,areverse,silenceremove=1:0:-45dB,areverse,asetrate=16000*{up:.4f},aresample={RATE},atempo={sp * (.93 if short else 1) / up:.4f},apad=pad_dur={.42 if b[-1] in '!?' else .34 if not short else .28:.2f}", f"{d}/o{i}.wav"); parts.append(f"{d}/o{i}.wav")
    args = [x for p in parts for x in ("-i", p)]
    # warmer and closer: less rumble, more chest and air, even loudness, a small room
    run("ffmpeg", "-y", *args, "-filter_complex", "".join(f"[{i}:a]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1,highpass=f=75,equalizer=f=180:t=q:w=1:g=3,equalizer=f=900:t=q:w=1.2:g=-3,equalizer=f=3200:t=q:w=1:g=2.5,treble=g=4:f=6500,acompressor=threshold=-20dB:ratio=3:attack=8:release=120:makeup=2,aecho=.9:.25:23|37:.12|.08,alimiter=limit=.9[a]", "-map", "[a]", "-ar", str(RATE), "-ac", "1", out)


def speak(lines, out):
    """[(start, end)] of every line"""
    times, data, at = [], [], 0; d = tempfile.mkdtemp()
    for i, l in enumerate(lines):
        f = f"{d}/{i}.wav"; line(l["text"], l["who"], f, i)
        with wave.open(f) as w: n = w.getnframes(); data.append(w.readframes(n))
        gap = max(.25, l.get("pause", .25)); times.append((round(at / RATE, 2), round((at + n) / RATE, 2))); at += n + int(gap * RATE); data.append(b"\0\0" * int(gap * RATE))
    data.append(b"\0\0" * RATE * 2)
    with wave.open(out, "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(b"".join(data))
    # as loud as other videos (-16 LUFS, no peak over -1.5 dB)
    m = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", out, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr; now = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", m)[-1])
    run("ffmpeg", "-y", "-i", out, "-af", f"volume={-16 - now:.2f}dB,alimiter=limit=0.84:level=false:attack=3:release=60", "-ar", str(RATE), "-ac", "1", out + ".loud.wav"); os.replace(out + ".loud.wav", out); return times


if __name__ == "__main__":
    js = f"import({json.dumps('file://' + os.path.abspath(sys.argv[1]))}).then(m=>console.log(JSON.stringify(m.default.lines.map(l=>({{who:l[0],text:l[1],pause:l[3]||.25}})))))"
    lines = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout); json.dump(speak(lines, sys.argv[2]), open(sys.argv[3], "w"))
