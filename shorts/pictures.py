"""Fetches the card pictures an episode needs from Scryfall, once: python3 shorts/pictures.py shorts/episodes/NAME.json"""
import json, os, sys, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)) + "/pictures/"; os.makedirs(HERE, exist_ok=True)
for name, i in json.load(open(sys.argv[1], encoding="utf-8"))["pictures"].items():
    for kind, end, to in (("png", "png", ".png"), ("art_crop", "jpg", "-art.jpg")):
        if os.path.exists(HERE + name + to): continue
        q = urllib.request.Request(f"https://cards.scryfall.io/{kind}/front/{i[0]}/{i[1]}/{i}.{end}", headers={"User-Agent": "card-video-tool/1.0", "Accept": "*/*"})
        with urllib.request.urlopen(q, timeout=60) as r: data = r.read()
        with open(HERE + name + to, "wb") as f: f.write(data)
        print("got", name + to); time.sleep(.2)
