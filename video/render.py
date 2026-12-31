"""Makes the videos from a script with FFmpeg: a cheap test, a sheet of stills, and, once approved, the real one."""
import json, math, os, re, subprocess, tempfile, urllib.request
import time, urllib.error
import cards, overlay, script
HERE = script.HERE; STOCK = os.path.join(HERE, "stock"); RATIO = 745 / 1040


def run(args, what):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True)
    if r.returncode: raise SystemExit(f"{what} failed:\n{r.stderr.strip()[-1500:]}")


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate:stream_disposition=attached_pic:stream_side_data=rotation:format=duration", "-of", "json", path], capture_output=True, text=True)
    if r.returncode: raise SystemExit(f"I can't open {path}.")
    j = json.loads(r.stdout); v = next((s for s in j["streams"] if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic")), None); out = {"long": float(j["format"]["duration"]), "video": bool(v), "sound": any(s["codec_type"] == "audio" for s in j["streams"])}
    if v:
        a, b = map(int, v["r_frame_rate"].split("/")); w, h = v["width"], v["height"]
        if any(abs(int(x.get("rotation", 0))) in (90, 270) for x in v.get("side_data_list", [])): w, h = h, w
        out.update(w=w, h=h, fps=a / max(1, b))
    return out


def save(path, text):
    with open(path, "w", encoding="utf-8") as f: f.write(text)


def safe(name): return re.sub(r"[^A-Za-z0-9 ,'-]", "_", name)


def art(name, crop=False):
    """The picture for a cue: your own first, then the stock folder, then Scryfall (once; after that it's stock). (path, is it only a stand-in?)"""
    mine = script.own_art(name) or script.own_art(re.sub(r"s$", "", name))
    if mine: return mine, False
    if cards.find(name):
        f = os.path.join(STOCK, "cards", safe(name) + (" art.jpg" if crop else ".png"))
        if not os.path.exists(f):
            os.makedirs(os.path.dirname(f), exist_ok=True); u = cards.picture(name); u = u.replace("/png/", "/art_crop/")[:-3] + "jpg" if crop else u
            for wait in (3, 10, 30, 0):  # Scryfall says no for a moment when it's asked too much
                try:
                    with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "card-video-tool/1.0", "Accept": "*/*"}), timeout=60) as r: data = r.read()
                    break
                except urllib.error.URLError:
                    if not wait: raise script.Mistake(f"Scryfall didn't give the picture of {name}. Try again in a few minutes.")
                    time.sleep(wait)
            with open(f + ".part", "wb") as o: o.write(data)
            os.replace(f + ".part", f)
        return f, False
    f = os.path.join(STOCK, "stand-ins", safe(name) + ".png")  # no art yet: a plain card with its name
    if not os.path.exists(f):
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as t: t.write("\n".join(name.split()) + "\n\nart to come")
        run(["-f", "lavfi", "-i", "color=c=0x164f5a:s=745x1040", "-vf", f"drawbox=x=0:y=0:w=745:h=1040:color=0xf3f0e4:t=26,drawtext=textfile='{t.name}':fontcolor=0xf3f0e4:fontsize=92:line_spacing=18:x=(w-text_w)/2:y=(h-text_h)/2", "-frames:v", "1", f], "The stand-in picture"); os.unlink(t.name)
    return f, True


