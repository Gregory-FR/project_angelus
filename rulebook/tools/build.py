#!/usr/bin/env python3
"""Builds the rulebook page into rulebook/dist, using only the standard library.

Downloads (into rulebook/.cache) every card text and ruling from Scryfall and the
Comprehensive Rules from Wizards, then cuts them into small files so that a phone
loads only the cards a question needs.

    python3 rulebook/tools/build.py            # uses the cached downloads if present
    python3 rulebook/tools/build.py --refresh  # downloads everything again
"""
import gzip, json, re, shutil, sys, unicodedata, urllib.parse, urllib.request, zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
CACHE, DIST, WEB = HERE / ".cache", HERE / "dist", HERE / "web"
SHARDS = 60
SKIP_LAYOUTS = {"art_series", "front_card", "token", "double_faced_token", "emblem"}


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "RulesChat/0.1", "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def download(refresh):
    CACHE.mkdir(exist_ok=True)
    wanted = ["oracle.gz", "rulings.gz", "rules.txt", "meta.json"]
    if not refresh and all((CACHE / w).exists() for w in wanted):
        return
    bulk = {d["type"]: d for d in json.loads(fetch("https://api.scryfall.com/bulk-data"))["data"]}
    (CACHE / "oracle.gz").write_bytes(fetch(bulk["oracle_cards"]["jsonl_download_uri"]))
    (CACHE / "rulings.gz").write_bytes(fetch(bulk["rulings"]["jsonl_download_uri"]))
    page = fetch("https://magic.wizards.com/en/rules").decode("utf-8", "replace")
    url = max(re.findall(r'https://media\.wizards\.com/[^"\\]*?CompRules[^"\\]*?\.txt', page))
    (CACHE / "rules.txt").write_bytes(fetch(urllib.parse.quote(urllib.parse.unquote(url), safe=":/")))
    (CACHE / "meta.json").write_text(json.dumps({"cards": bulk["oracle_cards"]["updated_at"][:10]}))


def parse_rules(text):
    """Comprehensive Rules text -> (edition, rules, glossary)."""
    lines = [l.strip() for l in text.lstrip("\ufeff").splitlines()]
    edition = next((m.group(1) for l in lines if (m := re.search(r"effective as of (.+?)\.?$", l))), "")
    start = [i for i, l in enumerate(lines) if l == "100. General"][-1]
    gloss = [i for i, l in enumerate(lines) if l == "Glossary"][-1]
    end = [i for i, l in enumerate(lines) if l == "Credits"][-1]
    rules = []
    for l in lines[start:gloss]:
        if not l or re.match(r"^\d\. ", l):
            continue
        m = re.match(r"^(\d{3}(?:\.\d+[a-z]?)?)\.? (.+)$", l)
        if m:
            rules.append({"n": m.group(1), "t": m.group(2)})
        elif l.startswith("Example:"):
            rules[-1].setdefault("e", []).append(l[8:].strip())
        else:
            rules[-1]["t"] += "\n" + l
    glossary, block = [], []
    for l in lines[gloss + 1:end] + [""]:
        if l:
            block.append(l)
        elif block:
            glossary.append({"g": block[0], "t": "\n".join(block[1:])})
            block = []
    return edition, rules, glossary


def slim_card(c, rulings):
    """The parts of a Scryfall card that matter for a rules question."""
    faces = []
    for f in c.get("card_faces") or [c]:
        stats = ""
        if "power" in f:
            stats = f"{f['power']}/{f['toughness']}"
        elif "loyalty" in f:
            stats = f"loyalty {f['loyalty']}"
        elif "defense" in f:
            stats = f"defense {f['defense']}"
        faces.append({"n": f["name"], "c": f.get("mana_cost", ""), "t": f.get("type_line") or c.get("type_line", ""),
                      "x": f.get("oracle_text", ""), "p": stats})
    legal = c["legalities"]
    out = {"n": c["name"], "l": c["layout"], "f": faces, "i": "".join(c.get("color_identity", [])),
           "cmd": legal.get("commander", ""),
           "ban": [k for k, v in legal.items() if v == "banned"],
           "res": [k for k, v in legal.items() if v == "restricted"]}
    if rulings:
        out["r"] = rulings
    return out


def guide_parts(md):
    """CLAUDE.md -> what the bot reads. Part 13 is kept apart, so a test can hide its answers."""
    parts = {int(m.group(1)): m.group(0).strip().rstrip("-").strip()
             for m in re.finditer(r"^## (\d+)\. .*?(?=^## \d+\. |\Z)", md, re.S | re.M)}
    return {"main": "\n\n".join(parts[i] for i in range(1, 12)), "settled": parts[13]}


def write_rows(path, rows):
    path.write_text("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n",
                    encoding="utf-8")


def rows_of(path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for l in f:
            l = l.strip().rstrip(",")
            if l.startswith("{"):
                yield json.loads(l)


def main():
    download("--refresh" in sys.argv)
    if DIST.exists():
        shutil.rmtree(DIST)
    shutil.copytree(WEB, DIST)
    data = DIST / "data"
    data.mkdir()
    edition, rules, glossary = parse_rules((CACHE / "rules.txt").read_text(encoding="utf-8-sig"))
    write_rows(data / "rules.json", rules)
    write_rows(data / "glossary.json", glossary)
    rulings = {}
    for r in rows_of(CACHE / "rulings.gz"):
        rulings.setdefault(r["oracle_id"], []).append([r["published_at"], r["comment"]])
    shards, names = [[] for _ in range(SHARDS)], []
    for c in rows_of(CACHE / "oracle.gz"):
        if c["layout"] in SKIP_LAYOUTS:
            continue
        s = zlib.crc32(c["name"].encode()) % SHARDS
        shards[s].append(slim_card(c, rulings.get(c.get("oracle_id"))))
        names.append([c["name"], s])
    names = sorted({tuple(n) for n in names})
    write_rows(data / "names.json", names)
    for i, s in enumerate(shards):
        write_rows(data / f"cards-{i}.json", sorted(s, key=lambda c: c["n"]))
    guide = guide_parts((HERE.parent / "CLAUDE.md").read_text(encoding="utf-8"))
    guide.update(edition=edition, cards=json.loads((CACHE / "meta.json").read_text())["cards"])
    (data / "guide.json").write_text(json.dumps(guide, ensure_ascii=False), encoding="utf-8")
    size = sum(f.stat().st_size for f in DIST.rglob("*") if f.is_file())
    print(f"{len(names)} cards, {len(rules)} rules, {len(glossary)} glossary entries, edition {edition}, "
          f"{sum(1 for f in DIST.rglob('*') if f.is_file())} files, {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
