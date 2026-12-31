"""Where is every word printed on a card? python3 studio/layout.py picture.png "Card name" "rules text" [out.json]
Looks for lines of letters in the picture, then shares the known words out over them. Gives the boxes in dots of a 745x1040 picture:
{"name": line, "text": [line, ...]}, a line being {"top", "bottom", "words": [[word, left, right], ...]}. Italic text below the rules is left out by itself."""
import json, re, sys
import numpy as np
from PIL import Image, ImageFilter
W, H = 745, 1040
WIDE = {**dict.fromkeys("iljI.,:;'’|!", .28), **dict.fromkeys("ftr()-", .36), **dict.fromkeys("mwMW—", .85), "+": .6, **dict.fromkeys("sac", .44)}  # about how wide a letter is, in heights


def width(w): return sum(WIDE.get(c, .68 if c.isupper() else .52) for c in re.sub(r"\{[^}]*\}", "O", w)) + .6 * len(re.findall(r"\{", w))


def ink(im, box):
    """How much each dot stands out from the paper around it, for dark letters on light paper or the other way round"""
    l, t, r, b = box; g = im.convert("L").crop((l - 12, t - 12, r + 12, b + 12)); a = np.asarray(g, float)
    dark = np.asarray(g.filter(ImageFilter.MaxFilter(15)), float) - a; light = a - np.asarray(g.filter(ImageFilter.MinFilter(15)), float); cut = lambda x: x[12:-12, 12:-12]
    middle = np.median(cut(a)); return cut(dark if middle > 110 else light)


def runs(on, gap=1, least=1):
    """[(from, to)] of the stretches where on is true; holes up to gap are filled"""
    out = []
    for i in np.flatnonzero(on):
        if out and i - out[-1][1] <= gap: out[-1][1] = i + 1
        else: out.append([i, i + 1])
    return [(a, b) for a, b in out if b - a >= least]


def rows(im, box):
    """The lines of letters in a box: [(top, bottom, [(left, right) of each blob])]"""
    x = ink(im, box); on = x > 75; on[max(0, 902 - box[1]):, max(0, 560 - box[0]):] &= box[1] < 200  # the corner with power and toughness
    full = on.sum(1); l, t = box[:2]; out = []
    core = full > max(6, np.percentile(full, 80) * .055)  # the middle of a line is full of ink, the strip between two lines almost empty
    for a, b in runs(core, 1, 6):
        if b - a > 34:  # two lines that touch: cut where there's least ink
            n = round((b - a + 9) / 32); edge = [a] + [a + int(k * (b - a) / n) - 5 + int(np.argmin(full[a + int(k * (b - a) / n) - 5:a + int(k * (b - a) / n) + 6])) for k in range(1, n)] + [b]
        else: edge = [a, b]
        for p, q in zip(edge, edge[1:]):
            blobs = runs(on[p:q].sum(0) > 0, 1, 2)
            if len(blobs) and blobs[-1][1] - blobs[0][0] > 14: out.append((p + t, q + t, [(u + l, v + l) for u, v in blobs]))
    return out


def split(blobs, words):
    """The blobs of one line shared out over its words: the gaps nearest to where they should be, wide ones first. (boxes, how badly it fits)"""
    left, right = blobs[0][0], blobs[-1][1]; ws = [width(w) for w in words]; one = (right - left) / (sum(ws) + .3 * (len(ws) - 1)); gaps = [(a[1], b[0]) for a, b in zip(blobs, blobs[1:])]
    n = len(words) - 1
    if n > len(gaps): return None, 9.0
    goal = [left + one * (sum(ws[:k]) + .3 * (k - .5)) for k in range(1, n + 1)]; INF = 1e9; cost = [[INF] * (len(gaps) + 1) for _ in range(n + 1)]; back = {}; cost[0] = [0] * (len(gaps) + 1)
    for k in range(1, n + 1):
        for g in range(1, len(gaps) + 1):
            a, b = gaps[g - 1]; c = cost[k - 1][g - 1] + (abs((a + b) / 2 - goal[k - 1]) / one / 2.2) ** 2 + 2.5 * max(0, 7 - (b - a)) / 7; cost[k][g] = min(c, cost[k][g - 1]); back[k, g] = c < cost[k][g - 1]
    cuts, g = [], len(gaps)
    for k in range(n, 0, -1):
        while not back[k, g]: g -= 1
        cuts.append(gaps[g - 1]); g -= 1
    cuts.reverse(); return [[w, a, b] for w, a, b in zip(words, [left] + [c[1] for c in cuts], [c[0] for c in cuts] + [right])], cost[n][len(gaps)] / max(1, n) if n else 0


