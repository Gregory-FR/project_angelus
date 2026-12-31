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


def moved(f, g, P, spell=None):
    """Cards that came, went or changed hands between two moments, and who lost or won, in words"""
    old = {c["id"]: c for c in f["cards"]}; new = {c["id"]: c for c in g["cards"]}; say = []; dead = {x["name"] for q in g["graves"] for x in q}; out = [i for i, (x, y) in enumerate(zip(f["lost"], g["lost"])) if y and not x]
    for i, p in enumerate(P):
        came = [c for k, c in new.items() if k not in old and c["who"] == i and not c["token"] and c["name"] != spell]; back = [c["name"] for c in came if c["name"] in film_seen(P, c["name"])]; fresh = [c["name"] for c in came if c["name"] not in back]
        if back: say.append(f"{names(back)} {'returns' if len(back) == 1 else 'return'}")
        if fresh: say.append(f"{p} puts in {names(fresh)}" if spell else f"{p} finds {names(fresh)}")
        took = [c for k, c in new.items() if k in old and old[k]["who"] != i and c["who"] == i]
        if took: say.append(f"{p} takes {took[0]['name'] if len(took) == 1 else f'{len(took)} cards'}")
        gone = [c for k, c in old.items() if k not in new and c["who"] == i and i not in out and not c["land"]]; die = [c for c in gone if c["token"] and c["creature"] or c["name"] in dead]; away = [c["name"] for c in gone if c not in die and not c["token"]]
        if die: say.append(f"{p} loses {min(die, key=lambda c: c['name'])['name'] if len(die) == 1 else f'{len(die)} creatures' if all(c['creature'] for c in die) else f'{len(die)} cards'}")
        if len(away) == 1: say.append(f"{away[0]} is gone")
    if g.get("won") is not None: return say + [f"{P[g['won']]} wins the game"]
    return say + [f"{P[i]} loses the game" for i in out]


SEEN = {}
def film_seen(P, name): return SEEN.get("names", ())


def spells(film):
    """One bar for each spell that did something when it resolved"""
    P = film["players"]; out = []; seen = set()
    for f, g in zip(film["frames"], film["frames"][1:]):
        seen |= {c["name"] for c in f["cards"]}; SEEN["names"] = seen
        if not g.get("did") or not g["did"]["card"]: continue
        d = g["did"]; say = []; made = collections.Counter(c["who"] for c in g["cards"] if c["token"] and c["id"] not in {x["id"] for x in f["cards"]})
        for i, n in made.items(): say.append(f"{P[i]} {'makes' if i == d['who'] else 'gets'} {n} token{'s' if n > 1 else ''}")
        for i, (x, y) in enumerate(zip(f["life"], g["life"])):
            if x != y: say.append(f"{P[i]} {'loses' if y < x else 'gains'} {abs(y - x)} life")
        if say or (more := moved(f, g, P, d["name"])): out.append((g["t"], d["name"], 1, ". ".join(say + moved(f, g, P, d["name"])), 3.6, 0, d["who"]))
    return out


def bars(film):
    """Triggers that resolve one after another, put together: one bar for each kind, with how often and what it did in all."""
    F = film["frames"]; P = film["players"]; out = []; run = []
    def close():
        kinds = collections.OrderedDict()
        for f, g in run:
            if g["did"]["card"]: continue
            k = kinds.setdefault((g["did"]["name"], g["did"]["who"]), {"n": 0, "life": [0] * len(P), "up": set(), "t": g["t"], "last": g["t"], "new": collections.Counter(), "plus": 0}); life, up, new = happened(f, g, P); k["n"] += 1; k["last"] = g["t"]; k["life"] = [x + y for x, y in zip(k["life"], life)]; k["up"] |= {(c["id"], c["name"]) for c in up}; k["of"] = sum(c["creature"] and c["who"] == up[0]["who"] for c in g["cards"]) if up else k.get("of", 0); k["owner"] = up[0]["who"] if up else None; k["plus"] += bool(up); k["new"] += collections.Counter(c["who"] for c in new if c["token"]); k["more"] = k.get("more", []) + moved(f, g, P)
        for (name, who), k in kinds.items():
            bits = collections.defaultdict(list)
            for i, d in enumerate(k["life"]):
                if d: bits[d].append(P[i])
            say = [f"{names(v)} {'loses' if len(v) == 1 else 'lose'} {-d} life" for d, v in sorted(bits.items()) if d < 0] + [f"{names(v)} {'gains' if len(v) == 1 else 'gain'} {d} life" for d, v in sorted(bits.items()) if d > 0]
            if k["up"]: m = len(k["up"]); say.append(f"{k['plus']} counter{'s' if k['plus'] > 1 else ''} on " + (min(k["up"])[1].replace(" Token", "") if m == 1 else f"each of {P[k['owner']]}'s creatures" if m >= k["of"] else f"{m} of {P[k['owner']]}'s creatures"))
            for i, m in k["new"].items(): say.append(f"{P[i]} {'makes' if i == who else 'gets'} {m} token{'s' if m > 1 else ''}")
            say += [x for x in k.get("more", []) if k["n"] == 1 or not x.endswith("the game")]  # with a running count, that would be told too early
            out.append((k["t"], name, k["n"], ". ".join(say), max(3.2, min(12, k["last"] - k["t"] + 2.6)), k["last"] - k["t"], who))
        run.clear()
    seen = set()
    for f, g in zip(F, F[1:]):
        seen |= {c["name"] for c in f["cards"]}; SEEN["names"] = set(seen)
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


