"""Finds card names in heard words by sound. Every name is compared with every moment of the talk at once."""
import functools, json, math, os
import numpy as np
import cards, sounds
MAXLEN = 30
COST = np.array([[sounds.swap(a, b) for b in sounds.PHONES] for a in sounds.PHONES], np.float32)  # [name sound][heard sound]
DROP = np.array([sounds.drop(p) for p in sounds.PHONES], np.float32)
STRONG = {("copies", "of"), ("copy", "of"), ("card", "called"), ("called",), ("cast",), ("casting",), ("resolve",), ("card", "is"), ("we", "run"), ("we", "play"), ("i", "run")}


@functools.lru_cache(None)
def english():
    """How likely a word is after the two before it, as log10: the language model that comes with PocketSphinx."""
    from pocketsphinx import Config, NGramModel, LogMath, get_model_path
    m = LogMath(); lm = NGramModel(Config(), m, os.path.join(get_model_path(), "en-us", "en-us.lm.bin"))
    return functools.lru_cache(500000)(lambda *w: max(-9.0, m.log_to_log10(lm.prob(list(w)))))


def ordinary(said):
    """Is this name also a thing people just say? Near 1: surely (you, what, turn). Near 0: no."""
    ws = said.split(); c = english(); v = [max(0.0, min(1.0, (c(w) + 5.6) / 2.6)) for w in ws]
    return min(v) * (1 if len(ws) == 1 else .75 if len(ws) == 2 else .35)


class Names:
    def __init__(self, deck=()):
        self.deck = set(deck); e = {}  # what is said -> list of cards
        def add(said, card, kind): e.setdefault(" ".join(sounds.words(said)), []).append((card, kind)) if sounds.words(said) else None
        for n, c in cards.load().items():
            if "_" in n or n.startswith("A-"): continue
            for i, f in enumerate(c["f"]):
                add(f["n"], n if i == 0 or len(c["f"]) == 1 else f["n"], "full")
                if "," in f["n"]: add(f["n"].split(",")[0], n if i == 0 else f["n"], "short")
                elif " of " in f["n"] and "Legendary" in f["t"]: add(f["n"].split(" of ")[0], n, "short")
                elif " the " in f["n"] and "Legendary" in f["t"]: add(f["n"].split(" the ")[0], n, "short")
            if len(c["f"]) > 1: add(n, n, "full")
        for a, b in cards.nicknames().items(): add(a, b, "nick")
        self.said = sorted(e); self.cards = [e[s] for s in self.said]; ph = [[sounds.INDEX[p] for p in sounds.say(s)][:MAXLEN] for s in self.said]
        keep = [i for i, p in enumerate(ph) if len(p) >= 2]; keep.sort(key=lambda i: len(ph[i])); self.said = [self.said[i] for i in keep]; self.cards = [self.cards[i] for i in keep]; self.ph = [ph[i] for i in keep]
        self.len = np.array([len(p) for p in self.ph]); self.weight = np.array([sum(.8 if sounds.PHONES[x] in sounds.VOWELS else 1 for x in p) for p in self.ph], np.float32)
        self.indeck = np.array([any(self.home(c) for c, k in cs) for cs in self.cards]); self.blocks = []
        for lo in range(0, len(self.ph), 4096):
            part = self.ph[lo:lo + 4096]; L = max(map(len, part)); a = np.zeros((len(part), L), np.int64)
            for i, p in enumerate(part): a[i, :len(p)] = p
            d = DROP[a]; self.blocks.append((lo, a, np.concatenate([np.zeros((len(part), 1), np.float32), np.cumsum(d, 1)], 1), np.arange(len(part)), np.array([len(p) for p in part])))
        # a short name needs a near perfect match, a long one may be mangled
        self.need = np.interp(self.weight, [2, 3.5, 5, 7, 10, 14, 20], [.97, .9, .82, .74, .67, .62, .58]).astype(np.float32); self.need[self.indeck] -= np.interp(self.weight[self.indeck], [2, 5, 9], [.1, .16, .2]).astype(np.float32)
    def home(self, card): return card in self.deck or cards.find(card) in self.deck


@functools.lru_cache(4)
def names(deck=()): return Names(deck)


