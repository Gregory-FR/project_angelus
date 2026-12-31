"""Makes practice talks for learn.py: python3 video/collect.py FOLDER [first] [last] [step] [whisper|sphinx]   Run several with different first numbers to go faster."""
import json, os, pathlib, random, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards, listen, practice as P
out = pathlib.Path(sys.argv[1]); a, z, step = [int(x) for x in (sys.argv[2:5] + ["0", "100", "1"][len(sys.argv[2:5]):])]; how = sys.argv[5] if len(sys.argv) > 5 else "sphinx"; out.mkdir(exist_ok=True)
pool = sorted(c for c in cards.load() if cards.load()[c]["cmd"] == "legal" and not re.search(r"^A-|\d|_", c)); decks = [cards.read_deck(p)[0] for p in sorted(pathlib.Path(cards.HERE, "practice").glob("*.txt"))]
for seed in range(a, z, step):
    r = random.Random(seed); deck = decks[seed // 2 % len(decks)] if seed % 2 else r.sample(pool, 30); voice = P.VOICES[(seed * 3 + seed // 8) % len(P.VOICES)]; raw, wav, f = out / f"{seed}.wav", out / f"{seed}.clean.wav", out / f"{seed}.{how}.json"
    truth = P.record(P.talk(r, deck), voice, str(raw), seed % 5 == 0); listen.audio(str(raw), str(wav)); part = [c for c in deck if random.Random(f"{seed}{c}").random() < .8]; hear = getattr(listen, how)
    json.dump({"seed": seed, "voice": voice, "truth": truth, "deckdeck": deck, "deck": hear(str(wav), deck), "partdeck": part, "part": hear(str(wav), part), "nonedeck": [], "none": hear(str(wav), [])}, open(f, "w")); print(seed, flush=True)