def plan(s, info):
    """Where and when every picture is, in fractions of the screen. One entry for each copy."""
    show = [c for c in s["cues"] if not c["do"].get("skip") and not c["do"].get("life") and not c["do"].get("bar") and not c["do"].get("zoom") and not c["do"].get("look") and not c["do"].get("clip")]; W, H = size(s, info); out = []
    for c in show:
        d = {**s["usual"], **{k: v for k, v in c["do"].items() if k != "show"}}
        if "until" in c["do"] : d.pop("long", None)
        elif "long" in c["do"]: d.pop("until", None)
        c["d"] = d; c["from"] = max(0.0, c["time"] + d.get("shift", 0))
    for i, c in enumerate(show):
        d = c["d"]; later = [x["from"] for x in show[i + 1:] if x["from"] > c["from"] + .05]; u = d.get("until"); c["to"] = (later[0] if later else info["long"]) if u == "next" else u if u else c["from"] + d.get("long", 3)
    groups, i = [], 0  # neighbours that say 'row' share one row and leave together
    while i < len(show):
        j = i + 1
        if show[i]["d"].get("row"):
            while j < len(show) and show[j]["d"].get("row") and show[j]["from"] - show[j - 1]["from"] < 8: j += 1
        groups.append(show[i:j]); i = j
    for g in groups:
        end = max(c["to"] for c in g); n = len(g)
        for k, c in enumerate(g):
            d = c["d"]; h = d.get("size", .45); x, y = d.get("at", (.8, .5))
            if n > 1:
                h = min(h, .92 * W / n / RATIO / H); step = min(.96 / n, h * H * RATIO / W * 1.08); x = .5 + (k - (n - 1) / 2) * step; c["to"] = end; y = d["at"][1] if "at" in c["do"] else .5
            crop = d.get("art"); ratio = 626 / 457 if crop else RATIO; h = min(h, .94 * W / ratio / H); w = h * H * ratio / W; many = d.get("copies", 1)
            if not c["do"].get("exact") or n > 1: x = min(max(x, w / 2 + .02), 1 - w / 2 - .02); y = min(max(y, h / 2 + .02), 1 - h / 2 - .02)
            c.update(x=x, y=y, h=h, w=w, crop=crop)
            for m in range(many if c["card"] else 0):
                if many > 1:  # copies tumble in along a wave, spread over the screen
                    cols = min(many, max(3, math.ceil(math.sqrt(many * W / H * .8)))); r, q = divmod(m, cols); inrow = min(cols, many - r * cols); rows_ = math.ceil(many / cols); hh = min(h, .9 / (1 + (rows_ - 1) * .55), 1.7 / cols * W / H / ratio if inrow > 1 else 9); ww = hh * H * ratio / W
                    px = .5 + (q - (inrow - 1) / 2) * min((.96 - ww) / max(1, cols - 1), ww * 1.05); py = .5 + (r - (rows_ - 1) / 2) * hh * .55 + .02 * math.sin(m * 2.4); out.append({**{k: c[k] for k in ("card", "to", "crop", "line")}, "x": px, "y": py, "h": hh, "w": ww, "from": c["from"] + m * min(.12, 1.6 / many), "move": "drop", "tilt": 5 * math.sin(m * 1.9), "text": None})
                else: out.append({**{k: c[k] for k in ("card", "from", "to", "crop", "line", "x", "y", "h", "w")}, "move": "drop" if d.get("move") == "cascade" else d.get("move", "pop"), "tilt": -5 if d.get("tilt") else 0, "text": None})
            if d.get("text"): out.append({"card": "", "text": d["text"], "from": c["from"] + (.15 if c["card"] else 0), "to": c["to"], "x": x, "y": min(.95, y + h / 2 + .045) if c["card"] else y, "h": .06, "w": .1, "move": "fade", "tilt": 0, "crop": None, "line": c["line"]})
    solo = [o for o in out if o["card"]]  # a card makes room for the next one at the same place
    for i, a in enumerate(solo):
        for b in solo[i + 1:]:
            if b["line"] != a["line"] and a["from"] + .4 < b["from"] < a["to"] and abs(a["x"] - b["x"]) < .5 * (a["w"] + b["w"]) * .6 and abs(a["y"] - b["y"]) < .5 * (a["h"] + b["h"]) * .6:
                for o in out:
                    if o["line"] == a["line"]: o["to"] = min(o["to"], b["from"] + .1)
    for o in out: o["to"] = min(o["to"], info["long"])
    return [o for o in out if o["to"] - o["from"] > .1]


