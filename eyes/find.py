"""Finds the cards of a known deck in a photo of a table.

1. Points that stand out in the photo (SIFT, from OpenCV) are matched with those of the card pictures, and each card must fit as one flat rectangle.
2. All cards lie on the same flat table. The cards that are found give the way back to a view from straight above, where every card has the same size.
3. In that view the search starts again. A card can only be turned and moved there, so a few matching points are enough. Then the picture itself is compared, piece by piece; hidden pieces don't count against it.
"""
import json, pathlib, sys, time, urllib.request
import cv2, numpy as np
HERE = pathlib.Path(__file__).parent; STOCK = HERE / "stock"; W, H = 366, 510  # a card, in dots
UA = {"User-Agent": "AngelusTools/1.0", "Accept": "*/*"}
CORNERS = np.float32([[0, 0], [W, 0], [W, H], [0, H]])


def root(d): return np.sqrt(d / np.maximum(1e-6, d.sum(1, keepdims=True))).astype("f4") if d is not None else np.zeros((0, 128), "f4")


def index():
    f = STOCK / "index.json"
    if not f.exists(): raise SystemExit("There is no list of artworks yet. Run: python3 eyes/getart.py")
    return json.loads(f.read_text())


def picture(r):
    if r[0] == "extra": return cv2.resize(cv2.imread(r[5]), (W, H), interpolation=cv2.INTER_AREA)
    f = STOCK / "normal" / (r[0] + ".jpg")
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(r[5].replace("/small/", "/normal/"), headers=UA), timeout=60) as a: f.write_bytes(a.read())
        time.sleep(.05)
    return cv2.resize(cv2.imread(str(f)), (W, H), interpolation=cv2.INTER_AREA)


GRID = [(x, y) for y in range(12, H - 46, 46) for x in range(12, W - 46, 46)]


def patches(g, blur):
    """Every piece of a card at half size, evened out so that light and colour casts don't matter: (pieces x dots, how clear each one is)"""
    g = cv2.GaussianBlur(g, (0, 0), blur).astype("f4"); p = np.stack([cv2.resize(g[y:y + 46, x:x + 46], (23, 23), interpolation=cv2.INTER_AREA).ravel() for x, y in GRID]); p -= p.mean(1, keepdims=True); n = np.linalg.norm(p, axis=1, keepdims=True); return p / np.maximum(n, 1e-6), n[:, 0] / 23


class Library:
    """The card pictures to look for. Every artwork of every card in the deck."""
    def __init__(s, names, most=40, extra=()):
        """extra: {name: picture file} for things without a card, such as tokens"""
        want = {n.split(" // ")[0].lower() for n in names} - {n.lower() for n in extra}; s.rows = [["extra", n, n, "", "", str(f), 0] for n, f in dict(extra).items()]; count = {}
        for r in index():
            k = r[1].split(" // ")[0].lower()
            if k in want and count.get(k, 0) < most: count[k] = count.get(k, 0) + 1; s.rows.append(r)
        s.names = [r[1].split(" // ")[0] for r in s.rows]; s.missing = sorted(want - set(count)); s.pics = [picture(r) for r in s.rows]; s.grey = [cv2.cvtColor(p, cv2.COLOR_BGR2GRAY) for p in s.pics]
        sift = cv2.SIFT_create(900, contrastThreshold=.015); P, D, O, A, Z = [], [], [], [], []
        for i, g in enumerate(s.grey):
            for k in (1, .5, .28):  # also as it looks from further away
                q = g if k == 1 else cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA); kp, d = sift.detectAndCompute(q, None)
                P += [(x.pt[0] / k, x.pt[1] / k) for x in kp]; A += [x.angle for x in kp]; Z += [x.size / k for x in kp]; D.append(root(d)); O += [i] * len(kp)
        s.P, s.A, s.Z, s.O, s.D = np.float32(P), np.float32(A), np.float32(Z), np.array(O), np.vstack(D); s.fl = cv2.FlannBasedMatcher(dict(algorithm=1, trees=6), dict(checks=128)); s.fl.add([s.D]); s.fl.train(); _, s.who = np.unique(s.names, return_inverse=True)

    def judge(s, g, h, free):
        """Which picture of all agrees best with what's visible here? (name, row, how many pieces), or None when it's not clear"""
        if not hasattr(s, "bits"): q = [patches(g, 2) for g in s.grey]; s.bits = np.stack([a for a, _ in q]); s.clear = np.stack([b for _, b in q]) > 5
        a, v = patches(cv2.warpPerspective(g, np.linalg.inv(h["top"]), (W, H), flags=cv2.INTER_AREA), 1); fit = np.einsum("rpd,pd->rp", s.bits, a) * s.clear * (v > 2)[None] * free[None]; good = np.clip(fit - .4, 0, None).sum(1); i = int(good.argmax()); now = max((good[r] for r in range(len(s.rows)) if s.names[r] == h["card"]), default=0)
        return (s.names[i], i) if s.names[i] != h["card"] and good[i] > now * 1.15 + .3 else None

    def match(s, d, k=6, ratio=.85):
        """[(point in the photo, point in the library)]: close, and closer than the best match with any other card"""
        if len(d) < 2: return np.zeros((0, 2), int)
        m = s.fl.knnMatch(d, k=k); out = []
        for row in m:
            if not row: continue
            a = row[0]; w = s.who[s.O[a.trainIdx]]; other = next((x.distance for x in row if s.who[s.O[x.trainIdx]] != w), None)
            if other is None or a.distance < ratio * other: out += [(a.queryIdx, x.trainIdx) for x in row if s.who[s.O[x.trainIdx]] == w and x.distance < a.distance * 1.15]
        return np.array(out).reshape(-1, 2)