def scan(N, stream, starts, ends):
    """[(name number, end position, likeness)] for all names that sound enough like some stretch. stream: heard sounds as numbers."""
    hits = []
    for lo, a, cum, rows, L in N.blocks:
        D = cum.copy(); D[:, 0] = 0; need = N.need[lo:lo + len(a)]; w = N.weight[lo:lo + len(a)]; cap = (1 - need) * w
        for t, s in enumerate(stream):
            sub = D[:, :-1] + COST[a, s]; new = np.empty_like(D); new[:, 0] = 0 if t + 1 in starts else .7
            np.minimum(sub, D[:, 1:] + DROP[s] * .9, out=new[:, 1:]); new -= cum; np.minimum.accumulate(new, 1, out=new); new += cum; D = new
            if True:
                fin = D[rows, L] + (0 if t + 1 in ends else .5); 
                for i in np.nonzero(fin <= cap)[0]: hits.append((lo + int(i), t + 1, 1 - float(fin[i] / w[i])))
    return hits


def begin(N, i, stream, starts, end):
    """Where the stretch that matched name i and ends at 'end' began."""
    p = N.ph[i]; n = len(p); lo = max(0, end - 2 * n - 4); s = stream[lo:end][::-1]; D = np.concatenate([[0], np.cumsum([DROP[x] for x in p[::-1]])]); best = (9e9, end)
    for k, x in enumerate(s):
        new = np.empty(n + 1); new[0] = D[0] + DROP[x] * .9
        for j, y in enumerate(p[::-1]): new[j + 1] = min(D[j] + COST[y, x], D[j + 1] + DROP[x] * .9, new[j] + DROP[y])
        D = new; at = end - k - 1; v = D[n] + (0 if at in starts else .7)
        if v < best[0] - 1e-6: best = (v, at)
    return best[1]


FEATURES = "one like weight like*weight exact ordinary rarest_word english_fit follows_cue capital short nick begins_well ends_well length_ratio words_heard said_words taught".split()


@functools.lru_cache(None)
def kindred():
    """Creature types, one and many: goblin, goblins, elves."""
    one = {t.lower() for c in cards.load().values() for f in c["f"] if "Creature" in f["t"] and "—" in f["t"] for t in f["t"].split("—")[1].split()}
    return one | {t + "s" for t in one} | {t[:-1] + "ves" for t in one if t.endswith("f")} | {t[:-1] + "ies" for t in one if t.endswith("y")} | {t + "es" for t in one if t.endswith(("s", "x", "h"))} | {"dwarves"}


def candidates(heard, deck=()):
    """Everything in the heard words that sounds like a card, with the numbers that tell real mentions from chance."""
    N = names(tuple(deck)); E = english(); stream, when, owner, starts, ends = [], [], [], set(), set()
    for wi, (w, a, b, *_) in enumerate(heard):
        ph = [p for x in sounds.words(w) for p in sounds.word(x)]; starts.add(len(stream))
        for k, p in enumerate(ph): stream.append(sounds.INDEX[p]); when.append((a + (b - a) * k / len(ph), a + (b - a) * (k + 1) / len(ph))); owner.append(wi)
        ends.add(len(stream))
    low = [sounds.plain(x[0]).strip(".,!?;:\"'") for x in heard]; fit = [E(low[i], *(low[max(0, i - 2):i][::-1])) for i in range(len(low))]; alone = [E(w) for w in low]
    best, out = {}, []
    for i, t, sim in scan(N, stream, starts, ends) if stream else ():
        if sim > best.get((i, t), 0): best[i, t] = sim
    for (i, t), sim in best.items():
        if any(best.get((i, u), 0) > sim or (best.get((i, u), 0) == sim and u < t) for u in range(t - 4, t + 5) if u != t): continue
        s = begin(N, i, stream, starts, t)
        if s >= t: continue
        a, b, w = owner[s], owner[t - 1], float(N.weight[i]); said = [x for y in low[a:b + 1] for x in sounds.words(y)]; exact = " ".join(said) == N.said[i]; kinds = {k for c, k in N.cards[i]}; before = tuple(low[max(0, a - 2):a])
        if not exact and a == b and low[a] in kindred(): continue  # "a lot of goblins" is just goblins
        f = [1, sim, min(w, 14) / 10, sim * min(w, 14) / 10, exact, ordinary(N.said[i]), -min(alone[a:b + 1]) / 5, -sum(fit[a:b + 2]) / len(fit[a:b + 2]) / 3, before[-2:] in STRONG or before[-1:] in STRONG,
             heard[a][0][:1].isupper() and a > 0 and heard[a - 1][0][-1:] not in ".?!", kinds == {"short"}, "nick" in kinds and "full" not in kinds, s in starts, t in ends, min(2, (t - s) / len(N.ph[i])), min(5, b - a + 1) / 3, min(5, len(N.said[i].split())) / 3, exact and len({x[3] for x in heard[a:b + 1] if len(x) > 3}) == 1 and " ".join(sounds.words(heard[a][3])) == N.said[i]]
        out.append({"i": i, "s": s, "t": t, "sim": sim, "a": a, "b": b, "start": when[s][0], "end": when[t - 1][1], "f": f, "exact": exact, "indeck": bool(N.indeck[i])})
    return N, out


