"""How good is it? python3 eyes/score.py FOLDER (made by practice.py) [first] [last]"""
import json, pathlib, sys, time
import cv2, numpy as np
import find


def rate(folder, which=None, least=9, show=True):
    d = pathlib.Path(folder); T = json.loads((d / "truth.json").read_text()); tot = {}
    for k, v in T.items():
        if which and int(k) not in which: continue
        t = time.time(); lib = find.Library(v["deck"]); a = time.time() - t; out, top, n = find.look(lib, cv2.imread(str(d / f"{k}.jpg")), least); left = [(c[0], np.float32(c[1]).mean(0), c[2], np.linalg.norm(np.float32(c[1][0]) - np.float32(c[1][2]))) for c in v["cards"]]; bad = []; hit = set()
        for h in out:
            m = cv2.perspectiveTransform(np.float32([[[find.W / 2, find.H / 2]]]), h["way"])[0, 0]; i = next((i for i, c in enumerate(left) if i not in hit and c[0] == h["card"] and np.linalg.norm(c[1] - m) < .12 * c[3]), None)
            if i is None: bad.append((h["card"], round(h["score"], 1)))
            else: hit.add(i)
        full = [i for i, c in enumerate(left) if c[2] > .5]; slim = [i for i, c in enumerate(left) if .06 < c[2] <= .5]; r = [len(hit & set(full)), len(full), len(hit & set(slim)), len(slim), len(bad)]; s = tot.setdefault(v["bad"], [0] * 5); tot[v["bad"]] = [x + y for x, y in zip(s, r)]
        if show: print(f"photo {k}, badness {v['bad']}: whole cards {r[0]}/{r[1]}, slivers {r[2]}/{r[3]}, wrong {r[4]} {bad[:4]}  {time.time() - t:.0f} s (first look {n})", flush=True)
    for b, s in sorted(tot.items()): print(f"badness {b}: whole {s[0]}/{s[1]} = {100 * s[0] // max(1, s[1])}%, slivers {s[2]}/{s[3]} = {100 * s[2] // max(1, s[3])}%, wrong {s[4]}")
    return tot


if __name__ == "__main__": rate(sys.argv[1], range(int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else None)