def quad_ok(q, least=1500):
    if not np.isfinite(q).all() or not cv2.isContourConvex(q.astype("f4")): return False
    s = [np.linalg.norm(q[i] - q[(i + 1) % 4]) for i in range(4)]
    return cv2.contourArea(q.astype("f4")) > least and max(s) / min(s) < 5 and .5 < s[0] / s[2] < 2 and .5 < s[1] / s[3] < 2 and cv2.contourArea(q.astype("f4"), True) > 0


def first(lib, grey, sift):
    """Cards that can be found in the photo as it is: [(name, row, points that fit, way from card to photo)]"""
    out = {}
    kp, d = sift.detectAndCompute(grey, None); P = np.float32([k.pt for k in kp]); m = lib.match(root(d))
    for i in np.unique(lib.O[m[:, 1]]) if len(m) else ():
        v = m[lib.O[m[:, 1]] == i]
        if len(v) < 7: continue
        M, ok = cv2.findHomography(lib.P[v[:, 1]], P[v[:, 0]], cv2.RANSAC, 4, maxIters=4000)
        if M is None: continue
        n = len(np.unique(v[ok.ravel() > 0, 0])); q = cv2.perspectiveTransform(CORNERS[None], M)[0]
        if n >= 9 and quad_ok(q) and n > out.get(lib.names[i], (0, 0, 0))[2]: out[lib.names[i]] = (lib.names[i], i, n, M)
    return sorted(out.values(), key=lambda x: -x[2])


def misfit(M, quads):
    """How far each card is from being W by H when seen through M. 0 is perfect."""
    out = []
    for q in quads:
        z = q @ M[2, :2] + M[2, 2]
        if z.min() * z.max() <= 0: out.append([9.0] * 6); continue
        a, b, c, d = (q @ M[:2, :2].T + M[:2, 2]) / z[:, None]; n = np.linalg.norm; g = np.hypot(W, H)
        out.append([np.log(max(1e-9, v)) for v in (n(b - a) / W, n(c - d) / W, n(d - a) / H, n(c - b) / H, n(c - a) / g, n(d - b) / g)])
    return np.clip(np.array(out), -9, 9)


