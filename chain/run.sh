#!/bin/sh
# chain/… for one made-up film: run.sh NAME
B=../bb; s=$1; PY=../venv/bin/python; [ -f $B/$s-hd.mp4 ] || node films/record.cjs $B/$s.json $B/$s.wav $B/$s-hd.mp4 1920; $PY chain/fake.py table $B/$s.json $B/$s.table.json && $PY chain/watch.py $B/$s-hd.mp4 $B/$s.table.json $B/$s.seen.json && $PY chain/fake.py check $B/$s.json $B/$s.seen.json && node playtest/spot/film.mjs $B/$s.seen.json --camera
