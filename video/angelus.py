"""From a recording to a video with cards on the screen, by way of a script you can edit.
  python3 video/angelus.py listen talk.mp4 [--deck deck.txt] [--script talk.txt] [--again]   writes the script: times, cards, what was heard
  python3 video/angelus.py check  talk.txt      reads your directions back and points out mistakes
  python3 video/angelus.py test   talk.txt      a small, cheap test video, and one picture with a still of every cue
  python3 video/angelus.py final  talk.txt      full quality; only when the script says 'approved: yes' and you've seen a test of exactly this script"""
import os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import script

NUMBERS = {w: i for i, w in enumerate("zero one two three four five six seven eight nine ten eleven twelve".split())} | {"a": 1, "an": 1, "another": 1, "twenty": 20, "fifteen": 15, "x": 5, "ex": 5, "some": 3, "many": 6, "hundred": 30}


def slurp(path):
    with open(path, encoding="utf-8") as f: return f.read()


def tokens(heard):
    """'five goblin tokens' -> a cue for that many Goblin tokens."""
    import cards, sounds; kinds = {t for c in cards.load().values() for f in c["f"] if "—" in f["t"] and "Creature" in f["t"] for t in f["t"].split("—")[1].split()} | {"Treasure", "Clue", "Food", "Blood", "Map"}; known = {k.lower(): k for k in kinds}; low = [sounds.plain(h[0]).strip(".,!?;:\"'") for h in heard]; out = []
    for i, w in enumerate(low):
        if w not in ("token", "tokens"): continue
        t = i - 1
        while t >= 0 and i - t < 4 and low[t] not in known and low[t].rstrip("s") not in known: t -= 1
        if t < 0 or i - t >= 4: continue
        n = next((int(low[j]) if low[j].isdigit() else NUMBERS[low[j]] for j in range(t - 1, max(-1, t - 6), -1) if low[j].isdigit() or low[j] in NUMBERS), 1 if w == "token" else 3); n = max(1, min(60, n)); a = max(0, t - 1); out.append({"card": known.get(low[t], known.get(low[t].rstrip("s"))) + " token", "start": heard[a][1], "end": heard[i][2], "words": (a, i), "heard": " ".join(h[0] for h in heard[max(0, t - 3):i + 1]), "do": f"cascade x{n}" if n > 1 else "show", "unsure": False, "others": []})
    return out


def cues(heard, deck, ear="sphinx"):
    import finder; tk = tokens(heard); out = []
    for c in finder.find(heard, deck, ear=ear):
        if any(c["words"][0] <= t["words"][1] and c["words"][1] >= t["words"][0] for t in tk): continue
        c["unsure"] = c["sure"] < .8; c["do"] = "show" if c["sure"] >= .5 else "skip"; out.append(c)
    return sorted(out + tk, key=lambda c: c["start"])


