"""Makes the videos from a script with FFmpeg: a cheap test, a sheet of stills, and, once approved, the real one."""
import json, math, os, re, subprocess, tempfile, urllib.request
import cards, script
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
            with urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "card-video-tool/1.0", "Accept": "*/*"}), timeout=60) as r: data = r.read()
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
    show = [c for c in s["cues"] if not c["do"].get("skip")]; W, H = size(s, info); out = []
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


def size(s, info):
    if s["head"].get("size"): return tuple(int(x) for x in s["head"]["size"].lower().split("x"))
    return (info["w"], info["h"]) if info["video"] else (1920, 1080)


def make(s, out, height=None, fps=None, test=False):
    """Renders. height: how high the picture is (small for tests)."""
    info = probe(s["head"]["video"]); W, H = size(s, info); k = (height or H) / H; W2, H2 = round(W * k / 2) * 2, round(H * k / 2) * 2; fps = fps or min(60, info.get("fps", 30)); items = plan(s, info); src = s["head"]["video"]; stand = set()
    args = ["-i", src]; g = []; bg = s["head"].get("background")
    if info["video"]: g.append(f"[0:v:0]fps={fps:.5g},scale={W2}:{H2}:force_original_aspect_ratio=increase,crop={W2}:{H2},setsar=1,format=yuv420p[b0]")
    elif bg and os.path.exists(bg): args += ["-loop", "1", "-framerate", f"{fps:.5g}", "-t", f"{info['long']:.3f}", "-i", bg]; g.append(f"[1:v]scale={W2}:{H2}:force_original_aspect_ratio=increase,crop={W2}:{H2},setsar=1,format=yuv420p[b0]")
    else: g.append(f"color=c=0x0f3d47:s={W2}x{H2}:r={fps:.5g}:d={info['long']:.3f},format=yuv420p[b0]")
    n = 1 + (not info["video"] and bool(bg) and os.path.exists(bg)); last = "b0"; keep = tempfile.TemporaryDirectory(); tmp = keep.name
    for i, o in enumerate(items):
        a, long = o["from"], o["to"] - o["from"]; X, Y, h = o["x"] * W2, o["y"] * H2, max(8, round(o["h"] * H2)); mv = o["move"]; fin = .01 if mv == "cut" else .12 if mv != "fade" else .4; fo = min(.25, long / 3); u = f"((t-{a:.3f})/0.4)"; lbl = f"b{i + 1}"; en = f"enable='between(t,{a:.3f},{o['to']:.3f})'"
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
        if mv == "slide": x += f"{'+' if o['x'] >= .5 else '-'}{(1 - o['x'] if o['x'] >= .5 else o['x']) * W2 + o['w'] * W2 / 2:.1f}*{ease}"
        if mv == "drop": y += f"-{(o['y'] + o['h'] / 2) * H2:.1f}*{ease}"
        g.append(f"[{last}][c{i}]overlay=x='{x}':y='{y}':eval=frame:eof_action=pass:{en}[{lbl}]"); last = lbl
    if test: fs = max(12, H2 // 22); g.append(f"[{last}]drawtext=text='TEST  %{{pts\\:hms}}':fontsize={fs}:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=5:x=8:y=8[end]"); last = "end"
    gf = os.path.join(tmp, "graph.txt"); save(gf, ";\n".join(g)); os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True); q = ["-preset", "ultrafast", "-crf", "33", "-c:a", "aac", "-b:a", "64k"] if test else ["-preset", "slow", "-crf", "17", "-c:a", "aac", "-b:a", "256k"]
    run([*args, "-filter_complex_script", gf, "-map", f"[{last}]", *(["-map", "0:a:0"] if info["sound"] else []), "-c:v", "libx264", "-pix_fmt", "yuv420p", *q, "-t", f"{info['long']:.3f}", "-movflags", "+faststart", out], "Making the video"); return items, sorted(stand)


def stills(s, video, out, most=24):
    """One picture with a small still for every cue, taken from the test video: the cheapest way to review."""
    seen = {}; info = probe(video)
    for o in plan(s, probe(s["head"]["video"])): seen[o["line"]] = max(seen.get(o["line"], 0), min(o["from"] + .75, (o["from"] + o["to"]) / 2))
    ts = sorted(set(round(min(t, info["long"] - .1), 2) for t in seen.values()))[:most]
    if not ts: return 0
    cols = min(4, len(ts)) if info["w"] > info["h"] else min(8, len(ts)); args, g = [], []
    for i, t in enumerate(ts): args += ["-ss", f"{t:.2f}", "-i", video]; g.append(f"[{i}:v]trim=end_frame=1,scale=360:-2,setpts=PTS-STARTPTS,setsar=1[s{i}]")
    g.append("".join(f"[s{i}]" for i in range(len(ts))) + f"concat=n={len(ts)}:v=1:a=0,tile={cols}x{math.ceil(len(ts) / cols)}:padding=6:margin=6[o]"); run([*args, "-filter_complex", ";".join(g), "-map", "[o]", "-frames:v", "1", out], "The sheet of stills"); return len(ts)
