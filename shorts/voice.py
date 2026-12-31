"""Reads an episode aloud like a person reading a card: python3 voice.py episodes/NAME.json out/voice.wav out/times.json
Pico (pico2wave) speaks whole sentences; every pause is set here; the word times are found in the sound itself (pocketsphinx lines words and sound up)."""
import json, os, random, re, subprocess, sys, tempfile, wave
PY = next((p for p in [os.environ.get("ALIGN_PY", ""), os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../venv/bin/python")] if os.path.exists(p)), sys.executable)
HZ, RATE, BASE = 16000, 48000, 117
# name: (how Pico says it, how the aligner hears it)
NAMES = {"Ratadrabik": (r'r\\A:.t@."dr\\A:.bIk', "R AA T AH D R AA B IH K"), "Urborg": (r'"3:.bO:r\\g', "ER B AO R G"), "Boromir": (r'"bO:.r\\@U.mI@r\\', "B AO R OW M IH R"),
         "Boromir's": (r'"bO:.r\\@U.mI@r\\z', "B AO R OW M IH R Z"), "Zulaport": (r'"zu:.l@.pO:r\\t', "Z UW L AH P AO R T"), "Ring-bearer": ("ring bearer", "R IH NG B EH R ER"), "Cutthroat": ("cut-throat", "K AH T TH R OW T")}
# How a line is read. | a small break between word groups, || a longer one, *word* leaned on, _words_ slow, ~words~ lighter and quicker. A line that isn't here is read by its commas.
READ = """Do you know the *combo?*
*Ratadrabik* of Urborg, and *Boromir,* Warden of the Tower.
Vigilance, || ward two.
*Other* Zombies you control have vigilance.
Whenever *another* legendary creature you control | *dies,* || create a token that's a *copy* of that creature,
except it's *not* legendary, || and it's a two two black Zombie | ~in addition to its other colors and types.~
Whenever an opponent casts a spell, || if *no* mana was spent to cast it, || *counter* that spell.
*Sacrifice* Boromir, Warden of the Tower: || Creatures you control | gain *indestructible* until end of turn.
_The *Ring* tempts you._
That means you choose a creature you control | as your *Ring-bearer.* And your Ring-bearer is *legendary.* _Remember that part._
So, how does it *work?* You only need *these* two on the battlefield.
Step one. || *Sacrifice* Boromir.
Step two. || A legendary creature *died,* | so Ratadrabik makes a *token* copy of him. It's a two two Zombie, and it's *not* legendary.
Step three. || Now Boromir's own ability resolves. _The *Ring* tempts you,_ | and you pick the *token.* Your Ring-bearer is legendary, || so Boromir is legendary *again.*
Step four. || *Repeat,* | as often as you like.
Boromir dies, | and comes back, || forever.
So how does that *end* the game? Add *Zulaport* Cutthroat.
Whenever this creature | or another creature you control *dies,* || each opponent loses one life, | and you *gain* one life.
Every time Boromir dies, everybody *else* loses one. And Boromir can die | *all* day.
*Game* over.
So, | did *you* know the *combo?*"""
plain = lambda s: re.sub(r"\s+", " ", re.sub(r"[|*_~]", " ", s).replace(" ,", ",")).strip()
key = lambda s: re.sub(r"[^a-z]", "", s.lower())
READ = {key(l): l for l in READ.split("\n")}
GAP = {"|": .07, ",": .16, "||": .24, ":": .3, ".": .36, "?": .4, "!": .4}


def run(*a): subprocess.run([*a], check=True, capture_output=True)


def sentences(text):
    """[[ (word, slow, strong, light, pause after) ]] one list per sentence"""
    out, cur, slow, strong, light = [], [], 0, 0, 0
    for tok in READ.get(key(text), text).split():
        if set(tok) == {"|"}:
            if cur: cur[-1][4] = tok
            elif out: out[-1][-1][4] = "."
            continue
        a = re.match(r"[*_~]*", tok)[0]; b = re.search(r"[*_~]*$", tok)[0]; w = tok.strip("*_~")
        slow |= "_" in a; strong |= "*" in a; light |= "~" in a
        cur.append([w, slow, strong, light, "," if w[-1] == "," else ":" if w[-1] in ":;" else ""])
        if "_" in b: slow = 0
        if "*" in b: strong = 0
        if "~" in b: light = 0
        if w[-1] in ".!?": cur[-1][4] = w[-1]; out.append(cur); cur = []
    if cur: out.append(cur)
    words = [w[0] for s in out for w in s]; assert words == text.split(), (words, text)
    return out


def markup(s, r):
    sp = BASE * r.uniform(.97, 1.035) * (.93 if len(s) < 4 else 1); pi = 98 * r.uniform(.965, 1.035); out = []; last = None
    for i, (w, slow, strong, light, g) in enumerate(s):
        core = w.rstrip(".,:;!?"); say = NAMES.get(core, (core,))[0]
        if core in NAMES and "@" in say or '"' in say: say = f"<phoneme ph='{say}'/>"
        end = w[-1] if w[-1] in ".!?" else "," if g else ""
        k = (round(sp * (.58 if slow else 1) * (.93 if strong else 1) * (1.06 if light else 1)), round(pi * (1.1 if strong else 1) * (.96 if light else 1)))
        if k != last: out += [f"</pitch></speed>" if last else "", f'<speed level="{k[0]}"><pitch level="{k[1]}">']; last = k
        out.append(say + end + " ")
    return "".join(out).strip() + "</pitch></speed>"


def align(jobs):
    """word starts and ends in seconds, for [(wav, words)]"""
    from pocketsphinx import Decoder
    d = Decoder(lm=None, loglevel="FATAL"); res = []
    for n, p in NAMES.items():
        if n != "Cutthroat": d.add_word(re.sub(r"[^a-z']", "", n.lower()), p[1], True)
    for f, ws in jobs:
        ws = [re.sub(r"[^a-z']", "", w.lower()) for w in ws]; lost = [w for w in ws if not d.lookup_word(w)]
        try:
            assert not lost, f"unknown words {lost}"
            d.set_align_text(" ".join(ws)); d.start_utt(); d.process_raw(open(f, "rb").read()[44:], full_utt=True); d.end_utt()
            got = [(s.start_frame / 100, (s.end_frame + 1) / 100) for s in d.seg() if s.word[0] not in "<["]; assert len(got) == len(ws), "not all words found"
        except Exception as e: print("no word times:", f, e, file=sys.stderr); got = None
        res.append(got)
    return res


def quiet(x, np, least=.035):
    """the silences [(from, to)] in seconds"""
    n = 80; e = np.array([np.sqrt(np.mean(x[i:i + n] ** 2)) for i in range(0, len(x) - n, n)]); q = e < max(.0035, e.max() * .012); out = []; a = None
    for i, v in enumerate([*q, False]):
        if v and a is None: a = i
        if not v and a is not None:
            if (i - a) * n / HZ >= least: out.append((a * n / HZ, i * n / HZ))
            a = None
    return out


def syllables(w): return max(1, len(re.findall(r"[aeiouy]+", re.sub(r"e$", "", w.lower())))) + .4


def main(ep, wav, times):
    import numpy as np
    ep = json.load(open(ep)); d = tempfile.mkdtemp(); r = random.Random(7); todo = []
    for l in ep["lines"]:
        for k, s in enumerate(sentences(l["text"])):
            f = f"{d}/{len(todo)}.wav"; run("pico2wave", "-l", "en-US", "-w", f, markup(s, r)); todo.append((l, k, s, f))
    json.dump([(f, [w[0] for w in s]) for _, _, s, f in todo], open(d + "/jobs", "w"))
    p = subprocess.run([PY, os.path.abspath(__file__), "--align", d + "/jobs"], capture_output=True, text=True); print(p.stderr[-1500:], file=sys.stderr, end="")
    found = json.loads(p.stdout.strip().split("\n")[-1]) if p.returncode == 0 else [None] * len(todo)
    pad = .035; sound = [np.zeros(int(.3 * HZ))]; at = .3; T = {}; weak = 0
    def add(x):
        nonlocal at; sound.append(x); at += len(x) / HZ
    for n, ((l, k, s, f), got) in enumerate(zip(todo, found)):
        with wave.open(f) as w: x = np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32768
        q = quiet(x, np); a = q[0][1] if q and q[0][0] == 0 else 0; b = q[-1][0] if q and q[-1][1] > len(x) / HZ - .03 else len(x) / HZ; inner = [z for z in q if z[0] > a and z[1] < b]
        if not got: weak += 1; tot = sum(syllables(w[0]) for w in s); t = a; got = []; [got.append((t, t := t + (b - a) * syllables(w[0]) / tot)) for w in s]
        got = [list(g) for g in got]; got[0][0] = a; got[-1][1] = b; cuts = []
        for i in range(len(s) - 1):  # where a pause was asked for: the silence nearest to the end of that word
            g = s[i][4]
            m = (got[i][1] + got[i + 1][0]) / 2; near = [z for z in inner if z[0] - .16 < m < z[1] + .16]
            if g and near:
                z = max(near, key=lambda z: z[1] - z[0]); got[i][1], got[i + 1][0] = z; cuts.append((z, GAP[g] * r.uniform(.9, 1.12)))
            elif g: print("no silence after", s[i][0], file=sys.stderr)
        # put the pieces together again with the pauses as wished
        t0, shift, W, j = a, at - a, [], 0; ends = [*cuts, ((b, None), 0)]; pos = a
        for (z0, z1), gap in ends:
            i0 = max(0, int((pos - pad) * HZ)) if pos == a and sound and len(sound) > 1 else int(pos * HZ); piece = x[int(pos * HZ):int(min(len(x) / HZ, z0 + (min(pad, (z1 - z0) / 2) if z1 else pad)) * HZ)].copy(); start = at
            fade = min(48, len(piece)); piece[:fade] *= np.linspace(0, 1, fade); tail = min(int(.02 * HZ), len(piece)); piece[-tail:] *= np.linspace(1, 0, tail)
            while j < len(s) and got[j][0] < z0 - .001: W.append([s[j][0], round(start + max(got[j][0], pos) - pos, 3), round(start + min(got[j][1], z0) - pos, 3)]); j += 1
            add(piece)
            if z1: add(np.zeros(max(0, int((gap - (len(piece) / HZ - (z0 - pos))) * HZ)))); pos = z1
        L = T.setdefault(l["id"], {"start": W[0][1], "end": 0, "words": []}); L["words"] += W; L["end"] = W[-1][2]
        last = n + 1 == len(todo) or todo[n + 1][0] is not l; add(np.zeros(int(max(.05, (l["pause"] if last else GAP[s[-1][4] or "."] * r.uniform(.9, 1.15)) - pad) * HZ)))
    for l in ep["lines"]: assert len(T[l["id"]]["words"]) == len(l["text"].split()), l["id"]
    T["total"] = round(at, 2); x = np.concatenate(sound)
    with wave.open(d + "/dry.wav", "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(HZ); w.writeframes((x * 32767).clip(-32768, 32767).astype("<i2").tobytes())
    # closer and warmer: chest, less box, clear but not sharp; gentle compression; a small room
    run("ffmpeg", "-y", "-i", d + "/dry.wav", "-af", f"aresample={RATE}:resampler=swr:filter_size=64,highpass=f=70,equalizer=f=170:t=q:w=.9:g=3,equalizer=f=850:t=q:w=1.1:g=-2.5,equalizer=f=2900:t=q:w=1:g=1.5,equalizer=f=5600:t=q:w=1.5:g=-1.5,"
        "acompressor=threshold=-22dB:ratio=2.4:attack=12:release=160:knee=6:makeup=2,aecho=1:.9:19|31|47:.07|.05|.03,alimiter=limit=.9:level=false", "-ar", str(RATE), "-ac", "1", d + "/warm.wav")
    lufs = lambda f: float(re.findall(r"I:\s+(-?[\d.]+) LUFS", subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", f, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr)[-1])
    up = -16 - lufs(d + "/warm.wav")
    for _ in range(3):
        run("ffmpeg", "-y", "-i", d + "/warm.wav", "-af", f"volume={up:.2f}dB,alimiter=limit=0.8:level=false:attack=4:release=80,atrim=end={at:.3f}", "-ar", str(RATE), "-ac", "1", d + "/done.wav"); up += -16 - lufs(d + "/done.wav")
    import shutil; shutil.copy(d + "/done.wav", wav + ".new"); json.dump(T, open(times + ".new", "w"), indent=1); os.replace(wav + ".new", wav); os.replace(times + ".new", times); words = sum(len(l["text"].split()) for l in ep["lines"])
    print(f"{T['total']} s, {words} words, {words / at * 60:.0f} a minute, {weak} of {len(todo)} sentences without exact word times"); shutil.rmtree(d) if not os.environ.get("KEEP") else print(d)


if __name__ == "__main__":
    if sys.argv[1] == "--align": print(json.dumps(align(json.load(open(sys.argv[2])))))
    else: main(*sys.argv[1:4])