def game(s, info, W2, H2):
    """The frame of a game as a list of pictures in screen dots: {pic, x, y, from, to, move}. Life totals first, then bars."""
    head = s["head"]; kind = head.get("frame", "none").lower(); who = script.players(head); k = W2 / 1920; fx, fy, fw, fh, home = overlay.FRAMES[kind]; out = []; ky = H2 / 1080; hits, where, lit = {}, {}, []
    if kind != "none":
        spots = [(fx + (14 if kind != "wide" else 40), 4, False), (fx + fw - (14 if kind != "wide" else 40), 4, True), (fx + (14 if kind != "wide" else 40), 976, False), (fx + fw - (14 if kind != "wide" else 40), 976, True)]; spots = [spots[0], spots[2]] if len(who) == 2 else spots
        for (name, colour, life), (x, y, right) in zip(who, spots):
            steps, now = [(0.0, life, None)], life; hits.setdefault(name, []); where[name] = ((x + (-34 if right else 34)) * k, (y + 50) * ky)
            for c in s["cues"]:
                for n, how, v in c["do"].get("life", ()):
                    if n == name: new = now + v if how == "change" else v; d = new - now; now = new; steps.append((c["time"], now, d or None)); hits[name].append((c["time"], d))
            for i, (t, v, d) in enumerate(steps):
                end = steps[i + 1][0] if i + 1 < len(steps) else info["long"]; cut = min(end, t + 2.6) if d else t
                for a, b, dd in ((t, cut, d), (cut, end, None)):
                    if b - a > .02: out.append({"pic": overlay.plate(name, colour, v, dd, right, k), "x": x * k, "y": y * ky, "anchor": "right" if right else "left", "from": a, "to": b, "move": "bump" if dd else "stay"})
    colours = {n: c for n, c, l in who}; live = []
    for c in s["cues"]:
        if not c["do"].get("bar") or c["do"].get("skip"): continue
        d = c["do"]; a = max(0, c["time"] + d.get("shift", 0)); b = min(info["long"], d["until"] if isinstance(d.get("until"), float) else a + d.get("long", 4)); side = home if "at" not in d or .4 < d["at"][0] < .6 else "left" if d["at"][0] < .5 else "right"; half = "" if "at" not in d or d.get("exact") or .4 < d["at"][1] < .6 else "top" if d["at"][1] < .5 else "bottom"; live = [x for x in live if x[1] > a + .3]; slot = next(i for i in range(9) if (side, half, i) not in [x[0] for x in live]); live.append(((side, half, slot), b)); pic, stand = art(c["card"], bool(cards.find(c["card"]))) if c["card"] else (None, False)
        y = {"top": fy + 34, "bottom": fy + fh - 166}.get(half) if half else d["at"][1] * 1080 if "at" in d else (fy + 90 if side == "right" else fy + fh * .68); y += slot * 142 * (1 if half == "top" or not half and side == "right" else -1); many = d.get("copies", 1); count = many > 1 and d.get("over", 0) > 0; words = d.get("text", "") if c["card"] else ""; face = pic; pic = overlay.bar(c["card"] or d.get("text", ""), words, colours, pic, many, side, k, count); wide, tall = overlay.size(pic)
        at = [a + .15 + d["over"] * i / (many - 1) for i in range(many)] if count else [a]; a = max(0, a - .55) if any(a - .2 < t < a + .5 for l in hits.values() for t, _ in l) else a; body = {"x": (1920 if side == "right" else 0) * k, "y": y * ky, "anchor": side, "move": "bar", "start": a, "end": b, "line": c["line"], "stand": c["card"] if stand else None, "wide": wide}
        if count and c["card"] and overlay.grow(words, 1, many) != words:  # the words count along with the number
            for i, t in enumerate(at):
                if t < b: q = overlay.bar(c["card"], overlay.grow(words, i + 1, many), colours, face, many, side, k, True, wide); out.append({**body, "pic": q, "from": a if i == 0 else t, "to": min(b, at[i + 1]) if i + 1 < many else b})
        else: out.append({**body, "pic": pic, "from": a, "to": b})
        lit.append((a, b, (1920 * k - wide if side == "right" else wide), y * ky + tall / 2, words))
        if count:
            for i, t in enumerate(at):
                end = at[i + 1] if i + 1 < many else b
                if t < b - .1: q = overlay.count(i + 1, k); w, h = overlay.size(q); out.append({"pic": q, "x": (1920 if side == "right" else wide / k) * k - 26 * k - w / 2, "y": y * ky + tall / 2, "anchor": side, "from": t, "to": min(end, b), "move": "badge", "start": a, "end": b, "wide": wide, "w": w, "h": h})
    for name, l in hits.items():  # a light flies from the bar to every life total it changes
        for t, d in l:
            verb = re.compile(rf"\b{re.escape(name)}\b[^.]*\b" + ("gains?" if d > 0 else "loses?") + r"\b"); src = next((b for b in reversed(lit) if b[0] - .1 <= t <= b[1] and verb.search(b[4])), None)
            if src and d:
                x1, y1 = where[name]; out.append({"pic": overlay.comet(d > 0, x1 - src[2], y1 - src[3], k), "x": src[2], "y": src[3], "x1": x1, "y1": y1, "from": max(0, t - .4), "to": t + .06, "move": "fly", "anchor": "left"})
    return out, tuple(round(v * f / 2) * 2 for v, f in ((fx, k), (fy, ky), (fw, k), (fh, ky)))


