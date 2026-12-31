"""Practice without a person: writes random Magic talk, has computer voices say it, and scores which card names were heard.
   python3 video/practice.py [talks] [first seed] [--no-deck] [--noise] [--show]"""
import os, random, subprocess, sys, tempfile, wave
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards, finder, listen
# voice : speed : pitch. The eSpeak voices (espeak:en-us:1:1) are too robotic for PocketSphinx, which can't follow even plain words from them; try them with Whisper.
VOICES = ["flite:slt:1:1", "flite:rms:1:1", "flite:awb:1:1", "flite:slt:1.12:.94", "flite:rms:1.12:1.06", "flite:awb:1.1:1.05", "flite:rms:.95:.93", "flite:slt:1.05:1.05"]
WITH = ["The best card in this deck is {c}.", "We run four copies of {c}, and I would never cut it.", "On turn two you really want to play {c}.", "If they answer that, you still have {c} and {c}.", "{c} is much better than it looks.", "My brother hates it when I cast {c}.",
        "You can also swap {c} for {c} if you are on a budget.", "Then you untap, cast {c}, and the game is basically over.", "Our removal is {c}, {c} and {c}.", "So what does {c} do here?", "I opened {c} last week and I had to build around it.", "With {c} on the table, every creature gets better.", "People forget about {c}."]
PLAIN = ["Welcome back to the channel, today we have something fun for you.", "This is the part of the deck where most people make a mistake.", "You draw a card, you play a land, and you pass the turn.", "Let me know in the comments what you would change.", "It costs three mana, which is a lot in this format.", "I think the sideboard needs work, but the main deck is great.",
         "That gives you time to find your answers.", "He looked at my board, thought about it for a minute, and conceded.", "Keep hands with two or three lands and something to do early.", "And that is why I love this game."]


def talk(r, deck):
    out = []
    for _ in range(12):
        t = r.choice(WITH) if r.random() < .68 else r.choice(PLAIN); parts = t.split("{c}"); s = [parts[0]]
        for p in parts[1:]: s += [r.choice(deck), p]
        out.append(s)  # every odd piece is a card
    return out


def speak(text, voice, out):
    kind, v, speed, pitch = voice.split(":"); f = out + ".txt"; open(f, "w").write(text); t = out + ".raw.wav"
    if kind == "flite": subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", f"flite=textfile={f}:voice={v}", t], check=True)
    else: subprocess.run(["espeak-ng", "-v", v, "-s", "155", "-f", f, "-w", t], check=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", t, "-af", f"aresample=48000,asetrate={48000 * float(pitch):.0f},aresample=48000,atempo={float(speed) / float(pitch):.4f}", "-ar", "16000", "-ac", "1", out], check=True)
    with wave.open(out) as w: return w.readframes(w.getnframes())


def said(card): return cards.load()[card]["f"][0]["n"] if len(cards.load()[card]["f"]) > 1 else card


def record(lines, voice, path, noise=False):
    """Speaks the lines into one file. Gives [(card, about when)]."""
    truth, pcm = [], b""
    with tempfile.TemporaryDirectory() as t:
        for k, s in enumerate(lines):
            whole = "".join(said(x) if i % 2 else x for i, x in enumerate(s)); base = len(pcm) / 32000; a = speak(whole, voice, f"{t}/{k}.wav"); L = len(a) / 32000
            for i in range(1, len(s), 2): n = len("".join(said(x) if j % 2 else x for j, x in enumerate(s[:i]))); truth.append((s[i], base + L * n / len(whole)))
            pcm += a + bytes(2 * int(16000 * .35))
        with wave.open(f"{t}/all.wav", "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(pcm)
        f = ["-f", "lavfi", "-i", "anoisesrc=color=pink:amplitude=0.02,tremolo=2:0.6", "-filter_complex", "amix=2:duration=first:normalize=0"] if noise else []
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", f"{t}/all.wav", *f, path], check=True)
    return truth


def score(truth, cues):
    """Matches found cues with the truth. Gives (found surely, found but marked doubtful, wrong and sure, wrong but doubtful, missed names, wrong ones)."""
    left = list(truth); ok = doubt = bad = weak = 0; wrong = []
    for c in cues:
        m = next((x for x in left if x[0] in (c["card"], cards.find(c["card"])) and abs(x[1] - c["start"]) < 2.5), None)
        if m: left.remove(m); ok += c["sure"] >= SURE; doubt += c["sure"] < SURE
        elif c["sure"] >= SURE: bad += 1; wrong.append(c)
        else: weak += 1; wrong.append(c)
    return ok, doubt, bad, weak, left, wrong


SURE = .5
if __name__ == "__main__":
    nums = [int(a) for a in sys.argv[1:] if a.isdigit()]; n, seed0 = (nums + [6, 1][len(nums):])[:2]; tot = [0] * 5
    import pathlib, re
    pool = sorted(c for c in cards.load() if cards.load()[c]["cmd"] == "legal" and not re.search(r"^A-|\d", c)); decks = [cards.read_deck(p)[0] for p in sorted(pathlib.Path(cards.HERE, "practice").glob("*.txt"))]
    for seed in range(seed0, seed0 + n):
        r = random.Random(seed); deck = decks[seed % len(decks)] if seed % 2 else r.sample(pool, 30); voice = VOICES[seed % len(VOICES)]
        with tempfile.TemporaryDirectory() as t:
            truth = record(talk(r, deck), voice, t + "/a.wav", "--noise" in sys.argv); heard, who = listen.listen(t + "/a.wav", "best", () if "--no-deck" in sys.argv else deck); cues = finder.find(heard, () if "--no-deck" in sys.argv else deck, ear="whisper" if who == "Whisper" else "sphinx")
        ok, doubt, bad, weak, missed, wrong = score(truth, cues)
        for i, v in enumerate((len(truth), ok, doubt, bad, weak)): tot[i] += v
        print(f"talk {seed} {voice} {'known' if seed % 2 else 'random'}: {len(truth)} names, {ok} found, {doubt} found with a question mark, {bad} wrong, {weak} wrong with a question mark", flush=True)
        if "--show" in sys.argv:
            for c, t in missed: print(f"    missed {c} at {t:.1f}: {' '.join(w for w, a, b in heard if t - 1 < a < t + 2.5)}")
            for c in wrong: print(f"    wrong {c['card']} ({c['sure']}) at {c['start']:.1f}: {c['heard']}")
    T = max(1, tot[0]); print(f"ALL: {tot[0]} names; {tot[1] / T:.0%} found, {tot[2] / T:.0%} with a question mark, {(T - tot[1] - tot[2]) / T:.0%} missed; {tot[3]} wrong, {tot[4]} wrong with a question mark")
