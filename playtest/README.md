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

- **Done:** rules engine (44 tests, hundreds of random games without a crash), the browser table with stack panel, trigger popup, manual moves, 2 to 4 players
  (branch `feature/playtest-stack`), command line (`tools/play.mjs`), screenshots (`tools/shoot.cjs scene.cjs outdir [--video] [--phone]`).
- **Done:** speech to script to test video (`video/`, branch `feature/video-script`, on top of the playtest branch).
- **Next, playtest:** a serious polish of the table (the owner says it needs a lot of work), browser tests for dragging and the by-hand menu, playing whole games from
  the command line, banding and more of guide parts 11 and 13 as tests. Then merge to `main` (the owner agreed: when finished and all tests pass).
- **After that:** a new branch for recognising more triggers: `node tools/coverage.mjs --kind triggers --top 40` shows what's missing.
- **Next, video:** Whisper as the listener (needs huggingface.co allowed), a recording of the owner's own voice as the real test, goblin art of their own.