def table(found, most=3):
    """The ways from the photo to a view from above, where each card is W by H. Cards that lie in one plane together count together: a card on a screen or held up doesn't fit with those on the table."""
    quads = [cv2.perspectiveTransform(CORNERS[None], f[3])[0].astype("f8") for f in found]; n = np.array([f[2] for f in found], float); out = []
    for f, q0 in list(zip(found, quads))[:12]:
        c = q0.mean(0); size = np.sqrt(cv2.contourArea(q0.astype("f4"))); N = np.array([[1 / size, 0, -c[0] / size], [0, 1 / size, -c[1] / size], [0, 0, 1]]); qs = [(q - c) / size for q in quads]; M = np.linalg.inv(N @ f[3]); M /= M[2, 2]; x = M.ravel()[:8].copy(); s = np.array([1e-2] * 6 + [1e-5] * 2); limit = .35
        for turn in range(3):
            fit = np.abs(misfit(np.append(x, 1).reshape(3, 3), qs)).max(1); use = np.where(fit < limit)[0]
            if not len(use): break
            w = np.minimum(1, n[use] / 40)[:, None]; go = lambda x: (misfit(np.append(x, 1).reshape(3, 3), [qs[i] for i in use]) * w).ravel(); e = go(x); lam = 1e-3
            for _ in range(40):
                J = np.stack([(go(x + s * (np.arange(8) == j)) - e) for j in range(8)], 1); A = J.T @ J; new = x + s * np.linalg.solve(A + lam * np.diag(np.diag(A) + 1e-12), -J.T @ e); r = go(new)
                if (r ** 2).sum() < (e ** 2).sum(): x, e, lam = new, r, lam * .4
                else: lam *= 5
                if lam > 1e9: break
            limit = .2
        fit = np.abs(misfit(np.append(x, 1).reshape(3, 3), qs)).max(1); use = np.where(fit < .15)[0]; out.append((float(np.minimum(n[use], 40).sum() * len(use)), set(use.tolist()), np.append(x, 1).reshape(3, 3) @ N))
    keep = []
    for w, use, M in sorted(out, key=lambda x: -x[0]):
        if w and not any(len(use & u) > .5 * len(use) for _, u, _ in keep): keep.append((w, use, M))
    return keep[:most]


def above(im, M, most=5200, near=()):
    """The photo from above. Leaves out what is behind the camera's horizon or absurdly far. (picture, way from photo to it, which part is photo, scale)"""
    h, w = im.shape[:2]; M = M / abs(M[2, 2]); c = np.float32([[x, y] for x in np.linspace(0, w, 24) for y in np.linspace(0, h, 32)]); z = c @ M[2, :2] + M[2, 2]
    # how big one dot of the photo gets there; past 6 times a normal one there's nothing to read
    J = np.abs(np.linalg.det(M) / np.where(np.abs(z) < 1e-9, 1e-9, z) ** 3); s0 = np.sign(np.median(z)); good = (z * s0 > 1e-6) & (J < 12 * np.median(J[z * s0 > 1e-6])); t = cv2.perspectiveTransform(c[good][None], M)[0]; lo, hi = t.min(0), t.max(0)
    if len(near): q = np.concatenate([cv2.perspectiveTransform(CORNERS[None], f[3])[0] for f in near]); q = cv2.perspectiveTransform(q[None].astype("f8"), M)[0]; lo, hi = np.maximum(lo, q.min(0) - 5 * W), np.minimum(hi, q.max(0) + 5 * W)  # not miles away from the cards
    k = min(1.0, most / max(hi - lo)); A = np.array([[k, 0, -lo[0] * k], [0, k, -lo[1] * k], [0, 0, 1]]) @ M; size = tuple(int(v) for v in np.ceil((hi - lo) * k))
    return cv2.warpPerspective(im, A, size, flags=cv2.INTER_CUBIC), A, cv2.warpPerspective(np.full((h, w), 255, "u1"), A, size), k


NY, NX, KNOWN = len(range(12, H - 46, 46)), len(range(12, W - 46, 46)), {}
def tiles(p): return p[12:12 + NY * 46, 12:12 + NX * 46].reshape(NY, 46, NX, 46).transpose(0, 2, 1, 3).reshape(NY * NX, -1)


def compare(ref, seen, mask):
    """How well two pictures of a card agree, piece by piece, from 1 (the same) to -1. Exactly -1: nothing to see on this piece. Light and colour casts don't matter."""
    at = (ref.ctypes.data, ref.shape)
    if at not in KNOWN:
        if len(KNOWN) > 4000: KNOWN.clear()
        a = tiles(cv2.GaussianBlur(ref, (0, 0), 2).astype("f4")); a = a - a.mean(1, keepdims=True); KNOWN[at] = (a, np.sqrt((a * a).mean(1)), ref)
    a, u, _ = KNOWN[at]; b = tiles(cv2.GaussianBlur(seen, (0, 0), 1).astype("f4")); b = b - b.mean(1, keepdims=True); v = np.sqrt((b * b).mean(1)); r = np.where(v > 2, (a * b).mean(1) / np.maximum(u * v, 1e-6), 0.0)
    return np.where((tiles(mask).min(1) == 0) | (u <= 5), -1.0, r)


