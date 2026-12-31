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

Six more films, made after everything above was built, were a fairer test. The first time through: 2 of 22 triggers found, 3 made up. What went wrong, and is better now:

- a spell held up to the camera is bigger than a card on the table, so it was ignored. It's now looked for separately;
- nobody tells a camera who attacks. Creatures that are turned and pushed forward together now count as an attack;
- an attack still sets off its triggers when somebody answers with a Teferi's Protection;
- a card that is missed for one moment didn't "come in" again;
- a Pact cast on one turn is remembered until the next upkeep;
- a big heap of tokens can't be counted from above, so its exact number no longer decides anything.

After that: 17 of 22, none made up. That number is flattering, since these films are what it was improved on; the next new films will tell. Still missed: tokens hidden in a heap (Hellrider counts
too few attackers), "return it at the end step", and "if you control twenty artifacts". `film.mjs --why` tells the story it believes in for each step.

**The fairest test: games nobody chose.** `node films/random.mjs 7 game.json` lets the computer play a random game with random cards (2 to 4 players) and writes it down as a film.

- 12 games that nothing was tuned on, with the cards read perfectly: 41 of 49 triggers found, 2 made up.
- 13 random games all the way from the picture: 45 of 61 found, 2 made up, against 47 with the cards read perfectly. So the eyes hardly cost anything any more; what's missed is mostly
  invisible from above, such as whether a land was played before or after a creature, or something that happens in an upkeep without leaving a mark.

There are still no hands, sleeves with glare or moving cameras in these films. Real ones are harder.

## The first version of the script, by itself

```
node playtest/spot/film.mjs seen.json --camera --out found.json
python3 chain/draft.py film.mp4 table.json found.json script.txt       # then video/angelus.py test script.txt
```

`draft.py` listens to the film for cards to show, and turns the triggers into bars with life totals that move along. Nothing in it is approved: you read it, change it, and watch the test first.
