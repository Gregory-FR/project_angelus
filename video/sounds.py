"""How words sound. Card names are compared with speech by sound, because no listener spells "Purphoros" right."""
import functools, os, re, unicodedata

VOWELS = set("AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW".split())
# How far apart two vowels are is roughly how far the mouth moves: (height, backness, rounding)
_V = {"IY": (0, 0, 0), "IH": (1, .5, 0), "EY": (1.5, .3, 0), "EH": (2.5, .5, 0), "AE": (3.2, .6, 0), "AH": (2.5, 1.6, 0), "ER": (2, 1.7, .5), "AA": (4, 2.2, 0),
      "AO": (3.2, 2.7, .7), "OW": (2, 2.8, 1), "UH": (1.2, 2.3, .8), "UW": (0, 2.6, 1), "AY": (3, 1.2, 0), "AW": (3, 2, .5), "OY": (2.4, 2, .7)}
_C = {}  # consonants: (place, manner, voice)
for p, spec in {"P": (0, 0, 0), "B": (0, 0, 1), "M": (0, 3, 1), "F": (1, 1, 0), "V": (1, 1, 1), "TH": (2, 1, 0), "DH": (2, 1, 1), "T": (3, 0, 0), "D": (3, 0, 1), "N": (3, 3, 1), "S": (3, 1, 0), "Z": (3, 1, 1),
                "L": (3, 4, 1), "R": (4, 4, 1), "SH": (4, 1, 0), "ZH": (4, 1, 1), "CH": (4, .5, 0), "JH": (4, .5, 1), "Y": (5, 4, 1), "K": (6, 0, 0), "G": (6, 0, 1), "NG": (6, 3, 1), "W": (0, 4, 1), "HH": (7, 1, 0)}.items():
    _C[p] = spec
PHONES = sorted(VOWELS | set(_C)); INDEX = {p: i for i, p in enumerate(PHONES)}


def swap(a, b):
    """What it costs to hear b where a was meant: 0 the same, about 1 nothing alike."""
    if a == b: return 0.0
    if a in VOWELS and b in VOWELS:
        x, y = _V[a], _V[b]; return min(.75, .12 + .17 * (abs(x[0] - y[0]) + abs(x[1] - y[1]) + abs(x[2] - y[2]) * .5))
    if a in VOWELS or b in VOWELS:
        return .6 if {a, b} in ({"ER", "R"}, {"UW", "W"}, {"IY", "Y"}, {"UH", "W"}, {"OW", "L"}, {"AH", "L"}) else 1.15
    x, y = _C[a], _C[b]; return min(1.0, (.2 if x[2] != y[2] else 0) + .3 * min(2, abs(x[1] - y[1])) + (.14 * min(4, abs(x[0] - y[0])) + .1 if x[0] != y[0] else 0) + .05)


def drop(p): return .55 if p in VOWELS else .35 if p == "HH" else .6 if p in ("T", "D", "R", "Y") else .8


@functools.lru_cache(None)
def dictionary():
    """The CMU pronouncing dictionary, which comes with PocketSphinx."""
    from pocketsphinx import get_model_path
    d = {}
    with open(os.path.join(get_model_path(), "en-us", "cmudict-en-us.dict"), encoding="utf-8") as f:
        for line in f:
            w, *ph = line.split(); d.setdefault(re.sub(r"\(\d+\)$", "", w), []).append(ph)
    return d


def plain(s): return "".join(c for c in unicodedata.normalize("NFD", s.replace("Æ", "Ae").replace("æ", "ae")) if not unicodedata.combining(c)).lower().replace("’", "'")


