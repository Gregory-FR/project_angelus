# From talking to a video with cards on it

You talk. The tool listens, and writes a **script**: a plain text file with the time, the card and what it heard.
You edit that file like a stage play. Then it makes a small, cheap test video. The real one only comes after you approve.

```
python3 video/angelus.py listen talk.mp4 --deck goblins.txt    # writes talk.txt
   ... you and Claude edit talk.txt ...
python3 video/angelus.py test talk.txt                         # out/talk test.mp4 and out/talk stills.png
   ... change 'approved: no' to 'approved: yes' ...
python3 video/angelus.py final talk.txt                        # out/talk final.mp4
```

A line of the script:

```
  0:12.4 | Krenko, Mob Boss    | pop right big for 3s      | "cranked up my boss"
  0:15.0 | Goblin token        | cascade x5                | "five goblin tokens"
  0:21.7 | ? Fear              | skip                      | "fear"
```

The top of every script explains all directions. `check` reads them back without making anything.

- **Give it the deck list if there is one.** It makes the listening far better.
- **`final` refuses** a script that isn't approved, or that changed after the last test. Only the owner sets `approved: yes`, never Claude.
- `listen --again` adds new finds and keeps every line that is already there.
- Sound only (no picture) works too: then it's on a plain background, or on `background: picture.png`. For a short, add `size: 1080x1920`.

## Stock

`stock/` stays on your disk and out of git.

- `stock/own/`: your art. `goblin token.png` is used wherever the script says *Goblin token*. Nothing is ever drawn twice.
- `stock/cards/`: card pictures from Scryfall, fetched once.
- `stock/stand-ins/`: a plain card where art is still missing. The test tells you which.

## How it hears card names

`listen.py` turns speech into words: **Whisper** if it's installed (`pip install faster-whisper`), else **PocketSphinx** (`pip install pocketsphinx numpy`, always needed for its
dictionary). `finder.py` then compares the *sounds* with all card names at once, so "cranked up my boss" is still Krenko, Mob Boss. `learned.json` holds
what tells a real mention from chance. What players say, such as "Bolt", is in `nicknames.txt`; add your own.

## Practising

`practice.py` writes random Magic talk, has computer voices say it, and scores what was heard. `learn.py FOLDER` learns from such talks and is tested on others that it
didn't learn from. Tests: `python3 -m unittest discover -s video/tests`.

## Lights and sounds

- When a bar says who gains or loses life and a `life` line changes that total at the same moment, a light flies from the bar to the number: green for gaining, red for losing.
- `0:40 | zoom | 1.4 bottom left for 5s` moves the camera closer to the film: it glides in, creeps on while it holds, and glides out. Life totals, cards and bars don't move.
- `0:14 | look | Ben for 2s` points at a player: everybody else's part of the table gets darker for a moment. `Ben and Dee` works too.
- With `x4 over 2s`, the words count along with the number: "loses 1 life", "loses 2 life" and so on.
- `sounds: yes` at the top of the script adds small sounds made by the tool itself (`effects.py`): a bell that climbs with every gain, a thump for a loss, a breath as a bar slides in.
  They follow how loud the voice is and step back while somebody talks.
- `0:21 | clip | combo.mov pause` plays another film over this one, with its own sound. `pause`: the game stands still meanwhile. `studio/` makes such films, for example a combo that ends the game.
