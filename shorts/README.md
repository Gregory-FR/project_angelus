# Shorts

Vertical videos (1080x1920) with a voice, captions, cards and sounds. First series: **Do you know the combo?**

```
python3 studio/film.py shorts/episodes/ratadrabik-boromir.json                   # everything, into shorts/out/
python3 studio/film.py shorts/episodes/ratadrabik-boromir.json --voice me.m4a    # with your own recording (--lines prints what to read)
node studio/shoot.cjs shorts/episodes/ratadrabik-boromir.json look.png b-ring+1 60   # pictures of single moments
```

The building blocks are in `studio/`; read `studio/README.md`.

- `episodes/NAME.json` holds every spoken line. Change a line, run the four steps, and picture, captions and sounds follow the new voice by themselves.
- `scenes/`: background, the two cards read out, the Ring tip, "how it works", the win, and the captions bar. A picture depends only on the time, so any frame can be drawn on its own.
- `pictures/` and `out/` stay out of git; the pictures are fetched when needed, in the exact printings named in the episode file.
- The voice is Pico, a free voice that comes with Linux. It's only for practice; real videos get a real voice:
  `python3 studio/film.py EPISODE.json --lines` prints the lines to read, and `python3 studio/film.py EPISODE.json --voice recording.m4a` puts your recording in its place (needs pocketsphinx and numpy). Read them in order, in one go. You may leave out whole sentences or parts between commas; the picture and the words on screen follow. Said something in other words? Change that line in the episode file.
  Tested with the practice voice up to 1.6 times as fast: the marker is never more than 0.1 seconds off. Test: `python3 shorts/test_record.py`.
- The next combo can use the ready-made scene `studio/scenes/combo.js` and needs only one small file.
