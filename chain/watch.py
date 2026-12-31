"""Watches a film of a table and writes down what lies there whenever it's quiet:  python3 chain/watch.py film.mp4 table.json out.json
table.json says who plays, which cards can be there, and where each player sits. The result can go straight to playtest/spot/film.mjs, which works out what triggered."""
import json, pathlib, subprocess, sys, time
import cv2, numpy as np
HERE = pathlib.Path(__file__).parent; sys.path.insert(0, str(HERE.parent / "eyes"))
import find


def quiet(film, fps=8, least=.35):
    """The moments when nothing moves: [(from, to)] in seconds"""
    w, h = 320, 180; raw = subprocess.run(["ffmpeg", "-v", "error", "-i", film, "-vf", f"fps={fps},scale={w}:{h}:flags=area,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    v = np.frombuffer(raw, "u1").reshape(-1, h, w).astype("f4"); v = np.stack([cv2.GaussianBlur(f, (0, 0), 1.2) for f in v]); still = [True] + [float((np.abs(b - a) > 9).mean()) < .0004 for a, b in zip(v, v[1:])]
    out = []; i = 0
    while i < len(still):
        j = i
        while j + 1 < len(still) and still[j + 1]: j += 1
        if (j - i) / fps >= least: out.append((i / fps, j / fps))
        i = j + 1
    # two quiet moments that look the same are one
    keep = []
    for a, b in out:
        f = v[int((a + b) / 2 * fps)]
        if keep and float((np.abs(f - keep[-1][2]) > 9).mean()) < .0008: keep[-1] = (keep[-1][0], b, f)
        else: keep.append((a, b, f))
    return [(a, b) for a, b, _ in keep]


def grab(film, t): r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", film, "-frames:v", "1", "-f", "image2pipe", "-c:v", "png", "-"], capture_output=True).stdout; return cv2.imdecode(np.frombuffer(r, "u1"), 1)


def sort(found, shape, table):
    """Gives every card its owner, and says whether it's tapped. Cards on a discard pile, or held up in the middle, are kept apart."""
    H, W = shape[:2]; cards, piles, big = [], [[] for _ in table["seats"]], []; size = lambda q: float(np.linalg.norm(q[3] - q[0])); quads = [cv2.perspectiveTransform(find.CORNERS[None], h["way"])[0] for h in found]; usual = np.median([size(q) for q in quads]) if quads else 1
    for h, q in zip(found, quads):
        x, y = q.mean(0) / (W, H); d = q[0] - q[3]; turn = np.degrees(np.arctan2(d[0], -d[1]))  # 0: its top points up
        if size(q) > usual * 1.25: big.append(h["card"]); continue
        far = lambda s: max(s["x"] - x, x - s["x"] - s["w"], 0) + max(s["y"] - y, y - s["y"] - s["h"], 0); who = min(range(len(table["seats"])), key=lambda i: far(table["seats"][i])); s = table["seats"][who]; turn = (turn - s["turn"] + 180) % 360 - 180
        if "pile" in s and abs(x - s["pile"][0]) < s["pile"][2] and abs(y - s["pile"][1]) < s["pile"][3]: piles[who].append(h["card"]); continue
        cards.append({"name": h["card"], "who": who, "tapped": bool(45 < abs(turn) < 135), "token": h["card"] in table.get("tokens", {}) and "Token" in h["card"], "x": round(float(x), 3), "y": round(float(y), 3), "sure": round(float(h["score"]), 1)})
    return cards, piles, big


def draw(im, found, out):
    v = im.copy()
    for h in found: q = cv2.perspectiveTransform(find.CORNERS[None], h["way"])[0]; cv2.polylines(v, [q.astype(int)], True, (90, 220, 90), 2, cv2.LINE_AA); cv2.putText(v, h["card"], tuple(int(z) for z in q.mean(0) - (60, 0)), 0, .55, (90, 255, 90), 2, cv2.LINE_AA)
    cv2.imwrite(out, v)


def watch(film, table, talk=True):
    names = set(table["cards"]); lib = find.Library(names, table.get("artworks", 6), {n: table["base"] / f for n, f in table.get("tokens", {}).items()}); out = []; q = quiet(film); eye = find.Eye(lib)
    if lib.missing: print("No picture of:", ", ".join(lib.missing))
    for a, b in q:
        t = time.time(); im = grab(film, (a + b) / 2); found = eye.look(im); cards, piles, big = sort(found, im.shape, table); out.append({"t": round(a, 2), "to": round(b, 2), "cards": cards, "graves": piles, "stack": [{"name": n} for n in big]})
        if "show" in table: draw(im, found, f"{table['show']}{len(out)}.jpg")
        if talk: print(f"{a:6.1f}s  {len(cards)} cards on the table, {sum(map(len, piles))} on piles, {len(big)} held up   ({time.time() - t:.0f} s)", flush=True)
    return out


if __name__ == "__main__":
    f = pathlib.Path(sys.argv[2]); T = json.loads(f.read_text()); T["base"] = f.parent; pathlib.Path(sys.argv[3]).write_text(json.dumps({"players": T["players"], "seats": T["seats"], "frames": watch(sys.argv[1], T)}))