PLACE = {2: [(50, 74), (50, 26)], 3: [(50, 76), (30, 24), (72, 24)], 4: [(25, 75), (25, 25), (74, 25), (74, 75)]}
def zooms(film):
    """Where the camera moves closer: at a spell that's held up while the voice talks, and at a player who is about to lose. (time, words)"""
    F, out = film["frames"], []; seat = PLACE.get(len(film["players"])); end = film["lines"][-1]["to"] if film.get("lines") else F[-1]["t"] + 3
    held = lambda f: any(s.get("card") for s in f["stack"][-1:])
    for i, f in enumerate(F):
        top = lambda f: f["stack"][-1]["id"] if f["stack"] else None; j = next((j for j in range(i + 1, len(F)) if top(F[j]) != top(f)), None); stay = (F[j]["t"] if j else end) - f["t"]
        if held(f) and stay > 5 and not (i and top(F[i - 1]) == top(f)): out.append((f["t"] + 1.2, 1.45, 50, 46, min(stay - 1.4, 9)))  # its own card has just been shown
        if i and seat:
            for w, (x, y) in enumerate(zip(F[i - 1]["life"], f["life"])):
                gone = lambda g: not any(c['who'] == w for c in g['cards'])
                if x > 0 >= y or y > 0 and gone(f) and not gone(F[i - 1]): out.append((max(0, f["t"] - .8), 1.35, *seat[w], 3.2))
    out.sort(); l = []
    for z in out:
        if l and z[0] < l[-1][0] + l[-1][4]: keep = z[0] - l[-1][0]; l[-1] = (*l[-1][:4], keep)
        l.append(z)
    return [(t, f"{k:g} at {x}% {y}% for {long:.1f}s") for t, k, x, y, long in l if long > 1.5]


def looks(film, busy=()):
    """Points at the player a sentence is about, while nothing else happens. The teller is the first player: 'I have no creatures'. busy: [(from, to)] when the eye is needed elsewhere."""
    P, F, out = film["players"], film["frames"], []; busy = [*busy, *((g["t"] - .4, g["t"] + 1.6) for g in F[1:])]
    for l in film.get("lines", []):
        now = []; per = (l["to"] - l["from"]) / max(1, len(l["text"]))
        for m in re.finditer(r"[^.!?]+[.!?]*", l["text"]):
            words = m[0].split(); first = [w.strip(",.!?").removesuffix("'s") for w in words[:3]]; who = next((P.index(w) for w in first if w in P), 0 if re.match(r"I (have|am|control|only have|got) ", m[0].strip()) else None); a, b = l["from"] + m.start() * per, l["from"] + m.end() * per
            if who is None and now and now[-1][0] is not None and len(words) < 8 and (not first or first[0] in ("That", "He", "She", "They", "Twenty", "Thirty") or len(words) < 3): who = now[-1][0]  # still about the same one
            if now and now[-1][0] == who: now[-1][2] = b
            else: now.append([who, a, b])
        for who, a, b in now:
            free = max((x for x in cut(a, max(b, a + 1.6), busy)), key=lambda x: x[1] - x[0], default=(0, 0))
            if who is not None and free[1] - free[0] > 1.1: out.append((free[0], f"{P[who]} for {min(5, free[1] - free[0]):.1f}s"))
    return out