def main(a):
    if len(a) < 2 or a[0] not in ("listen", "check", "test", "final"): print(__doc__); return 2
    cmd, path = a[0], a[1]; opt = lambda n, d=None: a[a.index(n) + 1] if n in a and a.index(n) + 1 < len(a) else d
    if not os.path.exists(path): print(f"There is no file {path}."); return 1
    if cmd == "listen":
        import cards, listen; to = opt("--script", os.path.splitext(path)[0] + ".txt"); deckf = opt("--deck"); deck = []
        if os.path.exists(to) and "--again" not in a: print(f"{to} is already there, and it may hold your directions. Add --again to keep every line and only add new finds."); return 1
        if deckf:
            deck, bad = cards.read_deck(deckf)
            if bad: print("Not found in the deck list: " + ", ".join(bad))
        t = time.time(); heard, who = listen.listen(path, opt("--with", "best"), deck); found = cues(heard, deck, "whisper" if who == "Whisper" else "sphinx"); keep = slurp(to) if os.path.exists(to) else None; script.write(to, path, found, deckf, who, keep)
        with open(os.path.splitext(to)[0] + ".heard.txt", "w", encoding="utf-8") as f:  # everything that was said, to look things up in
            k = 0
            while k < len(heard): j = next((i for i in range(k + 6, min(k + 14, len(heard))) if heard[i][1] - heard[i - 1][2] > .25), min(k + 14, len(heard))); f.write(f"{script.clock(heard[k][1]):>8}  {' '.join(h[0] for h in heard[k:j])}\n"); k = j
        for c in found: print(script.line(c["start"], c["card"], c["do"], c["heard"], c["unsure"], c["others"] if c["unsure"] else ()))
        print(f"\n{len(found)} cues, {sum(c['unsure'] for c in found)} with a question mark. Heard with {who} in {time.time() - t:.0f} seconds. Now edit {to}"); return 0
    import render
    try: s = script.read(path)
    except script.Mistake as e: print(e); return 1
    base = os.path.join(os.path.dirname(os.path.abspath(path)), "out", os.path.splitext(os.path.basename(path))[0]); stamp = base + ".tested"
    if not s["head"].get("video") or not os.path.exists(s["head"]["video"]): print("I can't find the video that this script is about. Check the 'video:' line."); return 1
    items = render.plan(s, render.probe(s["head"]["video"]))
    if cmd == "check":
        for o in items:
            if o["card"] or o["text"]: print(f"{script.clock(o['from'])} to {script.clock(o['to'])}  {o['card'] or repr(o['text'])}: {o['move']}, {o['x']:.0%} across, {o['y']:.0%} down, {o['h']:.0%} high")
        for c in s["cues"]:
            if c["do"].get("life"): print(f"{script.clock(c['time'])}  life: {c['words']}")
            if c["do"].get("clip"): print(f"{script.clock(c['time'])}  clip: {c['words']}")
            if c["do"].get("look"): print(f"{script.clock(c['time'])}  look: {c['words']}")
            if c["do"].get("zoom"): print(f"{script.clock(c['time'])}  zoom: {c['words']}")
            if c["do"].get("bar") and not c["do"].get("skip"): print(f"{script.clock(c['time'])}  bar: {c['card']} {c['do'].get('text', '')}")
        q = [c for c in s["cues"] if c["unsure"] and not c["do"].get("skip")]; print(f"\nThe script is fine. {sum(1 for c in s['cues'] if not c['do'].get('skip'))} on the screen, {sum(1 for c in s['cues'] if c['do'].get('skip'))} skipped." + (f" Still with a question mark: {', '.join(c['card'] for c in q)}." if q else "")); return 0
    t = time.time(); mark = script.fingerprint(s)
    if cmd == "test":
        W, H = render.size(s, render.probe(s["head"]["video"])); items, stand = render.make(s, base + " test.mp4", height=360 if W >= H else 640, fps=15, test=True); n = render.stills(s, base + " test.mp4", base + " stills.png"); render.save(stamp, mark)
        print(f"Test video: {base} test.mp4 ({os.path.getsize(base + ' test.mp4') / 1e6:.1f} MB, {time.time() - t:.0f} seconds)\nStills: {base} stills.png ({n} cues)" + (f"\nStill needs art: {', '.join(stand)}. Put a picture with that name in video/stock/own." if stand else "") + "\nHappy with it? Change 'approved: no' to 'approved: yes' in the script."); return 0
    if s["head"]["approved"].lower() != "yes": print("This script isn't approved. Watch the test, then change 'approved: no' to 'approved: yes' in the script."); return 1
    if not os.path.exists(stamp) or slurp(stamp) != mark: print("The script has changed since the last test, or there was no test. Make a test first, so that you approve what you have seen."); return 1
    items, stand = render.make(s, base + " final.mp4"); print(f"Finished: {base} final.mp4 ({os.path.getsize(base + ' final.mp4') / 1e6:.1f} MB, {time.time() - t:.0f} seconds)" + (f"\nThis still has stand-in art: {', '.join(stand)}." if stand else "")); return 0


if __name__ == "__main__": raise SystemExit(main(sys.argv[1:]))
