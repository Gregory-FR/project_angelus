"""Fetches what a film needs of its cards from Scryfall, once: python3 studio/pictures.py FILM.json
"cards": {"short": {"name": "Card Name", "id": "Scryfall's id of the exact printing, if it matters", "text": "the printed words, only if they differ from today's"}}
Gives short.png, short-art.jpg and short.words.json (where every word is printed)."""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request
import layout
HERE = os.path.dirname(os.path.abspath(__file__))


def get(url):
    for wait in (2, 8, 0):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "card-video-tool/1.0", "Accept": "*/*"}), timeout=60) as r: time.sleep(.15); return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404 or not wait: raise SystemExit(f"Scryfall doesn't have this: {url}" if e.code == 404 else f"Scryfall says no ({e.code}). Try again in a few minutes.")
        except urllib.error.URLError as e:
            if not wait: raise SystemExit(f"I can't reach Scryfall: {e.reason}")
        time.sleep(wait)


def main(film):
    film = os.path.abspath(film)
    with open(film, encoding="utf-8") as f: ep = json.load(f)
    p = ep.get("pictures", "/studio/pictures/"); to = os.path.join(HERE, "..", p.lstrip("/")) if p.startswith("/") else os.path.join(os.path.dirname(film), p); os.makedirs(to, exist_ok=True)
    for short, c in ep.get("cards", {}).items():
        base = os.path.join(to, short); note = base + ".words.json"; key = [c["name"], c.get("id"), c.get("text")]
        if all(os.path.exists(base + e) for e in (".png", "-art.jpg", ".words.json")) and json.load(open(note, encoding="utf-8")).get("from") == key: continue
        d = json.loads(get("https://api.scryfall.com/cards/" + (c["id"] if c.get("id") else "named?exact=" + urllib.parse.quote(c["name"])))); face = next((f for f in d.get("card_faces", []) if f["name"] == c["name"] and "image_uris" in f), d)
        for kind, end in (("png", ".png"), ("art_crop", "-art.jpg")):
            data = get(face["image_uris"][kind])
            with open(base + end, "wb") as f: f.write(data)
        got = (layout.read if c.get("text") else layout.best)(base + ".png", face["name"], c.get("text") or face["oracle_text"]); got["from"] = key
        with open(note, "w", encoding="utf-8") as f: json.dump(got, f, ensure_ascii=False)
        print(short, "-", face["name"], "- words found" + ("" if got["fit"] < .5 else f", but check them (fit {got['fit']}): is the text on this printing different?"))


if __name__ == "__main__": main(sys.argv[1])
