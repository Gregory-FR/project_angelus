"""The script: a plain text file that a person and Claude edit together. One line is one thing on the screen."""
import hashlib, os, re
import cards
HERE = os.path.dirname(os.path.abspath(__file__))
HELP = """# Edit the third column, then make a test video. A line starting with # is only a note.
#   skip                           leave it out             show          the usual look, set at 'usual:' above
#   pop, slide, drop, fade, cut    how it arrives           cascade x5    five copies tumbling in
#   left right top bottom middle   where (top left works)   at 30% 60%    exactly where: across, down
#   small medium big huge          how big                  size 50%      half as high as the picture
#   for 3s, until 0:12, until next how long                 early 0.5s, late 0.5s   shift it
#   row                            next to its neighbours that also say row
#   art                            only the picture         tilt          a little crooked
#   text "Best card here"          words under the card (or alone, if the card column is empty)
#   bar text "Ben loses 2"         a grey bar from the side with the card's picture; names of players get their colour. bar x4 over 3s: it happened four times, and the number counts up in 3 seconds. bar top left, bar bottom right: where it comes from
# For a game, set 'frame:' (full, wide, margin) and 'players: Ana gold, Ben red, ...' above. Then a line with 'life' as the card changes life totals:
#   0:12 | life | Ben -2, Ana +2   or the new total: Ben 18
# The camera moves closer with 'zoom' as the card:
#   0:40 | zoom | 1.4 bottom left for 5s      1.4 times as big; the place works as for cards. Life totals, cards and bars stay as they are.
# Point at a player with 'look' as the card: everything else gets a little darker.
#   0:14 | look | Ben for 2s
# Another film over this one, such as a combo made with studio/, with 'clip' as the card. pause: the game stands still meanwhile, and all later times move along by themselves.
#   0:21 | clip | ../combo.mov pause
# A ? before a card means I'm not sure I heard it right. Fix the name, or take the ? away.
# You can add lines yourself, move times, and use pictures of your own from stock/own by their file name.
"""
MOVES = ("pop", "slide", "drop", "fade", "cut", "cascade"); SIZES = {"small": .28, "medium": .45, "big": .65, "huge": .88}; PLACES = ("left", "right", "top", "bottom", "middle", "center", "centre")


class Mistake(Exception): pass


