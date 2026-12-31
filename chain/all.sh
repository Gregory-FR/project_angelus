#!/bin/sh
for t in "$@"; do echo "== $t seen by the engine"; node playtest/spot/film.mjs ../bb/$t.json --camera|cut -c1-110; echo "== $t seen by eye"; [ -n "$NEW" ] && sh chain/run.sh $t >/tmp/$t.txt; grep "quiet mom" /tmp/$t.txt; node playtest/spot/film.mjs ../bb/$t.seen.json --camera | cut -c1-110; done
