"""Learns how to tell real card mentions from chance, from practice talks (python3 video/learn.py FOLDER sphinx|whisper [--test] [--show]). Tests on talks it didn't learn from."""
import json, pathlib, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import cards, finder, practice


def views(d):
    """The same talk with the deck known, half known, and not known."""
    return [(k, d[k + "deck"], d[k]) for k in ("deck", "part", "none") if k in d]


def ear(path): return pathlib.Path(path).name.split(".")[1]


def rows(path):
    d = json.load(open(path)); out = []
    for kind, deck, heard in views(d):
        N, cs = finder.candidates(heard, deck); X = []; y = []
        for c in cs: names = {n for n, k in N.cards[c["i"]]}; y.append(any(t[0] in names and abs(t[1] - c["start"]) < 2 for t in d["truth"])); X.append(finder.spread(c))
        X = np.array(X); y = np.array(y); r = np.random.default_rng(1); keep = y | (r.random(len(y)) < .25) | (np.array([c["sim"] for c in cs]) > .85); w = np.where(y | (np.array([c["sim"] for c in cs]) > .85), 1, 4.0); out.append((X[keep], y[keep], w[keep]))
    return [np.concatenate(z) for z in zip(*out)]


def fit(X, y, w, l2=1.0):
    b = np.zeros(X.shape[1])
    for _ in range(40):
        p = 1 / (1 + np.exp(-np.clip(X @ b, -30, 30))); g = X.T @ (w * (p - y)) + l2 * b; H = (X * (w * p * (1 - p))[:, None]).T @ X + l2 * np.eye(len(b)); d = np.linalg.solve(H, g); b -= d * min(1, 4 / max(1e-9, np.abs(d).max()))
        if np.abs(d).max() < 1e-4: break
    return b


def test(path):
    d = json.load(open(path)); out = {}
    for kind, deck, heard in views(d): cues = finder.find(heard, deck, ear=ear(path)); ok, doubt, bad, weak, left, wrong = practice.score([tuple(t) for t in d["truth"]], cues); out[kind] = [len(d["truth"]), ok, doubt, bad, weak]; out[kind + "x"] = ([(m[0], " ".join(x[0] for x in heard if m[1] - .6 < x[1] < m[1] + 1.6)) for m in left], [(c["card"], c["sure"], c["heard"]) for c in wrong])
    return out


if __name__ == "__main__":
    files = sorted(pathlib.Path(sys.argv[1]).glob(f"*.{sys.argv[2]}.json"), key=lambda p: int(p.name.split(".")[0])); train = [f for f in files if int(f.name.split(".")[0]) % 10 < 7]; held = [f for f in files if int(f.name.split(".")[0]) % 10 >= 7]; here = pathlib.Path(__file__).parent
    with ProcessPoolExecutor(4) as ex:
        if "--test" not in sys.argv:
            X, y, w = [np.concatenate(z) for z in zip(*ex.map(rows, train))]; b = fit(X, y, w); json.dump({"about": f"learned from {len(train)} practice talks", "names": finder.FEATURES, "weights": [round(float(v), 4) for v in b]}, open(here / f"learned-{sys.argv[2]}.json", "w")); print(f"{len(y)} examples, {int(y.sum())} real")
    with ProcessPoolExecutor(4) as ex: res = list(ex.map(test, held))
    for kind in [k for k in ("deck", "part", "none") if k in res[0]]:
        some = [r[kind] for r in res if kind in r]
        if not some: continue
        t = np.sum(some, 0); print(f"{kind}: {t[0]} names; {t[1] / t[0]:.0%} found, {t[2] / t[0]:.0%} with a question mark, {1 - (t[1] + t[2]) / t[0]:.0%} missed; wrong {t[3]}, wrong with a question mark {t[4]}")
        if "--show" in sys.argv:
            for r in res[:12]:
                for m in r[kind + "x"][0]: print("     missed", *m, sep=" | ")
                for m in r[kind + "x"][1]: print("     wrong ", *m, sep=" | ")
