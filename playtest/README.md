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

See the end of this file. Update it with each step, because work may resume in a new session.
