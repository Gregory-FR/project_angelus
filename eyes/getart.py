"""Fetches a small picture of every different Magic artwork from Scryfall, once: python3 eyes/getart.py    About 600 MB, about an hour. It carries on where it stopped."""
import concurrent.futures as F, gzip, json, os, pathlib, time, urllib.request
HERE = pathlib.Path(__file__).parent; STOCK = HERE / "stock"; UA = {"User-Agent": "AngelusTools/1.0", "Accept": "*/*"}
SKIP = {"token", "double_faced_token", "emblem", "art_series", "vanguard", "scheme", "planar"}


def get(u, tries=4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=60) as r: return r.read()
        except Exception:
            if i == tries - 1: raise
            time.sleep(2 ** i)


def index():
    """[[artwork file, card name, face name, set, collector number, address]]; the most playable cards first."""
    f = STOCK / "index.json"
    if f.exists(): return json.loads(f.read_text())
    kinds = json.loads(get("https://api.scryfall.com/bulk-data"))["data"]; u = next(k for k in kinds if k["type"] == "unique_artwork")["jsonl_download_uri"]; raw = get(u); raw = gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw; out = []
    for line in raw.decode().splitlines():
        line = line.strip().rstrip(",")
        if line in ("[", "]", ""): continue
        c = json.loads(line)
        if c["layout"] in SKIP or c.get("digital") or c.get("set_type") == "memorabilia": continue
        faces = c.get("card_faces", []) if "image_uris" not in c else [c]
        for i, x in enumerate(faces):
            if "small" in x.get("image_uris", {}): out.append([f"{c['id']}{'b' if i else ''}", c["name"], x["name"], c["set"], c["collector_number"], x["image_uris"]["small"], c.get("edhrec_rank") or 99999])
    out.sort(key=lambda r: r[6]); f.write_text(json.dumps(out)); return out


def one(r):
    f = STOCK / "small" / r[0][:2] / (r[0] + ".jpg")
    if f.exists(): return 0
    f.parent.mkdir(parents=True, exist_ok=True); b = get(r[5]); t = f.with_suffix(".part"); t.write_bytes(b); os.replace(t, f); time.sleep(.2); return 1


if __name__ == "__main__":
    rows = index(); print(len(rows), "artworks", flush=True); n = bad = 0
    with F.ThreadPoolExecutor(3) as ex:
        for j in F.as_completed([ex.submit(one, r) for r in rows]):
            try: n += j.result()
            except Exception as e: bad += 1; print(e, flush=True)
            if n % 2000 == 1: print(n, flush=True)
    print("done", n, "new,", bad, "failed")
