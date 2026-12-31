#!/bin/sh
# The same film, spoiled: bad.sh NAME LEVEL
B=../bb; s=$1; n=$s-bad$2; PY=../venv/bin/python; [ -f $B/$n-hd.mp4 ] || sh chain/spoil.sh $B/$s-hd.mp4 $B/$n-hd.mp4 $2; $PY chain/fake.py table $B/$s.json $B/$n.table.json $2; $PY chain/watch.py $B/$n-hd.mp4 $B/$n.table.json $B/$n.seen.json && $PY chain/fake.py check $B/$s.json $B/$n.seen.json && node playtest/spot/film.mjs $B/$n.seen.json --camera | cut -c1-120
