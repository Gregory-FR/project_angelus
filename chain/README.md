# From a film to its triggers

`chain/watch.py` looks at a film of a table. Each time nothing moves, it names every card, says whose it is and whether it's tapped.
`playtest/spot/film.mjs` then asks the rules engine: what must have happened between these moments, and what triggered?

```
python3 chain/watch.py film.mp4 table.json seen.json       # table.json: the players, the cards that can be there, and where everybody sits
node playtest/spot/film.mjs seen.json --camera             # 0:12.3 | Blood Artist x6 | Ben | Whenever ...
sh chain/run.sh blood-artist                               # both, for one of our made-up films, and how well it went
```

It has to be told: which cards can be there, a picture of your own basic lands and tokens (there are hundreds of different ones), and the life totals.
The camera must stand still.

## How good is it?

Five made-up films in 1080p, on all quiet moments together: 477 cards named, 27 missed (all lands inside piles), 9 seen that aren't there.
All 56 triggers were found and none were made up.

`chain/spoil.sh` turns a film into a bad webcam: tilted, blurred, dim, noisy, only 540 dots high. The worst level, on the four-goblins film: 132 cards named, 4 missed,
all 21 triggers found. Dark lands still get lost there in other films.

There are still no hands, sleeves with glare or moving cameras in these films. Real ones are harder.

## The first version of the script, by itself

```
node playtest/spot/film.mjs seen.json --camera --out found.json
python3 chain/draft.py film.mp4 table.json found.json script.txt       # then video/angelus.py test script.txt
```

`draft.py` listens to the film for cards to show, and turns the triggers into bars with life totals that move along. Nothing in it is approved: you read it, change it, and watch the test first.
