"""The card names, from the rulebook's card data (run python3 playtest/tools/build.py once), and what players call them."""
import functools, gzip, json, os, re
HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "playtest", ".cache", "cards.json.gz")


@functools.lru_cache(None)
def load():
    if not os.path.exists(DATA): raise SystemExit("There is no card data yet. Run: python3 playtest/tools/build.py")
    with gzip.open(DATA, "rt", encoding="utf-8") as f: return {c["n"]: c for c in json.load(f)}


@functools.lru_cache(None)
def lookup():
    d = {}
    for n, c in load().items():
        d[n.lower()] = n
    for n, c in load().items():
        for f in c["f"]: d.setdefault(f["n"].lower(), n)
    return d


def find(name): return lookup().get(name.strip().lower())


def picture(name):
    """(address, side) of the picture of a card or of one of its faces."""
    full = find(name); c = load()[full]; faces = [f["n"].lower() for f in c["f"]]
    side = "back" if len(faces) > 1 and faces.index(name.lower()) == 1 and re.search("transform|modal_dfc|double|reversible", c["l"]) else "front" if name.lower() in faces else "front"
    i = c["id"]; return f"https://cards.scryfall.io/png/{side}/{i[0]}/{i[1]}/{i}.png"


def nicknames():
    """What players say -> card. Add your own in nicknames.txt: one 'nickname = Card Name' a line."""
    out = {}
    with open(os.path.join(HERE, "nicknames.txt"), encoding="utf-8") as f:
        for line in f:
            if "=" in line and not line.startswith("#"):
                a, b = (x.strip() for x in line.split("=", 1))
                if find(b): out[a] = find(b)
    return out


def read_deck(path):
    """A deck list, one card a line, with or without numbers."""
    names, bad = [], []
    with open(path, encoding="utf-8") as f:
        for line in f:
            t = re.sub(r"\s*(\(\w+\).*|\*.*\*|#.*)$", "", re.sub(r"^\s*(\d+)x?\s+", "", line.strip()))
            if not t or t.lower().rstrip(":") in ("deck", "sideboard", "commander", "maybeboard", "companion", "about") or t.lower().startswith("name "): continue
            (names if find(t) else bad).append(find(t) or t)
    return list(dict.fromkeys(names)), bad


def front(name): return load()[find(name)]["f"][0]["n"]


def spoken(deck):
    """Everything that a player may say for the cards of a deck: full names, the other face, the part before the comma, nicknames."""
    out = []
    for n in deck:
        c = load().get(find(n) or "")
        if not c: continue
        for f in c["f"]: out.append(f["n"]); out += [f["n"].split(",")[0]] if "," in f["n"] else []
        out += [a for a, b in nicknames().items() if b == c["n"]]
    return list(dict.fromkeys(out))