# Letters to sounds for made-up words, longest match first. '^' is the start of a word and '$' its end.
RULES = [("^kn", "N"), ("^gn", "N"), ("^ps", "S"), ("^wr", "R"), ("^x", "Z"), ("^ae", "EY"), ("tch", "CH"), ("sch", "SH"), ("tion$", "SH AH N"), ("sion$", "ZH AH N"), ("eigh", "EY"), ("augh", "AO"), ("ough", "OW"), ("igh", "AY"),
         ("ous$", "AH S"), ("ious$", "IY AH S"), ("ius$", "IY AH S"), ("ia$", "IY AH"), ("ea$", "IY AH"), ("ei$", "EY"), ("ai$", "AY"), ("oth$", "AO TH"), ("os$", "OW S"), ("us$", "AH S"), ("is$", "IH S"), ("as$", "AH S"), ("es$", "EH S"),
         ("ee", "IY"), ("ea", "IY"), ("oo", "UW"), ("ou", "AW"), ("ow", "OW"), ("oa", "OW"), ("oi", "OY"), ("oy", "OY"), ("ai", "EY"), ("ay", "EY"), ("au", "AO"), ("aw", "AO"), ("ey$", "IY"), ("ey", "EY"), ("ei", "EY"), ("ie", "IY"), ("eu", "UW"), ("ew", "UW"), ("ue$", "UW"), ("ui", "UW IY"), ("ae", "EY"), ("oe", "OW"), ("yr", "IH R"), ("aa", "AA"), ("uu", "UW"), ("ii", "IY"),
         ("ar", "AA R"), ("er$", "ER"), ("er", "EH R"), ("ir", "IH R"), ("or", "AO R"), ("ur", "ER"), ("ph", "F"), ("th", "TH"), ("sh", "SH"), ("ch", "K" ), ("ck", "K"), ("ng$", "NG"), ("nk", "NG K"), ("qu", "K W"), ("q", "K"), ("gh", "G"), ("wh", "W"), ("zh", "ZH"), ("kh", "K"), ("rh", "R"), ("dg", "JH"), ("ce", "S EH"), ("ci", "S IH"), ("cy", "S IY"), ("ge$", "JH"), ("x", "K S"),
         ("e$", ""), ("y$", "IY"), ("^y", "Y"), ("a$", "AH"), ("i$", "IY"), ("o$", "OW"), ("u$", "UW"), ("a", "AE"), ("e", "EH"), ("i", "IH"), ("o", "AA"), ("u", "AH"), ("y", "IH"), ("b", "B"), ("c", "K"), ("d", "D"), ("f", "F"), ("g", "G"), ("h", "HH"), ("j", "JH"), ("k", "K"), ("l", "L"), ("m", "M"), ("n", "N"), ("p", "P"), ("r", "R"), ("s", "S"), ("t", "T"), ("v", "V"), ("w", "W"), ("z", "Z")]


def spell_out(w):
    w = re.sub(r"([bcdfghjklmnpqrstvwxz])\1", r"\1", w); out, i = [], 0
    while i < len(w):
        for pat, ph in RULES:
            a, z = pat[0] == "^", pat[-1] == "$"; p = pat.strip("^$")
            if (a and i) or not w.startswith(p, i) or (z and i + len(p) != len(w)) or (pat == "e$" and not any(x in VOWELS for x in out)): continue
            if p in "aiou" and len(p) == 1 and re.match(r"[aiou][bcdfgklmnprstvz]e$", w[i:]): ph = {"a": "EY", "i": "AY", "o": "OW", "u": "UW"}[p]
            elif p in "aeiou" and len(p) == 1 and re.match(r"[aeiou][bdfgklmnprstvz][aeiouy]", w[i:]): ph = {"a": "AA", "e": "EH", "i": "IY", "o": "OW", "u": "UW"}[p]
            out += ph.split(); i += len(p); break
        else: i += 1
    return out


@functools.lru_cache(200000)
def word(w):
    """The sounds of one word: from the dictionary, else as two known words, else spelled out."""
    d = dictionary(); w = w.strip("'")
    if w in d: return tuple(d[w][0])
    if w.endswith("'s") or w.endswith("s'"):
        b = word(w[:-2] if w.endswith("'s") else w[:-1]); return b + (("AH", "Z") if b and b[-1] in ("S", "Z", "SH", "CH", "JH") else ("S",) if b and b[-1] in ("P", "T", "K", "F", "TH") else ("Z",))
    w = w.replace("'", "")
    if w in d: return tuple(d[w][0])
    if w.isdigit(): return tuple(p for c in w for p in d["zero one two three four five six seven eight nine".split()[int(c)]][0])
    best = None
    for i in range(3, len(w) - 2):
        if w[:i] in d and w[i:] in d: 
            s = min(i, len(w) - i)
            if best is None or s > best[0]: best = (s, i)
    if best: return tuple(d[w[:best[1]]][0] + d[w[best[1]:]][0])
    for suf, ph in (("ing", ["IH", "NG"]), ("er", ["ER"]), ("ed", ["D"]), ("s", ["Z"]), ("ling", ["L", "IH", "NG"]), ("less", ["L", "AH", "S"]), ("ness", ["N", "AH", "S"]), ("ly", ["L", "IY"])):
        if w.endswith(suf) and len(w) - len(suf) > 2:
            for b in (w[:-len(suf)], w[:-len(suf)] + "e"):
                if b in d: return tuple(d[b][0] + ph)
    return tuple(spell_out(w))


def words(text): return re.findall(r"[a-z0-9']*[a-z0-9][a-z0-9']*", plain(text).replace("-", " ").replace("&", " and ").replace("+", " plus "))
def say(text): return [p for w in words(text) for p in word(w)]