def read(path, name, text):
    im = Image.open(path).convert("RGB").resize((W, H), Image.LANCZOS)
    text = text.replace("'", "’"); paras = [p.split() for p in text.split("\n") if p.strip()]; words = [w for p in paras for w in p]; ends = set(np.cumsum([len(p) for p in paras]))
    best = None
    for top in range(630, 700, 10):  # the box starts at another height on some cards
        l = rows(im, (58, top, 681, 954)); l = [r for r in l if 15 <= r[1] - r[0] <= 36]
        if l:
            fit = share(l, words, ends)
            if fit and (not best or fit[0] < best[0] - .02): best = fit
    if not best: raise SystemExit(f"I can't find the words of {name} in {path}.")
    t = [r for r in rows(im, (58, 50, 600, 108)) if r[1] - r[0] >= 14]; line = max(t, key=lambda r: r[1] - r[0]) if t else (62, 96, [(64, 64 + round(width(name) * 27))])
    long = width(name) * 34; blobs = [b for b in line[2] if b[0] < 64 + long * 1.35]; blobs = blobs[:next((k for k in range(1, len(blobs)) if blobs[k][0] - blobs[k - 1][1] > 26), None)]; boxes, _ = split(blobs, name.split())
    if not boxes: x = 64; boxes = []; [boxes.append([w, x, x := round(x + width(w) * 27)]) or (x := x + 9) for w in name.split()]
    return {"name": tidy(60, 98, boxes), "text": best[1], "fit": round(best[0], 3)}


def older(name, text):
    """How the same words were printed on older cards: the card's own name for 'this creature', and 'enters the battlefield'."""
    short = name.split(",")[0]; out = []; this = r"\b[Tt]his (creature|artifact|enchantment|land|permanent|Vehicle|Equipment|Aura|planeswalker)\b(?!’s)"
    for n in dict.fromkeys((name, short)):
        a = re.sub(this, n, text); out += [a, re.sub(r"\benters\b(?! the battlefield)", "enters the battlefield", a)]
    return [x for x in dict.fromkeys(out + [re.sub(r"\benters\b(?! the battlefield)", "enters the battlefield", text)]) if x != text]


def best(path, name, text):
    """Like read, but tries older wordings when today's don't fit well"""
    def go(t):
        try: return read(path, name, t)
        except SystemExit: return None
    got = go(text)
    if not got or got["fit"] > .3: got = min([g for g in [got, *map(go, older(name, text))] if g], key=lambda g: g["fit"], default=None)
    if not got: raise SystemExit(f"I can't find the words of {name} in {path}. Is the text on this printing different? Give it as \"text\".")
    return got


def tidy(a, b, boxes): return {"top": int(a), "bottom": int(b), "words": [[w, int(x), int(y)] for w, x, y in boxes]}


def share(lines, words, ends):
    """Which words are on which line: every line must hold about as many letters as it's long, and a paragraph starts a new line. (how badly it fits, lines)"""
    pre = np.cumsum([0] + [width(w) + .3 for w in words]); state = {0: (0.0, [])}; best = None
    size = np.median([b - a for a, b, _ in lines])
    for top, bottom, blobs in lines:
        long = blobs[-1][1] - blobs[0][0]; new = {}
        for i, (c, got) in state.items():
            for j in range(i + 1, min(len(words), i + 16) + 1):
                if any(i < e < j for e in ends): break
                one = long / (pre[j] - pre[i] - .3)
                if not 17 < one < 48: continue
                boxes, bad = split(blobs, words[i:j])
                if boxes is None: continue
                k = c + bad + ((one / 29 - 1) * 1.2) ** 2; got2 = got + [(top, bottom, boxes, one)]
                if j not in new or k < new[j][0]: new[j] = (k, got2)
        for j in list(new):
            if j == len(words):
                ones = np.array([g[3] for g in new[j][1]]); c = new[j][0] / len(ones) + 3 * float(np.std(ones / ones.mean())); best = min([x for x in (best, (c, new[j][1])) if x], key=lambda x: x[0]); del new[j]
        state = new
        if not state: break
    if not best: return None
    mid = [(a + b) / 2 for a, b, _, _ in best[1]]; half = max(14, min(18, np.median(np.diff(mid)) / 2 - .5 if len(mid) > 1 else 16)); return best[0], [tidy(m - half, m + half, boxes) for m, (_, _, boxes, _) in zip(mid, best[1])]


if __name__ == "__main__":
    got = best(*sys.argv[1:4]); s = json.dumps(got, ensure_ascii=False)
    if len(sys.argv) > 4: open(sys.argv[4], "w", encoding="utf-8").write(s)
    else: print(s)
