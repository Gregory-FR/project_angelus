"""Writes the first version of a video script by itself, from a film alone:  python3 chain/draft.py film.mp4 table.json found.json out.txt
The cards that pop up come from listening; the bars and life totals come from what playtest/spot/film.mjs worked out (--out found.json). You then change whatever you like."""
import collections, json, os, pathlib, sys, tempfile
HERE = pathlib.Path(__file__).parent; sys.path[:0] = [str(HERE.parent / "video"), str(HERE.parent / "films")]
import cards, finder, listen, script
from direct import SEATS, COLOURS, names


def say(t, players):
    """What a trigger did, in one line"""
    d = t["did"]; by = collections.defaultdict(list); out = []
    for i, n in enumerate(d["life"]):
        if n: by[n].append(players[i])
    out += [f"{names(v)} {'lose' if len(v) > 1 else 'loses'} {-n} life" for n, v in sorted(by.items()) if n < 0] + [f"{names(v)} {'gain' if len(v) > 1 else 'gains'} {n} life" for n, v in sorted(by.items()) if n > 0]
    for kind, on in d["counters"].items():
        n = max(on.values()); one = next(iter(on)).replace(" Token", ""); out.append(f"{n} {'' if kind == '+1/+1' else kind + ' '}counter{'s' if n > 1 else ''} on {one if len(on) == 1 else str(len(on)) + ' creatures'}")
    for name, n in d["tokens"].items():
        if not d["counters"]: out.append(f"{players[t['who']]} makes {n} {name.replace(' Token', '')} token{'s' if n > 1 else ''}")
    for i, n in enumerate(d["draws"]):
        if n: out.append(f"{players[i]} draws {n} card{'s' if n > 1 else ''}")
    return ". ".join(out)


def lines(found, seats):
    """[(time, line)] for bars and life totals"""
    P = found["players"]; out = []
    for f in found["found"]:
        at = f["from"] + .6; left = list(f["life"]); room = max(2.0, f["to"] - at - 1)
        shown = [t for t in f["triggers"] if not t.get("mana") and say(t, P)]; want = [min(6, .35 * (t["times"] - 1)) + 1.4 for t in shown]; k = min(1, room / max(.1, sum(want)))
        for t, w in zip(shown, want):
            w *= k; over = max(0, w - 1.2 * k) if t["times"] > 1 else 0; text = say(t, P); out.append((at, f'{script.clock(at)} | {t["name"]} | bar {seats[t["who"]]}{f" x{t["times"]} over {over:.1f}s" if t["times"] > 1 else ""} text "{text}" for {max(3.2, over + 2.6):.1f}s'))
            d = t["did"]["life"]
            if any(d):
                even = all(n % t["times"] == 0 for n in d) and over; steps = t["times"] if even else 1
                for i in range(steps): x = at + .15 + (over * i / max(1, steps - 1) if even else over); out.append((x, f"{script.clock(x)} | life | " + ", ".join(f"{P[i_]} {n // steps:+d}" for i_, n in enumerate(d) if n)))
                left = [a - b for a, b in zip(left, d)]
            at += w
        if any(left): x = max(at, f["to"] - .5) if f["triggers"] else f["to"]; out.append((x, f"{script.clock(x)} | life | " + ", ".join(f"{P[i]} {n:+d}" for i, n in enumerate(left) if n)))
    return out


if __name__ == "__main__":
    film, table, found, out = sys.argv[1:5]; T, F = (json.loads(pathlib.Path(p).read_text()) for p in (table, found)); deck = [c for c in T["cards"] if cards.find(c)]; n = len(F["players"])
    with tempfile.TemporaryDirectory() as d: wav = d + "/a.wav"; listen.audio(film, wav); heard = listen.sphinx(wav, deck)
    L = lines(F, SEATS[n]); seen = {}; bars = [(t, l.split(" | ")[1]) for t, l in L if " | bar " in l]
    for c in finder.find(heard, deck):
        name = c["card"]; skip = c["sure"] < .5 or name not in deck or name in seen and c["start"] - seen[name] < 25 or any(b == name and abs(t - c["start"]) < 4 for t, b in bars)
        if not skip: seen[name] = c["start"]
        L.append((c["start"], f'{script.clock(c["start"])} | {"" if c["sure"] >= .5 else "?"}{name} | {"skip" if skip else "pop right big for 3s"} | "{c["heard"]}"'))
    order = [1, 2, 0, 3] if n == 4 else [1, 2, 0] if n == 3 else [1, 0]; who = ", ".join(f"{F['players'][i]} {COLOURS[i]} {F['start'][i]}" for i in order)
    pathlib.Path(out).write_text(f"video: {os.path.relpath(film, pathlib.Path(out).parent)}\nframe: full\nsounds: yes\nplayers: {who}\napproved: no\n\n" + "\n".join(l for _, l in sorted(L, key=lambda x: x[0])) + "\n"); print(out, len(bars), "bars,", len(seen), "cards shown")