def spread(c):
    """The numbers of one candidate, apart for cards in the deck and for words heard exactly, so that each can weigh differently."""
    f = np.array(c["f"], np.float64); return np.concatenate([f, f * c["indeck"], f * c["exact"]])


@functools.lru_cache(None)
def learned(ear):
    """What tells a real mention from chance, for each listener apart: they make different mistakes. "plain" is any listener that wasn't taught the names."""
    here = os.path.dirname(os.path.abspath(__file__))
    with open(next(p for p in (os.path.join(here, f"learned-{e}.json") for e in (ear, "plain")) if os.path.exists(p))) as f: return np.array(json.load(f)["weights"])


def find(heard, deck=(), least=.12, ear="sphinx"):
    """heard: [(word, start, end)]. Gives cues in order: {card, start, end, sure, said, heard, others}. 'sure' is the chance that it's right."""
    N, cs = candidates(heard, deck)
    if not cs: return []
    if ear == "sphinx" and not any(len(w) > 3 and w[3] for w in heard): ear = "plain"
    odds = np.array([spread(c) for c in cs]) @ learned(ear); T = max(c["t"] for c in cs); by = {}
    for c, o in zip(cs, odds): c["odds"] = float(np.clip(o, -20, 12)); by.setdefault(c["t"], []).append(c)
    score, take = [0.0] * (T + 1), [None] * (T + 1); floor = math.log(least / (1 - least))
    for t in range(1, T + 1):  # the best set of names that don't overlap
        score[t] = score[t - 1]
        for c in by.get(t, ()):
            v = score[c["s"]] + c["odds"] - floor
            if c["odds"] > floor and v > score[t]: score[t] = v; take[t] = c
    out, t = [], T
    while t > 0:
        if take[t]: out.append(take[t]); t = take[t]["s"]
        else: t -= 1
    cues, spoken = [], []
    for c in reversed(out):
        rivals = {}
        for g in cs:
            if g["i"] != c["i"] and g["odds"] > floor and min(g["t"], c["t"]) - max(g["s"], c["s"]) > .5 * min(g["t"] - g["s"], c["t"] - c["s"]): rivals[g["i"]] = max(rivals.get(g["i"], -99), g["odds"])
        opts = choose(N, c["i"], spoken); mine = math.exp(c["odds"]); same = {i for i in rivals if choose(N, i, spoken)[0] == opts[0]}  # "Krenko" inside "Krenko, Mob Boss" speaks for it, not against
        mine += .5 * sum(math.exp(rivals[i]) for i in same); sure = mine / (1 + mine + .5 * sum(math.exp(o) for i, o in rivals.items() if i not in same))
        if len(opts) > 1 and not N.home(opts[0]) and opts[0] not in spoken and sounds.words(opts[0]) != N.said[c["i"]].split(): sure *= .6
        others = opts[1:4] + [x for i in sorted(rivals, key=lambda i: -rivals[i])[:3] for x in choose(N, i, spoken)[:1]]; spoken.append(opts[0])
        cues.append({"card": opts[0], "start": c["start"], "end": c["end"], "sure": round(sure, 2), "said": N.said[c["i"]], "heard": " ".join(x[0] for x in heard[c["a"]:c["b"] + 1]), "words": (c["a"], c["b"]), "others": list(dict.fromkeys(o for o in others if o != opts[0]))[:4]})
    return cues


def choose(N, i, spoken):
    """The cards a phrase can mean, likeliest first: in the deck, said before, the full name, then the nickname."""
    order = {"full": 0, "nick": 1, "short": 2}; cs = N.cards[i]
    return list(dict.fromkeys(c for c, k in sorted(cs, key=lambda x: (not N.home(x[0]), x[0] not in spoken, order[x[1]], x[0].startswith("A-"), x[0]))))