def second(lib, im, M, found, most=5200, only=None):
    """Looks again from above. Every guess: {card, row, points, way (card to photo), top (card to view), pieces, k}"""
    top, A, mask, k = above(im, M, most, near=found); mask = mask if only is None else cv2.bitwise_and(mask, cv2.warpPerspective(only, A, mask.shape[::-1])); g = cv2.cvtColor(top, cv2.COLOR_BGR2GRAY); g = cv2.createCLAHE(2.5, (12, 12)).apply(g); box = cv2.boundingRect(cv2.findNonZero(mask)) if mask.any() else (0, 0, 32, 32); pad = 40; x0, y0 = max(0, box[0] - pad), max(0, box[1] - pad); part = np.s_[y0:box[1] + box[3] + pad, x0:box[0] + box[2] + pad]  # only the part where something may have changed
    kp, d = cv2.SIFT_create(0, contrastThreshold=.012, edgeThreshold=15).detectAndCompute(g[part], cv2.erode(mask, np.ones((9, 9)))[part]); P = np.float32([(x.pt[0] + x0, x.pt[1] + y0) for x in kp]); an, sz = np.float32([x.angle for x in kp]), np.float32([x.size for x in kp]); m = lib.match(root(d), ratio=.92); hyp = []
    if not len(m): return hyp, top, k, A
    a, b = m[:, 0], m[:, 1]; r = sz[a] / (lib.Z[b] * k); ok = (r > .6) & (r < 1.7); a, b = a[ok], b[ok]; turn = np.radians(an[a] - lib.A[b]); own = lib.O[b]
    cs, sn = np.cos(turn), np.sin(turn); mid = lib.P[b] - [W / 2, H / 2]; ctr = P[a] - k * np.stack([cs * mid[:, 0] - sn * mid[:, 1], sn * mid[:, 0] + cs * mid[:, 1]], 1)  # where each pair says that the middle of the card is
    for i in np.unique(own):
        v = np.where(own == i)[0]; used = set(); near = (np.linalg.norm(ctr[v][:, None] - ctr[v][None], axis=2) < 45 * k + 6) & (np.abs((turn[v][:, None] - turn[v][None] + np.pi) % (2 * np.pi) - np.pi) < .22); cnt = near.sum(1)
        tried = 0
        for j in np.argsort(-cnt):
            if cnt[j] < 2 or tried == 14: break
            if j in used: continue
            tried += 1
            t = v[near[j]]; used |= set(np.where(near[j])[0]); S, inl = cv2.estimateAffinePartial2D(lib.P[b[t]], P[a[t]], method=cv2.RANSAC, ransacReprojThreshold=7 * k + 1.5)
            if S is None or not .86 < np.hypot(S[0, 0], S[1, 0]) / k < 1.16: continue
            n = len(np.unique(np.round(P[a[t[inl.ravel() > 0]]] / 3), axis=0))
            if n < 3: continue
            seen = cv2.warpAffine(g, S, (W, H), flags=cv2.WARP_INVERSE_MAP | cv2.INTER_AREA); mk = cv2.warpAffine(mask, S, (W, H), flags=cv2.WARP_INVERSE_MAP); S = np.vstack([S, [0, 0, 1]]); hyp.append({"card": lib.names[i], "row": i, "points": n, "top": S, "way": np.linalg.inv(A) @ S, "pieces": compare(lib.grey[i], seen, mk)})
    return hyp, top, k, A


def settle(hyp, shape, least=9, owned=None, share=0):
    """Goes from the clearest to the least clear. What a card explains, another can't claim: frames of different cards look alike."""
    owned = np.zeros(shape[:2], "u1") if owned is None else owned; out = []; left = [dict(h, pieces=h["pieces"].copy()) for h in hyp]; at = [(x + 23, y + 23) for y in range(12, H - 46, 46) for x in range(12, W - 46, 46)]
    for h in left: h["spots"] = cv2.perspectiveTransform(np.float32(at)[None], h["top"])[0]
    def score(h):
        free = [p for p, (x, y) in zip(h["pieces"], h["spots"]) if 0 <= int(y) < shape[0] and 0 <= int(x) < shape[1] and not owned[int(y), int(x)]]
        if share and h["points"] < 15 and sum(p > .6 for p in free) < share * sum(p > -1 for p in free): return 0  # most of what should be visible isn't there
        return sum(1 for p in free if p > .6) + .7 * sum(1 for p in free if p > .8) + min(h["points"], 40) * (len(free) / max(1, len(h["pieces"]))) * 1.0
    while left:
        for h in left: h["score"] = score(h)
        left.sort(key=lambda h: -h["score"]); h = left.pop(0)
        if h["score"] < least: break
        out.append(h); mid = h["spots"].mean(0)
        k = np.hypot(h["top"][0, 0], h["top"][1, 0]); left = [x for x in left if np.linalg.norm(x["spots"].mean(0) - mid) > 32 * k]
        if h.get("pile"): cv2.fillConvexPoly(owned, cv2.perspectiveTransform(CORNERS[None], h["top"])[0].astype("i4"), 1); continue
        for p, sp in zip(h["pieces"], h["spots"]):
            if p > .5: q = cv2.boxPoints(((float(sp[0]), float(sp[1])), (48 * k, 48 * k), float(np.degrees(np.arctan2(h["top"][1, 0], h["top"][0, 0]))))); cv2.fillPoly(owned, [q.astype(int)], 1)
    return out