def clock(t): return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:04.1f}" if t >= 3600 else f"{int(t // 60)}:{t % 60:04.1f}"


def seconds(s):
    if not re.fullmatch(r"(\d+:){0,2}\d+(\.\d+)?", s.strip()): raise Mistake(f'"{s.strip()}" isn\'t a time. Write it like 1:23.4')
    t = 0.0
    for p in s.strip().split(":"): t = t * 60 + float(p)
    return t


def directions(text):
    """Turns 'pop top right big for 3s' into settings."""
    d, s = {}, text.strip()
    m = re.search(r'text\s+["“]([^"”]*)["”]', s, re.I)
    if m: d["text"] = m[1]; s = s[:m.start()] + " " + s[m.end():]
    s = s.lower().replace(",", " ")
    def take(pattern, f):
        nonlocal s
        m = re.search(r"(?<!\S)" + pattern + r"(?!\S)", s)
        if m: f(m); s = s[:m.start()] + " " + s[m.end():]
    take(r"at\s+(\d+)\s*%\s+(\d+)\s*%", lambda m: d.update(at=(int(m[1]) / 100, int(m[2]) / 100), exact=True)); take(r"size\s+(\d+)\s*%", lambda m: d.update(size=max(3, min(150, int(m[1]))) / 100)); take(r"for\s+([\d.]+)\s*(?:s|sec|seconds?)?", lambda m: d.update(long=float(m[1])))
    take(r"until\s+next", lambda m: d.update(until="next")); take(r"until\s+([\d:.]+)", lambda m: d.update(until=seconds(m[1]))); take(r"early(?:\s+([\d.]+)\s*s?)?", lambda m: d.update(shift=-float(m[1] or .5))); take(r"late(?:\s+([\d.]+)\s*s?)?", lambda m: d.update(shift=float(m[1] or .5))); take(r"over\s+([\d.]+)\s*s?", lambda m: d.update(over=float(m[1]))); take(r"x\s*(\d+)", lambda m: d.update(copies=min(60, int(m[1]))))
    where = []
    for w in s.split():
        if w in ("skip", "show", "row", "art", "tilt", "bar"): d[w] = True
        elif w in MOVES: d["move"] = w
        elif w in SIZES: d["size"] = SIZES[w]
        elif w in PLACES: where.append("middle" if w.startswith("cent") else w)
        elif w in ("in", "from", "the", "and", "on"): pass
        else: raise Mistake(f'I don\'t know the direction "{w}".')
    if where: d["at"] = (.2 if "left" in where else .8 if "right" in where else .5, .27 if "top" in where else .73 if "bottom" in where else .5)
    if d.get("skip") and d.get("show"): raise Mistake("It says both skip and show.")
    return d


def players(head):
    """The players in order round the screen: top left, top right, bottom left, bottom right. [(name, colour, starting life)]"""
    import overlay; out = []; free = list(overlay.COLOURS)
    for i, p in enumerate(x.strip() for x in head.get("players", "").split(",") if x.strip()):
        w = p.split(); life = int(w.pop()) if len(w) > 1 and w[-1].isdigit() else int(head.get("life", 40)); col = w.pop().lower() if len(w) > 1 and (w[-1].lower() in overlay.COLOURS or re.fullmatch("#[0-9a-fA-F]{6}", w[-1])) else free[i % len(free)]; out.append((" ".join(w), overlay.COLOURS.get(col, col), life))
    if len(out) > 4: raise Mistake("The frame has room for four players.")
    return out


def changes(text, who):
    """'Ben -2, Ana 41' -> [(Ben, change, -2), (Ana, total, 41)]"""
    names = {n.lower(): n for n, c, l in who}; out = []
    for part in text.replace("−", "-").split(","):
        m = re.fullmatch(r"\s*(.+?)\s+([+-]?)\s*(\d+)\s*", part)
        if not m or m[1].lower() not in names: raise Mistake(f'I don\'t understand "{part.strip()}". Write it like: Ben -2, Ana +2. The players are: {", ".join(names.values()) or "missing; add a players: line"}.')
        out.append((names[m[1].lower()], "change" if m[2] else "total", int(m[2] + m[3])))
    return out


def zoom(text):
    """'1.3 bottom left for 5s' -> (how much, x, y, how long)"""
    m = re.match(r"\s*([\d.]+)\s*x?\b(.*)", text); z = float(m[1]) if m and re.fullmatch(r"\d+(\.\d+)?", m[1]) else 0
    if not 1 < z <= 4: raise Mistake('A zoom needs a number between 1 and 4 first, like: zoom | 1.3 left for 5s')
    d = directions(m[2]); x, y = d.get("at", (.5, .5))
    if set(d) - {"at", "exact", "long"}: raise Mistake("A zoom only takes a number, a place and how long.")
    return z, x, y, max(.5, d.get("long", 4))


def look(text, who):
    """'Ben for 2s' or 'Ben and Dee for 2s' -> (their places in the frame, how long)"""
    m = re.fullmatch(r"\s*(.+?)(?:\s+for\s+([\d.]+)\s*s?)?\s*", text); names = [n.lower() for n, c, l in who]; l = [x.strip().lower() for x in re.split(r",|\band\b", m[1])] if m else []
    if not l or any(x not in names for x in l): raise Mistake(f'"look" needs a player, like: look | Ben for 2s. The players are: {", ".join(n for n, c, l in who) or "missing; add a players: line"}.')
    return tuple(names.index(x) for x in l), max(.8, float(m[2] or 2.5))


def clip(text, folder):
    """'../combo.mov pause' -> (the file, does the game wait)"""
    m = re.fullmatch(r'\s*["“]?(.+?)["”]?(\s+pause)?\s*', text, re.I); f = os.path.normpath(os.path.join(folder, m[1])) if m else ""
    if not os.path.isfile(f): raise Mistake(f'There is no film "{m[1] if m else text}". Write it like: clip | combo.mov pause')
    return f, bool(m[2])


def own_art(name):
    """A picture of your own, by its file name without the ending."""
    folder = os.path.join(HERE, "stock", "own")
    if os.path.isdir(folder):
        for f in sorted(os.listdir(folder)):
            if os.path.splitext(f)[0].lower() == name.strip().lower() and f.lower().endswith((".png", ".jpg", ".jpeg", ".webp")): return os.path.join(folder, f)


def read(path, strict=True):
    """The script as {head, cues, mistakes}. Every mistake names its line."""
    head, cues, bad = {"approved": "no", "usual": "pop right medium for 3s"}, [], []; folder = os.path.dirname(os.path.abspath(path))
    with open(path, encoding="utf-8-sig") as f: lines = f.read().splitlines()
    for n, line in enumerate(lines, 1):
        t = line.strip()
        if not t or t.startswith("#"): continue
        try:
            if "|" not in t:
                m = re.fullmatch(r"(video|deck|approved|usual|size|background|heard by|frame|players|life|sounds)\s*:\s*(.*)", t, re.I)
                if not m: raise Mistake("I can't read this line. It needs: time | card | direction")
                head[m[1].lower()] = re.sub(r"\s+#.*$", "", m[2]).strip(); continue
            p = [x.strip() for x in t.split("|")]; p += [""] * (4 - len(p)); name = p[1]
            if name.lower() == "life" and "life" not in head.get("own cards", ""): cues.append({"line": n, "time": seconds(p[0]), "card": "life", "unsure": False, "do": {"life": changes(p[2], players(head))}, "words": p[2], "heard": p[3]}); continue
            if name.lower() == "zoom": cues.append({"line": n, "time": seconds(p[0]), "card": "zoom", "unsure": False, "do": {"zoom": zoom(p[2])}, "words": p[2], "heard": p[3]}); continue
            if name.lower() == "look": cues.append({"line": n, "time": seconds(p[0]), "card": "look", "unsure": False, "do": {"look": look(p[2], players(head))}, "words": p[2], "heard": p[3]}); continue
            if name.lower() == "clip": cues.append({"line": n, "time": seconds(p[0]), "card": "clip", "unsure": False, "do": {"clip": clip(p[2], folder)}, "words": p[2], "heard": p[3]}); continue
            unsure = name.startswith("?"); name = name.lstrip("? ").strip(); d = directions(p[2] or "show")
            if not d.get("skip"):
                if not name and "text" not in d: raise Mistake("There is no card and no text on this line.")
                if name and not cards.find(name) and not own_art(name) and not re.search(r"tokens?$", name, re.I): raise Mistake(f'There is no card called "{name}", and no picture with that name in stock/own.')
            cues.append({"line": n, "time": seconds(p[0]), "card": name, "unsure": unsure, "do": d, "words": p[2], "heard": p[3]})
        except Mistake as e: bad.append(f"Line {n}: {e}")
    try: usual = directions(head["usual"])
    except Mistake as e: bad.append(f"In 'usual': {e}"); usual = {}
    if head.get("size") and not re.fullmatch(r"\d+\s*x\s*\d+", head["size"]): bad.append("'size' should look like 1920x1080.")
    if head.get("frame", "none").lower() not in ("none", "full", "wide", "margin"): bad.append("'frame' can be full, wide, margin or none.")
    if head.get("life") and not head["life"].isdigit(): bad.append("'life' above should be a number.")
    if head.get("sounds", "no").lower() not in ("yes", "no"): bad.append("'sounds' can be yes or no.")
    if strict and bad: raise Mistake("\n".join(bad))
    for k in ("video", "deck", "background"):
        if head.get(k): head[k] = os.path.normpath(os.path.join(folder, head[k]))
    cues.sort(key=lambda c: c["time"]); return {"head": head, "usual": usual, "cues": cues, "mistakes": bad}


def fingerprint(s):
    """Changes when anything on the screen would change, so that what gets approved is what was seen."""
    h = {k: v for k, v in s["head"].items() if k not in ("approved", "deck", "heard by")}; clips = [(os.path.getsize(c["do"]["clip"][0]), int(os.path.getmtime(c["do"]["clip"][0]))) for c in s["cues"] if c["do"].get("clip")]; h.update({"clips": str(clips)} if clips else {}); return hashlib.sha256(repr((sorted(h.items()), [(c["time"], c["card"], sorted(c["do"].items(), key=str)) for c in s["cues"] if not c["do"].get("skip")])).encode()).hexdigest()[:16]


def line(time, card, do, heard, unsure=False, others=()):
    return f"{clock(time):>8} | {('? ' if unsure else '') + card:<34} | {do:<26} | \"{heard}\"" + (f"   or: {'; '.join(others)}" if others else "")


def write(path, video, cues, deck=None, by="", keep=None):
    """A new script. With keep (an old script's text), every old line stays and only new finds are added."""
    folder = os.path.dirname(os.path.abspath(path)); rel = lambda p: os.path.relpath(os.path.abspath(p), folder); rows = [(c["start"], line(c["start"], c["card"], c["do"], c["heard"], c["unsure"], c["others"] if c["unsure"] else ())) for c in cues]
    if keep is None: text = f"video: {rel(video)}\n" + (f"deck: {rel(deck)}\n" if deck else "") + f"heard by: {by}\nusual: pop right medium for 3s\napproved: no\n\n{HELP}\n#   time | card                               | direction                  | what I heard\n" + "\n".join(r[1] for r in rows) + "\n"
    else:
        old = [seconds(l.split("|")[0]) for l in keep.splitlines() if "|" in l and not l.strip().startswith("#") and re.match(r"\s*[\d:.]+\s*\|", l)]; new = [r for r in rows if all(abs(r[0] - o) > 1.5 for o in old)]; text = keep.rstrip("\n") + "\n" + "".join(r[1] + "\n" for r in new); text = re.sub(r"(?mi)^approved:.*$", "approved: no", text) if new else text
    with open(path, "w", encoding="utf-8") as f: f.write(text)
