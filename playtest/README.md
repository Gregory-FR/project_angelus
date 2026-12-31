# Playtest simulator

One rules engine, used three ways: a table in the browser, a command line that Claude plays from, and the tests.
Plain JavaScript, no libraries.

## Long-term plan (the owner's words, in short)

The owner and their brothers want to start a YouTube channel. Angelus should give their videos a higher production value:
animated shorts, a card popping up when they say its name and point, X goblins cascading onto the table when X goblins are made.

- **Reuse, don't regenerate.** Every goblin, card frame, effect and sound is made once, kept in a stock library on the owner's hard
  drive, and put into videos by plain scripts. Repeat edits should cost few or no tokens. Disk space is cheap, tokens aren't.
- **The engine is the script for the animation.** `game.fire()` receives every event as it happens (cast, trigger, enters, damage,
  tokens made). A later export writes these with times, so that a video can be cued from a replayed game.
- So keep art and animation in separate, named files. Never bury them in the engine or draw them afresh for each video.

## Progress

- **Rules:** 401 tests, among them more than 120 positions taken from the Comprehensive Rules and official rulings (`tests/audit.test.mjs`) and the settled arguments and traps of the guide (`tests/guide.test.mjs`).
- **All cards:** about 53% need no hand at all, 70% of all abilities. The rest say so and give you a "by hand" step. `node tools/popular.mjs` lists what the most played cards still miss.
- **Now also:** face-down cards (morph, disguise, manifest, cloak), banding, split cards and Rooms, mana with strings attached, controlling another player's turn, convoke, delve, improvise.
- **The computer player thinks:** it won about 9 out of 10 games against the old one (`node tools/arena.mjs 100`), in well under a millisecond per decision. At a table of four it wins 2 out of 3 against three old ones (`--four`; luck alone would be 1 in 4). It only uses what that player may know. Games with up to 7 players run to the end (`node tools/fuzz.mjs 8 7100 --players 7 --smart`).
- **Random games:** `node tools/fuzz.mjs 60 1` plays games and checks that no card is lost. `--any` uses any cards, `--smart` the thinking player, `--hard list.txt` a list of awkward ones.
- **Real browser:** `python3 tools/build.py && node tools/shoot.cjs tests/table.scene.cjs /tmp/shots`, and the same with `look` and `facedown`: real clicks, drags and keys. `gallery` only takes pictures.
- **Spotting triggers from pictures** (`spot/`): give it the table before and after, and it works out which abilities went off in between. On 60 random games it had never
  seen: with only what a camera sees (cards, tapped or not, life totals) it finds 75% of the triggers, and 94% of what it says is right. Knowing the step, graveyards and
  counters: 84% and 92%. Measure with `node spot/measure.mjs 60 100 --camera`. It doesn't read pictures itself; that is the card recogniser's job.

## Four players

- **Commander table** on the start screen seats four ready Commander decks (Giada, Edgar, Krenko, Tivit). `node tools/pod.mjs 4` plays whole games with them.
- `engine/many.js` holds the wordings that matter at a bigger table: votes, tempting offers, joining forces, one target for each opponent, melee, myriad-like tokens, undaunted, the monarch, eminence, partner with. `tests/four.test.mjs` has the examples.
- On a phone, a row of tabs shows the other players, their life, who has something to pick, and who is being attacked.
- Not done, so it says "by hand": assist, the initiative and its dungeon, and votes with a rule of their own (secret votes, votes for a player).

## Combos: understanding, not a list

| Tool | What it does |
|---|---|
| `tools/look.mjs "Card\|Card" [--rulings]` | The first step, always: today's text and rulings from Scryfall |
| `tools/similar.mjs "Blood Artist"` | Cards with the same result, in whatever words |
| `tools/why.mjs --cards "A\|B"` | Does the sum for one round and says in words why it works, or that it doesn't |
| `tools/combos.mjs deck.txt` | Plays a deck's cards out in the real engine and lists its combos and what sets off what |
| `tools/learn.mjs` | One round of practice: think, prove, swap similar cards, predict, check with the answer key, keep the score |

`learned/` holds the score, what's open and the lessons. The answer key is Commander Spellbook's (<https://commanderspellbook.com>), the source EDHREC uses. It's downloaded to `.cache` and isn't part of this project.
