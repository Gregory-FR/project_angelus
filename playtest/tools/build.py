#!/usr/bin/env python3
"""Builds the playtest page into playtest/dist, using only the standard library and the rulebook's card download.

    python3 playtest/tools/build.py            # uses the cached downloads if present
    python3 playtest/tools/build.py --refresh  # downloads everything again
"""
import gzip, importlib.util, json, shutil, sys, zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("rulebook_build", HERE.parent / "rulebook/tools/build.py")
rb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rb)
DIST, SHARDS = HERE / "dist", 24


def play_card(c):
    """The rulebook's short form, without rulings, plus colour indicators and the picture's address."""
    out = rb.slim_card(c, None)
    for f, full in zip(out["f"], c.get("card_faces") or [c]):
        if full.get("color_indicator"):
            f["k"] = "".join(full["color_indicator"])
    out["id"] = c["id"]
    for k in ("ban", "res"):
        out.pop(k)
    return out


def main():
    rb.download("--refresh" in sys.argv)
    if DIST.exists():
        shutil.rmtree(DIST)
    if (HERE / "web").exists():
        shutil.copytree(HERE / "web", DIST)
    shutil.copytree(HERE / "engine", DIST / "engine")
    data = DIST / "data"
    data.mkdir(parents=True)
    cards = [play_card(c) for c in rb.rows_of(rb.CACHE / "oracle.gz") if c["layout"] not in rb.SKIP_LAYOUTS]
    cards.sort(key=lambda c: (c["cmd"] != "legal", c["n"]))
    shards = [[] for _ in range(SHARDS)]
    names = {}
    for c in cards:
        s = zlib.crc32(c["n"].encode()) % SHARDS
        shards[s].append(c)
        names.setdefault(c["n"], s)
    rb.write_rows(data / "names.json", sorted(names.items()))
    for i, s in enumerate(shards):
        rb.write_rows(data / f"cards-{i}.json", s)
    # one file for tests and the command line; kept out of the page
    (HERE / ".cache").mkdir(exist_ok=True)
    with gzip.open(HERE / ".cache/cards.json.gz", "wt", encoding="utf-8", compresslevel=4) as f:
        json.dump(cards, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(names)} cards, {sum(f.stat().st_size for f in DIST.rglob('*') if f.is_file()) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
