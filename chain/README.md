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

Five made-up films in 1080p, 455 cards on the table in all quiet moments together. Every card that isn't a land or a token was named; 38 lands inside piles were missed;
2 cards were seen that aren't there. All 57 triggers were found and none were made up. The films are clean: no hands, no glare, a camera straight above. Real films are harder.