def shade(seats, many, out):
    """A picture that is dark everywhere but where these players sit. It's tiny: made bigger, its edges turn soft."""
    import struct, zlib
    box = {1: [(0, 0, 1, 1)], 2: [(0, 0, 1, .5), (0, .5, 1, 1)], 3: [(0, 0, .5, .5), (.5, 0, 1, .5), (0, .5, 1, 1)], 4: [(0, 0, .5, .5), (.5, 0, 1, .5), (0, .5, .5, 1), (.5, .5, 1, 1)]}[many]; W, H = 64, 36
    rows = b"".join(b"\0" + b"".join(bytes((6, 9, 11, 0 if any(a <= (x + .5) / W < c and b <= (y + .5) / H < d for a, b, c, d in (box[i] for i in seats)) else 150)) for x in range(W)) for y in range(H))
    part = lambda k, d: struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d)); open(out, "wb").write(b"\x89PNG\r\n\x1a\n" + part(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 6, 0, 0, 0)) + part(b"IDAT", zlib.compress(rows)) + part(b"IEND", b"")); return out


def camera(s, fps):
    """The zooms as one filter: glides in, keeps creeping closer while it holds, and glides out. Only the film moves, not what lies over it."""
    l = [(c["time"], *c["do"]["zoom"]) for c in s["cues"] if c["do"].get("zoom")]; z, px, py = "1", "0", "0"
    if not l: return ""
    for i, (a, k, x, y, long) in enumerate(l):
        b = min(a + long, l[i + 1][0]) if i + 1 < len(l) else a + long; long = b - a; into, out = min(1.1, long * .4), min(.7, long * .3); t = f"(on/{fps:.5g}-{a:.3f})"; ease = lambda u: f"(({u})*({u})*(3-2*({u})))"
        if long < .3: continue
        e = f"between(on/{fps:.5g},{a:.3f},{b:.3f})*{ease(f'clip({t}/{into:.3f},0,1)')}*{ease(f'clip(({long:.3f}-{t})/{out:.3f},0,1)')}*(0.85+0.15*clip({t}/{long:.3f},0,1))"; z += f"+{k - 1:.4f}*{e}"; on = f"*between(on/{fps:.5g},{a:.3f},{b:.3f})"; edge = lambda v: min(1, max(0, (v - .5 / k) / (1 - 1 / k))); px += f"+{edge(x):.4f}{on}"; py += f"+{edge(y):.4f}{on}"
    L, T, R, B = f"W*(1-1/({z}))*({px})", f"H*(1-1/({z}))*({py})", f"W/({z})", f"H/({z})"
    return f",perspective=x0='{L}':y0='{T}':x1='{L}+{R}':y1='{T}':x2='{L}':y2='{T}+{B}':x3='{L}+{R}':y3='{T}+{B}':sense=source:interpolation=cubic:eval=frame"