def look(lib, im, least=9, talk=False):
    cv2.setRNGSeed(1)
    """Every card found: {card, row, score, way, ...}, and the view from above."""
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY); best = []
    for k in (1, .5, 2):
        if k * max(g.shape) > 4600: continue
        f = first(lib, cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC) if k != 1 else g, cv2.SIFT_create(0, contrastThreshold=.015)); f = [(a, b, c, np.diag([1 / k, 1 / k, 1]) @ d) for a, b, c, d in f]
        if len(f) > len(best): best = f
        if len(best) > 5: break
    if not best: return [], None, 0
    res = []
    for w, use, M in table(best, 2):
        near = [best[i] for i in use]
        for again in (0, 1):
            hyp, top, k, A = second(lib, im, M, near); owned = np.zeros(top.shape[:2], "u1"); out = settle(hyp, top.shape, least, owned); res.append((sum(h["score"] for h in out), out, top, A, k, owned)); sure = [(h["card"], h["row"], h["points"], h["way"]) for h in out if h["points"] >= 12]
            if again or len(sure) < 2: break
            t = table(sorted(sure, key=lambda f: -f[2]), 1)
            if not t: break
            M = t[0][2]; near = sure  # with more cards the table is known better
    s, out, top, A, k, owned = max(res, key=lambda r: r[0]); return finish(lib, im, top, A, k, out, owned, out), top, len(best)


BASICS = {"Plains", "Island", "Swamp", "Mountain", "Forest", "Wastes"}
STRIPS = {"left": (6, 10, 84, 490), "right": (276, 10, 84, 490), "top": (10, 6, 346, 76), "bottom": (10, 428, 346, 76),
          "thin left": (8, 10, 50, 490), "thin right": (308, 10, 50, 490), "thin top": (10, 8, 346, 48), "thin bottom": (10, 454, 346, 48)}  # x, y, wide, high


