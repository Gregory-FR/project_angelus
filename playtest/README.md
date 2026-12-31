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

- **Rules:** 107 tests. 111 of a list of 128 famously awkward cards run by themselves (Animate Dead with Worldgorger Dragon, Chains of Mephistopheles, Teferi's Protection, Living End, Panglacial Wurm and so on).
- **All cards:** about 43% need no hand at all. The rest say so and give you a "by hand" step.
- **Not built yet, and the card says so:** banding, morph and other face-down casting, controlling another player's turn, cards from outside the game.
- **Random games:** `node tools/fuzz.mjs 60 1 --hard list.txt` plays games full of awkward cards and checks that no card is lost.
- **Real browser:** `python3 tools/build.py && node tools/shoot.cjs tests/table.scene.cjs /tmp/shots` drags cards, opens menus and answers boxes with a real pointer (15 checks).
- **Next:** a smarter automatic player, then recognising triggers in videos.
- **Spotting triggers from pictures** (`spot/`): give it the table before and after, and it works out which abilities went off in between. On 60 random games it had never
  seen: with only what a camera sees (cards, tapped or not, life totals) it finds 75% of the triggers, and 94% of what it says is right. Knowing the step, graveyards and
  counters: 84% and 92%. Measure with `node spot/measure.mjs 60 100 --camera`. It doesn't read pictures itself; that is the card recogniser's job.