def size(s, info):
    if s["head"].get("size"): return tuple(int(x) for x in s["head"]["size"].lower().split("x"))
    return (info["w"], info["h"]) if info["video"] else (1920, 1080)


def spread(s, tmp, fps):
    """Clips that make the game wait: the film with those pauses in it (a still picture, and silence), and the script with everything after them moved along."""
    waits = [(c["time"], probe(c["do"]["clip"][0])["long"]) for c in s["cues"] if c["do"].get("clip") and c["do"]["clip"][1]]
    if not waits: return s
    src = s["head"]["video"]; info = probe(src); waits = [(min(t, info["long"] - .05), d) for t, d in waits]; edge = [0.0] + [t for t, _ in waits] + [info["long"]]; g, n = [], len(edge) - 1; v, a = info["video"], info["sound"]
    if v: g.append(f"[0:v:0]fps={fps:.5g},split={n}" + "".join(f"[v{i}]" for i in range(n)))
    if a: g.append(f"[0:a:0]aresample=48000,asplit={n}" + "".join(f"[a{i}]" for i in range(n)))
    for i in range(n):
        x, y = edge[i], edge[i + 1]; d = waits[i][1] if i < n - 1 else 0
        if v: g.append(f"[v{i}]trim={x:.3f}:{y:.3f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={d:.3f},trim=0:{y - x + d:.3f},setsar=1[w{i}]")
        if a: g.append(f"[a{i}]atrim={x:.3f}:{y:.3f},asetpts=PTS-STARTPTS,afade=t=out:st={max(0, y - x - .04):.3f}:d=0.04,apad,atrim=0:{y - x + d:.3f}[b{i}]")
    g.append("".join((f"[w{i}]" if v else "") + (f"[b{i}]" if a else "") for i in range(n)) + f"concat=n={n}:v={int(v)}:a={int(a)}" + ("[v]" if v else "") + ("[a]" if a else "")); f = os.path.join(tmp, "spread.mkv")
    run(["-i", src, "-filter_complex", ";".join(g), *(["-map", "[v]", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "12", "-pix_fmt", "yuv420p"] if v else []), *(["-map", "[a]", "-c:a", "pcm_s16le"] if a else []), f], "Making the game wait")
    on = lambda t, itself=False: t + sum(d for w, d in waits if (w < t - 1e-6 if itself else w <= t + 1e-6)); cues = []
    for c in s["cues"]:
        do = dict(c["do"]); mine = bool(do.get("clip")); c = {**c, "time": on(c["time"], mine), "do": do}
        if isinstance(do.get("until"), float): do["until"] = on(do["until"])
        cues.append(c)
    return {**s, "head": {**s["head"], "video": f}, "cues": cues}