def siblings(lib, g, mask, cards, owned):
    """Piles of the same card, as people lay out lands and tokens: looks beside every found card for a copy that peeks out by an edge, turned a little more or less."""
    new = []; cards = [h for h in cards if h["card"] in BASICS or "Token" in h["card"]]; m = 260; half = np.diag([.5, .5, 1.0])
    for h in cards:
        if h.get("calm") and "beside" in h: new += h["beside"]; continue  # nothing moved around it since the last time
        mine = []; ref = lib.grey[h["row"]]; rs = cv2.resize(ref, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA); rs = cv2.GaussianBlur(rs, (0, 0), 1); peaks = []
        for turn in (0, -3, 3, 90, 87, 93, -90, -87, -93):
            c, n = np.cos(np.radians(turn)), np.sin(np.radians(turn)); R = np.array([[c, -n, W / 2 - c * W / 2 + n * H / 2], [n, c, H / 2 - n * W / 2 - c * H / 2], [0, 0, 1]]); S = h["top"] @ R; T = S @ np.array([[1, 0, -m], [0, 1, -m], [0, 0, 1.0]])
            view = cv2.warpAffine(g, (T @ np.diag([2, 2, 1.0]))[:2], (W // 2 + m, H // 2 + m), flags=cv2.WARP_INVERSE_MAP | cv2.INTER_AREA); view = cv2.GaussianBlur(view, (0, 0), .8)
            for x, y, w, hh in STRIPS.values():
                x, y, w, hh = x // 2, y // 2, w // 2, hh // 2; r = cv2.matchTemplate(view, rs[y:y + hh, x:x + w], cv2.TM_CCOEFF_NORMED)
                for _ in range(5):
                    _, v, _, (px, py) = cv2.minMaxLoc(r)
                    if v < .45: break
                    r[max(0, py - 7):py + 8, max(0, px - 7):px + 8] = -1; dx, dy = (px - x) * 2 - m, (py - y) * 2 - m
                    if np.hypot(dx, dy) > 32: peaks.append((v, dx, dy, S))
        for v, dx, dy, S in sorted(peaks, key=lambda p: -p[0])[:36]:
            a = S @ np.array([[1, 0, dx], [0, 1, dy], [0, 0, 1.0]]); best = None
            for sx, sy in ((0, 0), (-3, 0), (3, 0), (0, -3), (0, 3)):  # to the dot
                b = a @ np.array([[1, 0, sx], [0, 1, sy], [0, 0, 1.0]]); seen = cv2.warpAffine(g, b[:2], (W, H), flags=cv2.WARP_INVERSE_MAP | cv2.INTER_AREA); mm = cv2.warpAffine(mask, b[:2], (W, H), flags=cv2.WARP_INVERSE_MAP); c = compare(ref, seen, mm)
                if best is None or (c > .6).sum() > best[0]: best = ((c > .6).sum(), b, c)
            mine.append({"card": h["card"], "row": h["row"], "points": 0, "top": best[1], "pieces": best[2], "pile": True})
        h["beside"] = mine; new += mine
    return new


def finish(lib, im, top, A, k, cards, owned, new):
    """After the first round: piles of the same card, and the doubtful ones once more against every other picture."""
    back = np.linalg.inv(A); gr = cv2.cvtColor(top, cv2.COLOR_BGR2GRAY); all_ = cv2.warpPerspective(np.full(im.shape[:2], 255, "u1"), A, top.shape[1::-1]); mid = lambda h: cv2.perspectiveTransform(CORNERS[None], h["top"])[0].mean(0)
    for h in cards: h["top"] = A @ h["way"]; h["top"] = h["top"] / h["top"][2, 2]
    for h in cards:  # a card that's seen nearly whole lies on top: whatever peeks out from under it must do so outside its edges
        p = h["pieces"]; seen = (p > -1).sum()
        if seen >= 25 and (p > .5).sum() > .7 * seen: cv2.fillConvexPoly(owned, cv2.perspectiveTransform(CORNERS[None], h["top"])[0].astype("i4"), 1)
    high, wide = im.shape[:2]; slack = wide * .004
    def inside(h): q = cv2.perspectiveTransform(CORNERS[None], back @ h["top"])[0]; return (q > -slack).all() and (q < (wide + slack, high + slack)).all()  # a mere guess that sticks out of the picture is no card
    for _ in range(8):
        mids = [mid(h) for h in cards]; hyp = [h for h in siblings(lib, gr, all_, new, owned) if all(np.linalg.norm(mid(h) - m) > 32 * k for m in mids) and inside(h)]; new = settle(hyp, top.shape, 7, owned, .42)
        for h in new: h["way"] = back @ h["top"]
        cards = cards + new
        if not new: break
    # Cards that lie on top hide pieces of those below: only pieces that belong to one card count
    cover = np.zeros(top.shape[:2], "i4")
    for h in cards: m = np.zeros(cover.shape, "u1"); cv2.fillConvexPoly(m, cv2.perspectiveTransform(CORNERS[None], h["top"])[0].astype("i4"), 1); cover += m
    for h in cards:
        if h["points"] >= 25: continue
        at = cv2.perspectiveTransform((np.float32(GRID) + 23)[None], h["top"])[0].astype(int); free = np.array([0 <= y < cover.shape[0] and 0 <= x < cover.shape[1] and cover[y, x] == 1 for x, y in at])
        if free.sum() < 6: continue
        better = lib.judge(gr, h, free)
        if better: h["card"], h["row"] = better
    return cards


def quad(h, shape): m = np.zeros(shape, "u1"); cv2.fillConvexPoly(m, cv2.perspectiveTransform(CORNERS[None], h["way"])[0].astype("i4"), 1); return m


class Eye:
    """For a film with a camera that stands still: works out where the table is once, and after that only looks where something changed."""
    def __init__(s, lib, least=6, corners=None): s.lib, s.least, s.M, s.cards, s.last, s.corners, s.held = lib, least, None, [], None, corners, []
    def plane(s, best, shape):
        """The way to a view from straight above. With the table's corners known, one card is enough: only the sizes are missing."""
        if s.corners is None: t = table(best, 1); return t[0][2] if t else None
        h, w = shape[:2]; F = cv2.getPerspectiveTransform(np.float32(s.corners) * np.float32([w, h]), np.float32([[0, 0], [1, 0], [1, 1], [0, 1]])); A, b, wt = [], [], []
        for f in best:
            q = cv2.perspectiveTransform(CORNERS[None], F @ f[3])[0].astype("f8")
            for i, long in ((0, W), (1, H), (2, W), (3, H)): e = (q[(i + 1) % 4] - q[i]) / long; A.append(e ** 2); b.append(1.0); wt.append(min(40, f[2]))
        if not A: return None
        A, b, wt = np.array(A), np.array(b), np.array(wt, float); use = np.ones(len(b), bool)
        for _ in range(4):  # the odd one out doesn't count
            x = np.linalg.lstsq(A[use] * wt[use, None], b[use] * wt[use], rcond=None)[0]; off = np.abs(A @ x - 1); use = off <= max(.12, np.median(off) * 1.5)
            if use.sum() < 2: return None
        if x.min() <= 0: return None
        return np.diag([np.sqrt(x[0]), np.sqrt(x[1]), 1]) @ F
    def look(s, im):
        cv2.setRNGSeed(1)
        soft = cv2.GaussianBlur(im, (0, 0), 1.5).astype("i2"); wide = max(im.shape); before = list(s.cards)
        if s.M is None:
            g = cv2.createCLAHE(2.5, (12, 12)).apply(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)); best = []
            for k in (1, 2, 3):
                if k * wide > 4600: break
                f = first(s.lib, cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC) if k != 1 else g, cv2.SIFT_create(0, contrastThreshold=.015)); f = [(a, b, c, np.diag([1 / k, 1 / k, 1]) @ d) for a, b, c, d in f]; best = max(best, f, key=len)
                if len(best) > 4: break
            s.M = s.plane(best, im.shape)
            if s.M is None: return []
            only = None; hyp, top, k, A = second(s.lib, im, s.M, [], round(wide * 1.5)); sure = [(h["card"], h["row"], h["points"], h["way"]) for h in settle(hyp, top.shape, s.least, None, .42) if h["points"] >= 10]
            if len(sure) > 2: s.M = s.plane(sorted(sure, key=lambda f: -f[2]), im.shape) if s.plane(sure, im.shape) is not None else s.M  # with more cards it's known better
            only = None; s.cards = []; again = []
        else:
            d = (np.abs(soft - s.last).max(2) > 22).astype("u1"); d = cv2.morphologyEx(d, cv2.MORPH_OPEN, np.ones((3, 3))); n = max(3, wide // 240); d = cv2.dilate(d, np.ones((n, n))); keep = []; again = []; only = d * 255
            for h in s.cards:
                q = cv2.perspectiveTransform(CORNERS[None], h["way"])[0].astype("i4"); m = np.zeros(d.shape, "u1"); cv2.fillConvexPoly(m, q, 1)
                f = d[m > 0].mean()
                if f < .03: keep.append(h)
                elif f < .6: again.append((h, f)); only |= m * 255  # most of it is as it was: it's probably still there
                else: only |= m * 255
            s.cards = keep
            for h in keep: q = cv2.perspectiveTransform(CORNERS[None], h["way"])[0]; c = q.mean(0); m = np.zeros(d.shape, "u1"); cv2.fillConvexPoly(m, ((q - c) * 2.6 + c).astype("i4"), 1); h["calm"] = not (d & m).any()
            if not d.any(): return s.cards + s.held
            s.held = [h for h in s.held if d[quad(h, d.shape) > 0].mean() < .03]
            only = cv2.dilate(only, np.ones((n * 2 + 1, n * 2 + 1)))
        s.last = soft; hyp, top, k, A = second(s.lib, im, s.M, [], round(wide * 1.5), only); owned = np.zeros(top.shape[:2], "u1")
        for h in s.cards: cv2.fillConvexPoly(owned, cv2.perspectiveTransform(CORNERS[None], A @ h["way"])[0].astype("i4"), 1)
        mids = [cv2.perspectiveTransform(CORNERS[None], A @ h["way"])[0].mean(0) for h in s.cards]; hyp = [h for h in hyp if all(np.linalg.norm(cv2.perspectiveTransform(CORNERS[None], h["top"])[0].mean(0) - m) > 32 * k for m in mids)]
        gg = cv2.createCLAHE(2.5, (12, 12)).apply(cv2.cvtColor(top, cv2.COLOR_BGR2GRAY)); ones = cv2.warpPerspective(np.full(im.shape[:2], 255, "u1"), A, top.shape[1::-1])
        for h, f in again: a = A @ h["way"]; a = a / a[2, 2]; hyp.append({**{q: h[q] for q in ("card", "row", "way")}, "top": a, "points": round(min(14, 6 + h["points"]) * (1 - f)), "pieces": compare(s.lib.grey[h["row"]], cv2.warpPerspective(gg, np.linalg.inv(a), (W, H)), cv2.warpPerspective(ones, np.linalg.inv(a), (W, H)))})
        s.cards = s.cards + settle(hyp, top.shape, s.least, owned, .42)
        s.cards = finish(s.lib, im, top, A, k, s.cards, owned, s.cards)
        for up in (1.45, 2.0):  # a card held up to the camera is bigger than those on the table
            if s.held: break
            hyp, top, k, A = second(s.lib, im, np.diag([1 / up, 1 / up, 1]) @ s.M, [], round(wide * 1.5 / up), only)
            for h in settle([h for h in hyp if h["points"] >= 12], top.shape, 20, None, .42)[:2]:
                if (h["pieces"] > .6).sum() >= .3 * (h["pieces"] > -1).sum(): h["held"] = True; s.held.append(h)
        for h in s.held: m = quad(h, im.shape[:2]) > 0; s.cards = [c for c in s.cards if c["score"] > 60 or not m[tuple(int(v) for v in np.clip(cv2.perspectiveTransform(CORNERS[None], c["way"])[0].mean(0)[::-1], 0, np.array(m.shape) - 1))]]  # a guess made from a piece of it
        if s.held:  # what lies under a card that's held up is still there
            over = np.max([quad(h, im.shape[:2]) for h in s.held], 0); mid = lambda c: cv2.perspectiveTransform(CORNERS[None], c["way"])[0].mean(0); wd = lambda c: np.linalg.norm(np.subtract(*cv2.perspectiveTransform(CORNERS[None], c["way"])[0][:2]))
            for c in before:
                m = quad(c, im.shape[:2])
                if not c.get("held") and m.any() and over[m > 0].mean() > .2 and all(np.linalg.norm(mid(c) - mid(x)) > wd(c) * .3 for x in s.cards): s.cards.append(c)
        return s.cards + s.held


def draw(top, out, good=None):
    im = top.copy()
    for h in out:
        q = cv2.perspectiveTransform(CORNERS[None], h["top"])[0].astype(int); c = (90, 220, 90) if good is None or h["card"] in good else (60, 60, 255); cv2.polylines(im, [q], True, c, 4, cv2.LINE_AA); t = h["card"]; s = .85; (w, hh), _ = cv2.getTextSize(t, 0, s, 2); x, y = q[:, 0].min() + 4, q[:, 1].min() + 26; cv2.rectangle(im, (x - 3, y - hh - 5), (x + w + 3, y + 7), (25, 25, 25), -1); cv2.putText(im, t, (x, y), 0, s, c, 2, cv2.LINE_AA)
    return im


if __name__ == "__main__":
    T = json.loads(pathlib.Path(sys.argv[1]).read_text()); d = pathlib.Path(sys.argv[1]).parent; lib = Library({n for v in T.values() for n in v} - {"Mountain", "Plains"}); print(len(lib.rows), "pictures"); tot = [0, 0, 0]
    for p in sys.argv[2:] or T:
        t = time.time(); out, top, n = look(lib, cv2.imread(str(d / f"{p}.jpg")), 6); cv2.imwrite(str(d / f"{p}-top.jpg"), draw(top, out, T[p])) if top is not None else 0; names = {h["card"] for h in out}; ok = [x for x in T[p] if x in names]; tot = [tot[0] + len(ok), tot[1] + len(T[p]), tot[2] + len(names - set(T[p]))]
        print(p, round(time.time() - t, 1), "s  first look:", n, " found", len(ok), "of", len(T[p]), " missed", [n for n in T[p] if n not in names])
        for h in out: print("   ", "ok " if h["card"] in T[p] else "BAD", h["card"], round(h["score"], 1), h["points"], int((h["pieces"] > .6).sum()))
    print("total", tot)
