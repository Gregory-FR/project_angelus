"""Makes practice photos with known answers, as bad as a cheap webcam: python3 eyes/practice.py OUTFOLDER [how many] [how bad 0-3]
A table with cards in rows, piles that show only the title, tapped cards, sleeves, glare, dice, a tilted camera, blur, noise and hard compression. Writes truth.json next to the photos."""
import json, pathlib, random, sys
import cv2, numpy as np
import find
W, H = find.W, find.H


def mat(r, w, h):
    """A busy playmat, from pieces of card art"""
    rows = [x for x in find.index() if (find.STOCK / "small" / x[0][:2] / (x[0] + ".jpg")).exists()]; a = cv2.imread(str(find.STOCK / "small" / (q := r.choice(rows))[0][:2] / (q[0] + ".jpg"))); a = a[25:110, 12:134]; m = cv2.GaussianBlur(cv2.resize(a, (w, h), interpolation=cv2.INTER_CUBIC), (0, 0), 6).astype("f4"); return np.clip(m * r.uniform(.35, .9) + np.random.default_rng(r.random().__hash__() % 2**32).normal(0, 5, (h, w, 1)), 0, 255).astype("u1")


def photo(r, rows, bad):
    """(picture, [names], [corners of each card in the picture], [how much of it shows])"""
    k = .62; cw, ch = int(W * k), int(H * k); TW, TH = 2600, 1700; t = mat(r, TW, TH); own = np.full((TH, TW), -1, "i4"); names, poses = [], []
    def put(row, x, y, turn):
        i = len(names); im = find.picture(row); pad = r.choice([0, 14, 14]); s = np.full((H + 2 * pad, W + 2 * pad, 3), r.choice([240, 30, 20]), "u1"); s[pad:pad + H, pad:pad + W] = im; m = np.full(s.shape[:2], 255, "u1")
        if r.random() < .5 * (bad > 0): g = np.zeros(s.shape[:2], "f4"); cv2.line(g, (r.randrange(-50, W), 0), (r.randrange(0, W + 90), H), 1, r.randrange(30, 150)); g = cv2.GaussianBlur(g, (0, 0), 30) * r.uniform(.2, .75); s = np.clip(s * (1 - g[..., None]) + 255 * g[..., None], 0, 255).astype("u1")  # light on the sleeve
        a = np.radians(turn); R = k * np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]]); c = np.array([W / 2, H / 2]); M = np.hstack([R, (np.array([x, y]) - R @ (c + pad))[:, None]]); warped = cv2.warpAffine(s, M, (TW, TH), flags=cv2.INTER_AREA); mm = cv2.warpAffine(m, M, (TW, TH)); sh = cv2.GaussianBlur(mm, (0, 0), 7).astype("f4") / 255; t[:] = np.clip(t * (1 - .45 * np.roll(sh, 5, (0, 1))[..., None] * (mm == 0)[..., None]), 0, 255); t[mm > 127] = warped[mm > 127]; own[mm > 127] = i; names.append(row[1].split(" // ")[0]); P = np.hstack([M[:, :2], (M[:, :2] @ [pad, pad] + M[:, 2])[:, None]]); poses.append((find.CORNERS @ P[:, :2].T + P[:, 2]))
    rows = rows[:]; r.shuffle(rows); y = ch * .75
    while y < TH - ch * .5 and rows:
        x = cw * .9; base = r.choice([0, 0, 0, 180])
        while x < TW - cw * .6 and rows:
            if r.random() < .3:  # a pile that shows titles
                n = min(len(rows), r.randrange(2, 6)); step = ch * r.uniform(.11, .2)
                for j in range(n): put(rows.pop(), x + r.uniform(-6, 6), y + (j - n / 2) * step * (1 if base == 0 else -1), base + r.uniform(-2, 2))
                x += cw * 1.25
            else: tap = r.random() < .25; put(rows.pop(), x + (cw * .2 if tap else 0), y, base + (90 if tap else 0) + r.uniform(-7, 7)); x += (ch if tap else cw) * 1.12
            if r.random() < .25: q = (int(x - cw + r.uniform(-20, 20)), int(y + r.uniform(-60, 60))); cv2.rectangle(t, q, (q[0] + 34, q[1] + 34), (235, 235, 240), -1); own[q[1]:q[1] + 34, q[0]:q[0] + 34] = -1
        y += ch * 1.3
    OW = [1920, 1600, 1280, 1280][bad]; OH = OW * 9 // 16 if bad else OW * 2 // 3; tilt = r.uniform(0, [.1, .22, .34, .42][bad]); lean = r.uniform(-.06, .06) * (bad + 1); src = np.float32([[0, 0], [TW, 0], [TW, TH], [0, TH]]); dst = np.float32([[OW * (tilt / 2 + max(0, lean)), OH * tilt * .7], [OW * (1 - tilt / 2 + min(0, lean)), OH * tilt * .7], [OW, OH], [0, OH]]); G = cv2.getPerspectiveTransform(src, dst); im = cv2.warpPerspective(cv2.GaussianBlur(t, (0, 0), .8), G, (OW, OH), flags=cv2.INTER_AREA, borderValue=(70, 95, 120)); o2 = cv2.warpPerspective(own.astype("f4"), G, (OW, OH), flags=cv2.INTER_NEAREST, borderValue=-1)
    f = im.astype("f4") * np.float32([r.uniform(1 - .1 * bad, 1 + .1 * bad) for _ in range(3)]) * r.uniform(1 - .12 * bad, 1 + .12 * bad); rng = np.random.default_rng(r.randrange(1 << 30)); f = cv2.GaussianBlur(f, (0, 0), [.3, .6, .9, 1.2][bad]); f += rng.normal(0, [1, 3, 6, 9][bad], f.shape); im = np.clip(f, 0, 255).astype("u1"); im = cv2.imdecode(cv2.imencode(".jpg", im, [1, [92, 75, 50, 35][bad]])[1], 1)
    corners = [cv2.perspectiveTransform(p[None].astype("f4"), G)[0] for p in poses]; show = [float((o2 == i).sum() / max(1, cv2.contourArea(c.astype("f4")))) for i, c in enumerate(corners)]; return im, names, corners, show


if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1]); out.mkdir(exist_ok=True); n = int(sys.argv[2]) if len(sys.argv) > 2 else 6; T = {}; all_rows = [x for x in find.index() if x[6] < 6000]
    for i in range(n):
        bad = int(sys.argv[3]) if len(sys.argv) > 3 else i % 4; r = random.Random(100 + i); names = {}; 
        for x in r.sample(all_rows, 60): names.setdefault(x[1], x)
        im, na, co, sh = photo(r, list(names.values()), bad); cv2.imwrite(str(out / f"{i}.jpg"), im); T[str(i)] = {"bad": bad, "deck": [x.split(" // ")[0] for x in names], "cards": [[a, [[round(float(v), 1) for v in p] for p in c], round(s, 2)] for a, c, s in zip(na, co, sh)]}
    (out / "truth.json").write_text(json.dumps(T)); print(n, "photos in", out)
