"""For the made-up films: writes the table file, and checks what was seen and spotted against what really happened.
python3 chain/fake.py table story.json table.json      python3 chain/fake.py check story.json seen.json"""
import collections, json, pathlib, sys
SEATS = {2: [[70, 556, 1780, 500, 0], [70, 24, 1780, 500, 180]], 3: [[330, 556, 1260, 500, 0], [40, 24, 905, 500, 180], [975, 24, 905, 500, 180]], 4: [[40, 556, 905, 500, 0], [40, 24, 905, 500, 180], [975, 24, 905, 500, 180], [975, 556, 905, 500, 0]]}
HERE = pathlib.Path(__file__).parent


BAD = {"1": [60, 30, -90, 10, 50, 20, -40, 30], "2": [220, 80, -240, 60, 60, 10, -60, 20], "3": [330, 140, -330, 120, 60, 10, -60, 20]}  # as in spoil.sh: how far each corner moves (top left, top right, bottom right, bottom left)


def corners(k):
    v = BAD[k]; return [[v[0] / 1920, v[1] / 1080], [1 + v[2] / 1920, v[3] / 1080], [1 + v[4] / 1920, 1 + v[5] / 1080], [v[6] / 1920, 1 + v[7] / 1080]]


def table(d):
    n = len(d["players"]); ch = 208 if n > 2 else 222; cw = ch * .716; seats = []
    for x, y, w, h, turn in SEATS[n]: up = -1 if turn else 1; seats.append({"x": x / 1920, "y": y / 1080, "w": w / 1920, "h": h / 1080, "turn": turn, "pile": [(x + w / 2 + up * (w / 2 - cw * .72)) / 1920, (y + h / 2 - up * h * .2) / 1080, cw * .42 / 1920, ch * .3 / 1080]})
    tok = {c["name"] for f in d["frames"] for c in f["cards"] if c["token"]}; names = {c["name"] for f in d["frames"] for c in f["cards"]} | {s["name"] for f in d["frames"] for s in f["stack"] if s["card"]} | {g["name"] for f in d["frames"] for p in f["graves"] for g in p}
    own = tok | names & {"Plains", "Island", "Swamp", "Mountain", "Forest"}  # basic lands have hundreds of pictures: show it your own once
    import re; return {"players": d["players"], "show": str(HERE.parent.parent / "bb/seen-"), "cards": sorted(names - own), "tokens": {t: str(HERE.parent / "films/stock" / (re.sub("[^A-Za-z0-9]+", "-", t) + ".jpg")) for t in own}, "seats": seats}


def check(d, seen):
    """How many cards were named, belong to the right player and are turned the right way"""
    good = miss = extra = 0; wrong = collections.Counter(); at = lambda t: [f for f in d["frames"] if f["t"] <= t + .01][-1]
    for f in seen["frames"]:
        r = at((f["t"] + f["to"]) / 2); key = lambda c: (c["name"], c["who"], bool(c["tapped"])); a, b = collections.Counter(map(key, r["cards"])), collections.Counter(map(key, f["cards"])); good += sum((a & b).values()); miss += sum((a - b).values()); extra += sum((b - a).values()); wrong.update({("missed",) + k: v for k, v in (a - b).items()}); print(f'   {f["t"]}: missed', dict(a - b), 'extra', dict(b - a)) if a != b else None; wrong.update({("extra",) + k: v for k, v in (b - a).items()})
        f["life"] = r["life"]
    print(f"{len(seen['frames'])} quiet moments: {good} cards right, {miss} missed, {extra} that aren't there"); [print("  ", n, *k) for k, n in wrong.most_common(8)]


if __name__ == "__main__":
    what, a, b = sys.argv[1:4]; d = json.loads(pathlib.Path(a).read_text())
    if what == "table": pathlib.Path(b).write_text(json.dumps({**table(d), **({"corners": corners(sys.argv[4])} if len(sys.argv) > 4 else {})}, indent=1))
    else: s = json.loads(pathlib.Path(b).read_text()); check(d, s); s["log"] = d["log"]; pathlib.Path(b).write_text(json.dumps(s))