def make(s, out, height=None, fps=None, test=False):
    """Renders. height: how high the picture is (small for tests)."""
    hold = tempfile.TemporaryDirectory(); s = spread(s, hold.name, fps or min(60, probe(s["head"]["video"]).get("fps", 30))); info = probe(s["head"]["video"]); W, H = size(s, info); k = (height or H) / H; W2, H2 = round(W * k / 2) * 2, round(H * k / 2) * 2; fps = fps or min(60, info.get("fps", 30)); framed, (FX, FY, FW, FH) = game(s, info, W2, H2); items = plan(s, info); src = s["head"]["video"]; stand = set()
    args = ["-i", src]; g = []; bg = s["head"].get("background")
    keep = tempfile.TemporaryDirectory(); tmp = keep.name; looks = [c for c in s["cues"] if c["do"].get("look") and c["time"] < info["long"]] if info["video"] else []
    if info["video"]:
        now = "film"; g.append(f"[0:v:0]fps={fps:.5g},scale={FW}:{FH}:force_original_aspect_ratio=increase,crop={FW}:{FH},setsar=1,format=yuv420p[film]")
        for i, c in enumerate(looks):  # everybody else a little darker
            seats, long = c["do"]["look"]; a = c["time"]; long = min(long, info["long"] - a, looks[i + 1]["time"] + .3 - a if i + 1 < len(looks) else 1e9); args += ["-loop", "1", "-framerate", f"{fps:.5g}", "-t", f"{long:.3f}", "-i", shade(seats, len(script.players(s["head"])), os.path.join(tmp, f"look{i}.png"))]
            g.append(f"[{i + 1}:v]format=rgba,scale={FW}:{FH}:flags=bicubic,fade=t=in:st=0:d=0.3:alpha=1,fade=t=out:st={max(0, long - .35):.3f}:d=0.35:alpha=1,setpts=PTS+{a:.3f}/TB[k{i}]"); g.append(f"[{now}][k{i}]overlay=eof_action=pass:enable='between(t,{a:.3f},{a + long:.3f})'[l{i}]"); now = f"l{i}"
        g.append(f"[{now}]null" + camera(s, fps) + (f",pad={W2}:{H2}:{FX}:{FY}:color=0x14171a" if (FW, FH) != (W2, H2) else "") + "[b0]")
    elif bg and os.path.exists(bg): args += ["-loop", "1", "-framerate", f"{fps:.5g}", "-t", f"{info['long']:.3f}", "-i", bg]; g.append(f"[1:v]scale={W2}:{H2}:force_original_aspect_ratio=increase,crop={W2}:{H2},setsar=1,format=yuv420p[b0]")
    else: g.append(f"color=c=0x0f3d47:s={W2}x{H2}:r={fps:.5g}:d={info['long']:.3f},format=yuv420p[b0]")
    n = 1 + len(looks) + (not info["video"] and bool(bg) and os.path.exists(bg)); last = "b0"
    for i, o in enumerate(framed):  # life totals and bars
        a, long = o["from"], o["to"] - o["from"]; lbl = f"g{i}"; args += ["-loop", "1", "-framerate", f"{fps:.5g}", "-t", f"{long + .3:.3f}", "-i", o["pic"]]; f = f"[{n}:v]format=rgba"; n += 1; stand |= {o["stand"]} - {None} if o.get("stand") else set()
        if o["move"] in ("bump", "badge"): z = f"(1+{.22 if o['move'] == 'bump' else .5}*sin(PI*min(1,t/{.45 if o['move'] == 'bump' else .3})))"; f += f",scale=w='2*trunc(iw*{z}/2)':h='2*trunc(ih*{z}/2)':eval=frame"
        g.append(f + f",setpts=PTS+{a:.3f}/TB[f{i}]"); x = f"{o['x']:.1f}" + ("-w" if o["anchor"] == "right" else ""); y = f"{o['y']:.1f}" + (f"-(h-{100 * W2 / 1920:.1f})/2" if o["move"] == "bump" else "")
        if o["move"] == "fly": u = f"pow(clip((t-{a:.3f})/{long:.3f},0,1),1.5)"; x = f"{o['x']:.1f}+({o['x1'] - o['x']:.1f})*{u}-w/2"; y = f"{o['y']:.1f}+({o['y1'] - o['y']:.1f})*{u}-h/2"
        if o["move"] == "bar": e = f"(pow(max(0,1-(t-{o['start']:.3f})/0.5),3)+pow(max(0,1-({o['end']:.3f}-t)/0.35),2))"; x += f"{'+' if o['anchor'] == 'right' else '-'}w*min(1,{e})"
        if o["move"] == "badge": e = f"(pow(max(0,1-(t-{o['start']:.3f})/0.5),3)+pow(max(0,1-({o['end']:.3f}-t)/0.35),2))"; x = f"{o['x']:.1f}-w/2{'+' if o['anchor'] == 'right' else '-'}{o['wide']}*min(1,{e})"; y = f"{o['y']:.1f}-h/2"
        g.append(f"[{last}][f{i}]overlay=x='{x}':y='{y}':eval=frame:eof_action=pass:enable='between(t,{a:.3f},{o['to'] - .001:.3f})'[{lbl}]"); last = lbl
    for i, o in enumerate(items):
        a, long = o["from"], o["to"] - o["from"]; X, Y, h = FX + o["x"] * FW, FY + o["y"] * FH, max(8, round(o["h"] * FH)); mv = o["move"]; fin = .01 if mv == "cut" else .12 if mv != "fade" else .4; fo = min(.25, long / 3); u = f"((t-{a:.3f})/0.4)"; lbl = f"b{i + 1}"; en = f"enable='between(t,{a:.3f},{o['to']:.3f})'"
        if o["text"]:
            tf = os.path.join(tmp, f"{i}.txt"); save(tf, o["text"]); fs = round(o["h"] * H2 * .8)
            g.append(f"[{last}]drawtext=textfile='{tf}':expansion=none:fontsize={fs}:fontcolor=white:borderw={max(1, fs // 14)}:bordercolor=black:x='max(8,min(w-text_w-8,{X:.1f}-text_w/2))':y={Y:.1f}-text_h/2:alpha='min(1,max(0,min((t-{a:.3f})/0.25,({o['to']:.3f}-t)/{fo:.3f})))':{en}[{lbl}]"); last = lbl; continue
        pic, isstand = art(o["card"], o["crop"]); 
        if isstand: stand.add(o["card"])
        args += ["-loop", "1", "-framerate", f"{fps:.5g}", "-t", f"{long:.3f}", "-i", pic]; f = f"[{n}:v]format=rgba,scale=-2:{h}"; n += 1
        if o["tilt"]: f += f",rotate={o['tilt'] * math.pi / 180:.4f}:c=none:ow='hypot(iw,ih)':oh=ow"
        if mv == "pop": z = "if(lt(t,0.4),max(0.05,1+2.7*pow(t/0.4-1,3)+1.7*pow(t/0.4-1,2)),1)"; f += f",scale=w='max(2,2*trunc(iw*({z})/2))':h='max(2,2*trunc(ih*({z})/2))':eval=frame"  # grows a little past its size and settles
        f += f",fade=t=in:st=0:d={fin}:alpha=1,fade=t=out:st={max(0, long - fo):.3f}:d={fo:.3f}:alpha=1,setpts=PTS+{a:.3f}/TB[c{i}]"; g.append(f)
        ease = f"pow(max(0,1-{u}),3)"; x, y = f"{X:.1f}-w/2", f"{Y:.1f}-h/2"
        if mv == "slide": x += f"{'+' if o['x'] >= .5 else '-'}{(1 - o['x'] if o['x'] >= .5 else o['x']) * FW + o['w'] * FW / 2:.1f}*{ease}"
        if mv == "drop": y += f"-{(o['y'] + o['h'] / 2) * FH:.1f}*{ease}"
        g.append(f"[{last}][c{i}]overlay=x='{x}':y='{y}':eval=frame:eof_action=pass:{en}[{lbl}]"); last = lbl
    clips = [(c["time"], c["do"]["clip"][0]) for c in s["cues"] if c["do"].get("clip") and c["time"] < info["long"]]; heardin = []
    for i, (a, f) in enumerate(clips):  # another film over everything
        ci = probe(f); args += ["-i", f]; g.append(f"[{n}:v:0]fps={fps:.5g},scale={W2}:{H2}:force_original_aspect_ratio=decrease,format=rgba,setpts=PTS-STARTPTS+{a:.3f}/TB[k_{i}]"); g.append(f"[{last}][k_{i}]overlay=x=(W-w)/2:y=(H-h)/2:eof_action=pass:enable='between(t,{a:.3f},{a + ci['long']:.3f})'[k__{i}]"); last = f"k__{i}"
        if ci["sound"]: heardin.append((n, a))
        n += 1
    if test: fs = max(12, H2 // 22); g.append(f"[{last}]drawtext=text='TEST  %{{pts\\:hms}}':fontsize={fs}:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=5:x=(w-text_w)/2:y=6[end]"); last = "end"
    tone = "0:a:0" if info["sound"] else None
    if s["head"].get("sounds", "").lower() == "yes":  # little sounds under the voice; they step back while somebody talks
        import effects
        heard = effects.heard(s["cues"])
        if heard:
            wav = os.path.join(tmp, "fx.wav"); effects.track(heard, info["long"], wav, min(.6, max(.04, effects.level(s["head"]["video"]) * 2.4)) if tone else .3); args += ["-i", wav]
            if tone: g.append(f"[0:a:0]aresample=48000,asplit[va][vb];[{n}:a][vb]sidechaincompress=threshold=0.03:ratio=3:attack=15:release=250[fx];[va][fx]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[snd]"); tone = "[snd]"
            else: tone = f"{n}:a:0"
    if heardin:  # the clips' own voices and sounds
        for i, (k, a) in enumerate(heardin): g.append(f"[{k}:a:0]aresample=48000,aformat=channel_layouts=stereo,adelay={round(a * 1000)}:all=1[ca{i}]")
        g.append((f"{tone if tone.startswith('[') else f'[{tone}]'}aresample=48000,aformat=channel_layouts=stereo[base];" if tone else "") + ("[base]" if tone else "") + "".join(f"[ca{i}]" for i in range(len(heardin))) + f"amix=inputs={len(heardin) + bool(tone)}:duration=longest:normalize=0,alimiter=limit=0.95[whole]"); tone = "[whole]"
    gf = os.path.join(tmp, "graph.txt"); save(gf, ";\n".join(g)); os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True); q = ["-preset", "ultrafast", "-crf", "33", "-c:a", "aac", "-b:a", "64k"] if test else ["-preset", "slow", "-crf", "17", "-c:a", "aac", "-b:a", "256k"]
    run([*args, "-filter_complex_script", gf, "-map", f"[{last}]", *(["-map", tone] if tone else []), "-c:v", "libx264", "-pix_fmt", "yuv420p", *q, "-t", f"{info['long']:.3f}", "-movflags", "+faststart", out], "Making the video"); return items + [f for f in framed if f['move'] == 'bar'], sorted(stand)