def cut(a, b, busy):
    """What is left of the time from a to b"""
    l = [(a, b)]
    for x, y in busy: l = [p for u, v in l for p in ((u, min(v, x)), (max(u, y), v)) if p[1] > p[0]]
    return l


if __name__ == "__main__":
    film = json.loads(pathlib.Path(sys.argv[1]).read_text()); video, out = sys.argv[2:4]; deck = sorted({c["name"] for f in film["frames"] for c in f["cards"] if not c["token"]} | {s["name"] for f in film["frames"] for s in f["stack"]} | {g["name"] for f in film["frames"] for q in f["graves"] for g in q}); deck = [d for d in deck if cards.find(d) and cards.find(d) not in ("Forest", "Island", "Plains", "Swamp", "Mountain", "Wastes")]
    with tempfile.TemporaryDirectory() as d: wav = d + "/a.wav"; listen.audio(video, wav); who = "PocketSphinx"; heard = listen.sphinx(wav, deck)
    cues = [c for c in finder.find(heard, deck) if c["card"] in deck or c["sure"] < .5]; lines = []; seen = {}
    B = sorted(bars(film) + spells(film)); mine = []  # what the story itself asks for: a fourth thing on a line, 'Card | directions'
    for l in film.get("lines", []):
        for x in l.get("show") or []: name, do = (y.strip() for y in x.split("|")); mine.append((l["from"] + .3, name, l["to"])); lines.append((l["from"] + .3, f'{script.clock(l["from"] + .3)} | {name} | {do} | (from the story)')); seen[name] = l["from"]
    B = [b for b in B if not any(b[1] == n and a - 1 < b[0] < z + .5 for a, n, z in mine)]
    for c in cues:
        name = c["card"]; again = name in seen and c["start"] - seen[name] < 25; near = any(b[1] == name and abs(b[0] - c["start"]) < 4 for b in B); do = "skip" if c["sure"] < .5 or again or near or any(n == name and abs(a - c["start"]) < 5 for a, n, z in mine) else "pop right big for 3s"
        if do != "skip": seen[name] = c["start"]
        lines.append((c["start"], f'{script.clock(c["start"])} | {"" if c["sure"] >= .5 else "?"}{name} | {do} | "{c["heard"]}"'))
    for l in film.get("lines", []):  # we wrote the story, so a name the listener missed can still be shown when it's first said
        for name in deck:
            m = re.search(r"\b" + re.escape(re.split(r",| //", name)[0]) + r"\b", l["text"])
            if not m: continue
            t = l["from"] + (l["to"] - l["from"]) * m.start() / len(l["text"])
            if name not in seen and not any(b[1] == name and abs(b[0] - t) < 5 for b in B): seen[name] = t; lines.append((t, f'{script.clock(t)} | {name} | pop right big for 3s | (from the story, not heard)'))
    for t, name, n, text, long, over, who in B: lines.append((t, f'{script.clock(t)} | {name} | bar {SEATS[len(film["players"])][who]}{f" x{n} over {over:.1f}s" if n > 1 else ""} text "{text}" for {long:.1f}s'))
    for t, words in zooms(film): lines.append((t, f'{script.clock(t)} | zoom | {words}'))
    showing = [(t, t + 3) for t, l in lines if re.search(r"\| (pop|bar) ", l) and "| skip" not in l] + [(t, t + float(re.search(r"for ([\d.]+)s", w)[1])) for t, w in zooms(film)]
    for t, words in looks(film, showing): lines.append((t, f"{script.clock(t)} | look | {words}"))
    for t, text in lives(film): lines.append((t, f"{script.clock(t)} | life | {text}"))
    F0 = film["frames"][0]; players = ", ".join(f"{film['players'][i]} {COLOURS[i]} {F0['life'][i]}" for i in ([1, 2, 0, 3] if len(film["players"]) == 4 else [1, 2, 0] if len(film["players"]) == 3 else [1, 0]))
    pathlib.Path(out).write_text(f"video: {os.path.relpath(video, pathlib.Path(out).parent)}\nframe: full\nsounds: yes\nplayers: {players}\napproved: no\n\n" + "\n".join(l for _, l in sorted(lines, key=lambda x: x[0])) + "\n"); print(out, len(cues), "names heard,", len(B), "bars")
