"""The frame round a game: life totals above and below, and dark grey bars for triggers. Every piece is a picture that is drawn once and kept in stock/bars."""
import functools, hashlib, math, os, re
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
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


def bar(title, text, players, art=None, times=1, side="left", k=1.0, blank=False, wide_=None):
    """A trigger bar: picture, name, what it does with coloured names, and x2 when it happened twice."""
    def draw():
        s = lambda v: max(1, round(v * k)); H = s(132 if text else 96); big, small = font("big", s(42)), font("text", s(32)); strong = font("name", s(32)); parts = [(t, c, strong if c else small) for t, c in pieces(text, players)] if text else []
        wide = max(big.getlength(title), sum(f.getlength(t) for t, c, f in parts)); aw = s(190 if text else 138) if art else 0; tail = s(96 if times < 10 else 124) if times > 1 else 0; W = wide_ or round(aw + s(26) + wide + s(40) + tail); im = Image.new("RGBA", (W, H), "#2b2f33f7"); d = ImageDraw.Draw(im)
        if art:
            a = Image.open(art).convert("RGB"); r = max(aw / a.width, H / a.height); a = a.resize((max(aw, round(a.width * r)), max(H, round(a.height * r)))); im.paste(a.crop(((a.width - aw) // 2, (a.height - H) // 3, (a.width - aw) // 2 + aw, (a.height - H) // 3 + H)), (0, 0))
        x = aw + s(26); d.text((x, s(50) if text else H // 2), title, font=big, fill="#f2f0ea", anchor="ls" if text else "lm")
        for t, c, f in parts: d.text((x, s(102)), t, font=f, fill=c or "#d9d7cf", anchor="ls"); x += f.getlength(t)
        if times > 1 and not blank: d.text((W - s(34), H // 2), f"×{times}", font=font("big", s(62)), fill="#f0b93a", anchor="rm")
        hit = list(dict.fromkeys(c for t, c, f in parts if c))  # a coloured edge for whoever it's about
        for i, c in enumerate(hit): y = H * i // len(hit); ex = W - s(9) if side == "left" else 0; d.rectangle((ex, y, ex + s(9), H * (i + 1) // len(hit)), fill=c)
        return im
    return keep(("bar", 5, blank, wide_, title, text, sorted(players.items()), art and (os.path.basename(art), os.path.getmtime(art)), times, side, round(k, 4)), draw)


def comet(good, dx, dy, k=1.0):
    """A streak of light that flies from a bar to a life total, pointing the way it goes: green for gaining, red for losing. The head is in the middle."""
    way = round(math.atan2(dy, dx) * 24 / math.pi) * math.pi / 24
    def draw():
        R, long = 30 * k, 230 * k; n = round(long + R * 2); wide = Image.new("L", (n * 2, n * 2), 0); core = wide.copy(); w, c = ImageDraw.Draw(wide), ImageDraw.Draw(core); steps = 60
        for i in range(steps, -1, -1):  # from the thin end of the tail to the head
            f = i / steps; x, y = n - math.cos(way) * long * f, n - math.sin(way) * long * f; r = R * (1 - f) ** .8 * .62 + 1; w.ellipse((x - r, y - r, x + r, y + r), fill=round(235 * (1 - f) ** 1.5)); r *= .42; c.ellipse((x - r, y - r, x + r, y + r), fill=round(255 * (1 - f) ** 1.3))
        glow = wide.filter(ImageFilter.GaussianBlur(9 * k)); core = core.filter(ImageFilter.GaussianBlur(2.5 * k)); im = Image.new("RGBA", glow.size, (110, 235, 130, 0) if good else (255, 84, 54, 0)); im.putalpha(ImageChops.lighter(glow, wide.point(lambda v: v * 2 // 5).filter(ImageFilter.GaussianBlur(3 * k)))); hot = Image.new("RGBA", glow.size, (240, 255, 236, 0) if good else (255, 236, 214, 0)); hot.putalpha(core); return Image.alpha_composite(im, hot)
    return keep(("comet", 1, good, round(way, 3), round(k, 4)), draw)


def grow(text, now, most):
    """'Ana loses 4 life' after 1 of 4 triggers: 'Ana loses 1 life'. A number that doesn't divide evenly stays as it is."""
    s = re.sub(r"\d+", lambda m: str(int(m[0]) * now // most) if int(m[0]) % most == 0 and int(m[0]) else m[0], text)
    return re.sub(r"\b1 (counter|token|card)s\b", r"1 \1", s)


def plate(name, colour, life, delta=None, right=False, k=1.0):
    """A player's life total and name; delta shows what just changed."""
    def draw():
        s = lambda v: max(1, round(v * k)); big, nm = font("big", s(76)), font("name", s(38)); dl = font("big", s(48)); H = s(100); lw, nw = big.getlength(str(life)), nm.getlength(name); t = f"{'+' if delta > 0 else '−'}{abs(delta)}" if delta else ""; dw = dl.getlength(t) + s(18) if t else 0; W = round(lw + s(18) + nw + s(110)); im = Image.new("RGBA", (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im); y = H // 2; c = "#9be39b" if delta and delta > 0 else "#ff8f7a"
        if right: d.text((W, y), str(life), font=big, fill="#f2f0ea", anchor="rm"); d.text((W - lw - s(18), y), name, font=nm, fill=colour, anchor="rm"); t and d.text((W - lw - nw - s(36), y), t, font=dl, fill=c, anchor="rm")
        else: d.text((0, y), str(life), font=big, fill="#f2f0ea", anchor="lm"); d.text((lw + s(18), y), name, font=nm, fill=colour, anchor="lm"); t and d.text((lw + nw + s(36), y), t, font=dl, fill=c, anchor="lm")
        if life <= 0: im = Image.blend(Image.new("RGBA", im.size, (0, 0, 0, 0)), im, .55); d = ImageDraw.Draw(im); a, b = (W - lw - s(18) - nw, W - lw - s(18)) if right else (lw + s(18), lw + s(18) + nw); d.line((a - s(4), y + s(2), b + s(4), y + s(2)), fill="#ff6a4d", width=s(5))  # out of the game
        return im
    return keep(("plate", 4, name, colour, life, delta, right, round(k, 4)), draw)
