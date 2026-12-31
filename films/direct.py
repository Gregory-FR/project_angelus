"""Turns a finished film into a script for the video tool: python3 films/direct.py story.json film.mp4 out.txt
The card names come from listening to the film. Life totals and trigger bars come from the rules engine that played the game. You then change whatever you like."""
import collections, json, os, pathlib, re, sys
HERE = pathlib.Path(__file__).parent; sys.path.insert(0, str(HERE.parent / "video"))
import cards, finder, listen, script, tempfile
SEATS = {2: ["bottom left", "top right"], 3: ["bottom left", "top left", "top right"], 4: ["bottom left", "top left", "top right", "bottom right"]}  # each player's bars come from their own corner
COLOURS = ["gold", "red", "blue", "green"]


def names(l): return l[0] if len(l) == 1 else ", ".join(l[:-1]) + " and " + l[-1]


def happened(a, b, who):
    """What changed between two moments, as short facts"""
    life = [y - x for x, y in zip(a["life"], b["life"])]; old = {c["id"]: c for c in a["cards"]}; up = [c for c in b["cards"] if c["id"] in old and c["counters"].get("+1/+1", 0) > old[c["id"]]["counters"].get("+1/+1", 0)]; new = [c for c in b["cards"] if c["id"] not in old]
    return life, up, new


def bars(film):
    """Triggers that resolve one after another, put together: one bar for each kind, with how often and what it did in all."""
    F = film["frames"]; P = film["players"]; out = []; run = []
    def close():
        kinds = collections.OrderedDict()
        for f, g in run:
            if g["did"]["card"]: continue
            k = kinds.setdefault((g["did"]["name"], g["did"]["who"]), {"n": 0, "life": [0] * len(P), "up": set(), "t": g["t"], "last": g["t"], "new": 0, "plus": 0}); life, up, new = happened(f, g, P); k["n"] += 1; k["last"] = g["t"]; k["life"] = [x + y for x, y in zip(k["life"], life)]; k["up"] |= {(c["id"], c["name"]) for c in up}; k["of"] = sum(c["creature"] and c["who"] == up[0]["who"] for c in g["cards"]) if up else k.get("of", 0); k["owner"] = up[0]["who"] if up else None; k["plus"] += bool(up); k["new"] += sum(c["token"] for c in new); k["put"] = k.get("put", []) + [c["name"] for c in new if not c["token"]]
        for (name, who), k in kinds.items():
            bits = collections.defaultdict(list)
            for i, d in enumerate(k["life"]):
                if d: bits[d].append(P[i])
            say = [f"{names(v)} {'loses' if len(v) == 1 else 'lose'} {-d} life" for d, v in sorted(bits.items()) if d < 0] + [f"{names(v)} {'gains' if len(v) == 1 else 'gain'} {d} life" for d, v in sorted(bits.items()) if d > 0]
            if k["up"]: m = len(k["up"]); say.append(f"{k['plus']} counter{'s' if k['plus'] > 1 else ''} on " + (min(k["up"])[1].replace(" Token", "") if m == 1 else f"each of {P[k['owner']]}'s creatures" if m >= k["of"] else f"{m} of {P[k['owner']]}'s creatures"))
            if k["new"]: say.append(f"{P[who]} makes {k['new']} token{'s' if k['new'] > 1 else ''}")
            if k.get("put"): say.append(f"{P[who]} finds {names(k['put'])}")
            out.append((k["t"], name, k["n"], ". ".join(say), max(3.2, min(12, k["last"] - k["t"] + 2.6)), k["last"] - k["t"], who))
        run.clear()
    for f, g in zip(F, F[1:]):
        if g.get("did"):
            if run and (g["t"] - run[-1][1]["t"] > 4.5 or g["line"] != run[-1][1]["line"]): close()
            run.append((f, g))
    if run: close()
    for f, g in zip(F, F[1:]):  # attackers that got through
        hit = [i for i, (x, y) in enumerate(zip(f["life"], g["life"])) if y < x]; by = [c for c in f["cards"] if c.get("attacking")]
        if not g.get("did") and hit and by: out.append((g["t"], by[0]["name"], 1, ". ".join(f"{P[i]} {'loses' if y < x else 'gains'} {abs(y - x)} life" for i, (x, y) in enumerate(zip(f["life"], g["life"])) if x != y), 3.6, 0, by[0]["who"]))
    return sorted(b for b in out if b[3])


def lives(film):
    F = film["frames"]; P = film["players"]; return [(g["t"], ", ".join(f"{P[i]} {y - x:+d}" for i, (x, y) in enumerate(zip(f["life"], g["life"])) if x != y)) for f, g in zip(F, F[1:]) if f["life"] != g["life"]]


if __name__ == "__main__":
    film = json.loads(pathlib.Path(sys.argv[1]).read_text()); video, out = sys.argv[2:4]; deck = sorted({c["name"] for f in film["frames"] for c in f["cards"] if not c["token"]} | {s["name"] for f in film["frames"] for s in f["stack"]} | {g["name"] for f in film["frames"] for q in f["graves"] for g in q}); deck = [d for d in deck if cards.find(d) and cards.find(d) not in ("Forest", "Island", "Plains", "Swamp", "Mountain", "Wastes")]
    with tempfile.TemporaryDirectory() as d: wav = d + "/a.wav"; listen.audio(video, wav); who = "PocketSphinx"; heard = listen.sphinx(wav, deck)
    cues = [c for c in finder.find(heard, deck) if c["card"] in deck or c["sure"] < .5]; B = bars(film); lines = []; seen = {}
    for c in cues:
        name = c["card"]; again = name in seen and c["start"] - seen[name] < 25; near = any(b[1] == name and abs(b[0] - c["start"]) < 4 for b in B); do = "skip" if c["sure"] < .5 or again or near else "pop right big for 3s"
        if do != "skip": seen[name] = c["start"]
        lines.append((c["start"], f'{script.clock(c["start"])} | {"" if c["sure"] >= .5 else "?"}{name} | {do} | "{c["heard"]}"'))
    for l in film.get("lines", []):  # we wrote the story, so a name the listener missed can still be shown when it's first said
        for name in deck:
            m = re.search(r"\b" + re.escape(re.split(r",| //", name)[0]) + r"\b", l["text"])
            if not m: continue
            t = l["from"] + (l["to"] - l["from"]) * m.start() / len(l["text"])
            if name not in seen and not any(b[1] == name and abs(b[0] - t) < 5 for b in B): seen[name] = t; lines.append((t, f'{script.clock(t)} | {name} | pop right big for 3s | (from the story, not heard)'))
    for t, name, n, text, long, over, who in B: lines.append((t, f'{script.clock(t)} | {name} | bar {SEATS[len(film["players"])][who]}{f" x{n} over {over:.1f}s" if n > 1 else ""} text "{text}" for {long:.1f}s'))
    for t, text in lives(film): lines.append((t, f"{script.clock(t)} | life | {text}"))
    F0 = film["frames"][0]; players = ", ".join(f"{film['players'][i]} {COLOURS[i]} {F0['life'][i]}" for i in ([1, 2, 0, 3] if len(film["players"]) == 4 else [1, 2, 0] if len(film["players"]) == 3 else [1, 0]))
    pathlib.Path(out).write_text(f"video: {os.path.relpath(video, pathlib.Path(out).parent)}\nframe: full\nsounds: yes\nplayers: {players}\napproved: no\n\n" + "\n".join(l for _, l in sorted(lines, key=lambda x: x[0])) + "\n"); print(out, len(cues), "names heard,", len(B), "bars")
