#!/bin/sh
# Everything from story to test video: films/all.sh OUTFOLDER story [story...]     PY=python with pocketsphinx
here=$(cd "$(dirname "$0")" && pwd); out=$(cd "$1" && pwd); shift; PY=${PY:-python3}
for s in "$@"; do
  $PY "$here/voice.py" "$here/stories/$s.mjs" "$out/$s.wav" "$out/$s.times.json" && node "$here/film.mjs" "$here/stories/$s.mjs" "$out/$s.times.json" "$out/$s.json" && node "$here/record.cjs" "$out/$s.json" "$out/$s.wav" "$out/$s.mp4" && $PY "$here/direct.py" "$out/$s.json" "$out/$s.mp4" "$out/$s.txt" && $PY "$here/../video/angelus.py" test "$out/$s.txt"
done
