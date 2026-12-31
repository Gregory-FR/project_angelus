"""The frame round a game: life totals above and below, and dark grey bars for triggers. Every piece is a picture that is drawn once and kept in stock/bars."""
import functools, hashlib, os, re
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); STOCK = os.path.join(HERE, "stock", "bars")
COLOURS = {"gold": "#f0b93a", "red": "#ff6a4d", "blue": "#58b7f0", "green": "#74d07c", "purple": "#c08bf0", "pink": "#ff8fc4", "white": "#f2f0ea", "orange": "#ff9d3d", "teal": "#4fd1c0"}
# Where the picture sits on a 1920x1080 screen, for each kind of frame: x, y, width, height, and the side that bars come from
FRAMES = {"none": (0, 0, 1920, 1080, "left"), "full": (192, 108, 1536, 864, "left"), "wide": (0, 108, 1920, 864, "right"), "margin": (352, 102, 1536, 876, "left")}


@functools.lru_cache(None)
def font(name, size): return ImageFont.truetype(os.path.join(HERE, "fonts", {"big": "Grenze-Bold", "text": "AlegreyaSans-Bold", "name": "AlegreyaSans-ExtraBold"}[name] + ".ttf"), size)


def pieces(text, players):
    """Splits a line so that every player's name gets that player's colour."""
    names = sorted(players, key=len, reverse=True)
    if not names: return [(text, None)]
    return [(p, players.get(re.sub("['’]s$", "", p))) for p in re.split(r"(\b(?:" + "|".join(map(re.escape, names)) + r")(?:['’]s)?\b)", text) if p]


def keep(key, draw):
    f = os.path.join(STOCK, hashlib.sha256(repr(key).encode()).hexdigest()[:20] + ".png")
    if not os.path.exists(f): os.makedirs(STOCK, exist_ok=True); draw().save(f)
    return f


def size(pic):
    with Image.open(pic) as i: return i.size


def count(n, k=1.0):
    """The number that counts up at the end of a bar"""
    def draw(): f = font("big", max(1, round(62 * k))); w = round(f.getlength(f"×{n}")) + 6; im = Image.new("RGBA", (w, round(80 * k)), (0, 0, 0, 0)); ImageDraw.Draw(im).text((w - 3, round(40 * k)), f"×{n}", font=f, fill="#f0b93a", anchor="rm"); return im
    return keep(("count", 1, n, round(k, 4)), draw)


def bar(title, text, players, art=None, times=1, side="left", k=1.0, blank=False):
    """A trigger bar: picture, name, what it does with coloured names, and x2 when it happened twice."""
    def draw():
        s = lambda v: max(1, round(v * k)); H = s(132 if text else 96); big, small = font("big", s(42)), font("text", s(32)); strong = font("name", s(32)); parts = [(t, c, strong if c else small) for t, c in pieces(text, players)] if text else []
        wide = max(big.getlength(title), sum(f.getlength(t) for t, c, f in parts)); aw = s(190 if text else 138) if art else 0; tail = s(96 if times < 10 else 124) if times > 1 else 0; W = round(aw + s(26) + wide + s(40) + tail); im = Image.new("RGBA", (W, H), "#2b2f33f7"); d = ImageDraw.Draw(im)
        if art:
            a = Image.open(art).convert("RGB"); r = max(aw / a.width, H / a.height); a = a.resize((max(aw, round(a.width * r)), max(H, round(a.height * r)))); im.paste(a.crop(((a.width - aw) // 2, (a.height - H) // 3, (a.width - aw) // 2 + aw, (a.height - H) // 3 + H)), (0, 0))
        x = aw + s(26); d.text((x, s(50) if text else H // 2), title, font=big, fill="#f2f0ea", anchor="ls" if text else "lm")
        for t, c, f in parts: d.text((x, s(102)), t, font=f, fill=c or "#d9d7cf", anchor="ls"); x += f.getlength(t)
        if times > 1 and not blank: d.text((W - s(34), H // 2), f"×{times}", font=font("big", s(62)), fill="#f0b93a", anchor="rm")
        hit = list(dict.fromkeys(c for t, c, f in parts if c))  # a coloured edge for whoever it's about
        for i, c in enumerate(hit): y = H * i // len(hit); ex = W - s(9) if side == "left" else 0; d.rectangle((ex, y, ex + s(9), H * (i + 1) // len(hit)), fill=c)
        return im
    return keep(("bar", 4, blank, title, text, sorted(players.items()), art and (os.path.basename(art), os.path.getmtime(art)), times, side, round(k, 4)), draw)


def plate(name, colour, life, delta=None, right=False, k=1.0):
    """A player's life total and name; delta shows what just changed."""
    def draw():
        s = lambda v: max(1, round(v * k)); big, nm = font("big", s(76)), font("name", s(38)); dl = font("big", s(48)); H = s(100); lw, nw = big.getlength(str(life)), nm.getlength(name); t = f"{'+' if delta > 0 else '−'}{abs(delta)}" if delta else ""; dw = dl.getlength(t) + s(18) if t else 0; W = round(lw + s(18) + nw + s(110)); im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im); y = H // 2; c = "#9be39b" if delta and delta > 0 else "#ff8f7a"
        if right: d.text((W, y), str(life), font=big, fill="#f2f0ea", anchor="rm"); d.text((W - lw - s(18), y), name, font=nm, fill=colour, anchor="rm"); t and d.text((W - lw - nw - s(36), y), t, font=dl, fill=c, anchor="rm")
        else: d.text((0, y), str(life), font=big, fill="#f2f0ea", anchor="lm"); d.text((lw + s(18), y), name, font=nm, fill=colour, anchor="lm"); t and d.text((lw + nw + s(36), y), t, font=dl, fill=c, anchor="lm")
        if life <= 0: im = Image.blend(Image.new("RGBA", im.size, (0, 0, 0, 0)), im, .55); d = ImageDraw.Draw(im); a, b = (W - lw - s(18) - nw, W - lw - s(18)) if right else (lw + s(18), lw + s(18) + nw); d.line((a - s(4), y + s(2), b + s(4), y + s(2)), fill="#ff6a4d", width=s(5))  # out of the game
        return im
    return keep(("plate", 4, name, colour, life, delta, right, round(k, 4)), draw)