def stills(s, video, out, most=24):
    """One picture with a small still for every cue, taken from the test video: the cheapest way to review."""
    seen = {}; info = probe(video)
    waits = [(c["time"], probe(c["do"]["clip"][0])["long"]) for c in s["cues"] if c["do"].get("clip") and c["do"]["clip"][1]]; on = lambda t: t + sum(d for w, d in waits if w <= t)
    for c in s["cues"]:
        if c["do"].get("clip"): d = probe(c["do"]["clip"][0])["long"]; seen.update({(c["line"], k): c["time"] + sum(x for w, x in waits if w < c["time"]) + d * k / 5 for k in (1, 2, 3, 4)})
    for o in plan(s, probe(s["head"]["video"])): seen[o["line"]] = max(seen.get(o["line"], 0), on(min(o["from"] + .75, (o["from"] + o["to"]) / 2)))
    for c in s["cues"]:
        if (c["do"].get("bar") or c["do"].get("look")) and not c["do"].get("skip"): seen[c["line"]] = on(c["time"] + 1)
    ts = sorted(set(round(min(t, info["long"] - .1), 2) for t in seen.values()))[:most]
    if not ts: return 0
    cols = min(4, len(ts)) if info["w"] > info["h"] else min(8, len(ts)); args, g = [], []
    for i, t in enumerate(ts): args += ["-ss", f"{t:.2f}", "-i", video]; g.append(f"[{i}:v]trim=end_frame=1,scale=360:-2,setpts=PTS-STARTPTS,setsar=1[s{i}]")
    g.append("".join(f"[s{i}]" for i in range(len(ts))) + f"concat=n={len(ts)}:v=1:a=0,tile={cols}x{math.ceil(len(ts) / cols)}:padding=6:margin=6[o]"); run([*args, "-filter_complex", ";".join(g), "-map", "[o]", "-frames:v", "1", out], "The sheet of stills"); return len(ts)
