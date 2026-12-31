# Studio: the editing blocks

Everything that made the first short work, as separate blocks for **any** video: upright or wide, a whole film or a clip over a game.

```
python3 studio/film.py studio/films/bond-and-blood.json                      # pictures, practice voice, sounds, film
python3 studio/film.py studio/films/bond-and-blood.json --lines              # what to read out
python3 studio/film.py studio/films/bond-and-blood.json --voice me.m4a       # with your own recording
python3 studio/film.py ... --small                                           # quick look: half the size
node studio/shoot.cjs studio/films/bond-and-blood.json look.png how+1 12.5   # pictures of single moments (after film.py ran once)
```

Needs FFmpeg, Node with Playwright, and Python with numpy, Pillow and pocketsphinx. The practice voice is Pico (`pico2wave`).

## The blocks

| Block | What it does |
|---|---|
| `reader.js` | **Reads a card**: the line being read stays bright, a gold marker follows the voice word by word. What isn't said is skipped |
| `camera.js` | **Zoom and glide** over anything flat: a card, a graphic, a picture. `show(part, window)` fills a window with a part; `route` goes from pose to pose |
| `captions.js` | The dark bar with the spoken words; names in their own colour; parts of the film |
| `popup.js` | The tip card for one rule: short text, then a list of which one line lights up |
| `lives.js` | Life totals that jump, and crack when a player is out |
| `layout.py` | Finds **where every word is printed** on a card picture, older wordings too. It says so when it isn't sure |
| `pictures.py` | Card pictures, today's text and the word positions from Scryfall, once |
| `voice.py`, `record.py` | Practice voice; your own voice, with the time of every word. Fast talk and left-out parts are fine |
| `sfx.py`, `score.py` | Bells, thuds, air, heartbeats and the final mix; where they go in a combo |
| `shoot.cjs`, `make.cjs` | Still pictures; the film |
| `scenes/combo.js` | A whole combo from one small file, in any size |

The shorts in `shorts/` are made of these blocks too; only what is special about one episode stays there.

## A combo in the middle of a game

1. Copy `films/bond-and-blood.json` and change the cards, the players and the lines. `"clear": true` leaves out the background.
2. `film.py` makes a `.mov`.
3. In the video script: `0:21 | clip | path/to/that.mov pause`. The game stands still while it plays, then goes on; all later cues move along by themselves.

What a line can have: `"read": "card"` (its own words; with `"name": true` its name), `"step": [{"card", "says", "at": "word"}]`, `"round": true` (goes round faster and faster),
`"drain": "word"` (life totals reach 0 on that word). `"hits": "one"` drains one opponent after the other, `"each"` all at once. `"gain": 0` if you gain nothing, `"each"` if you gain for every opponent.

A new kind of scene is one file in `scenes/`: `export default ctx => ({ from, to, mount(root), draw(t) })`. A picture depends only on `t`, so any moment can be drawn on its own.
