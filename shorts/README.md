# Shorts

Vertical videos (1080x1920) with a voice, captions, cards and sounds. First series: **Do you know the combo?**

```
python3 shorts/pictures.py shorts/episodes/NAME.json                                             # fetches the card pictures, once
python3 shorts/voice.py shorts/episodes/NAME.json shorts/out/voice.wav shorts/out/times.json   # speaks the lines, notes when each word is said
python3 shorts/sound.py shorts/out/times.json shorts/out/voice.wav shorts/out/mix.wav           # music and sounds, quiet under the voice (needs numpy)
node shorts/shoot.cjs shorts/out/look.png b-ring b-ring+1.5 60                                  # pictures of single moments
node shorts/make.cjs shorts/out/NAME.mp4 [--small]                                              # the video
```

- `episodes/NAME.json` holds every spoken line. Change a line, run the four steps, and picture, captions and sounds follow the new voice by themselves.
- `scenes/`: background, the two cards read out, the Ring tip, "how it works", the win, and the captions bar. A picture depends only on the time, so any frame can be drawn on its own.
- `pictures/` and `out/` stay out of git. `pictures.py` fetches the exact printings named in the episode file.
- The voice is Pico, a free voice that comes with Linux. It's only for practice; real videos get a real voice:
  `python3 shorts/record.py EPISODE.json` prints the lines to read, and `python3 shorts/record.py EPISODE.json recording.m4a shorts/out/voice.wav shorts/out/times.json` puts your recording in its place (needs pocketsphinx and numpy). Read them in order, in one go. You may leave out whole sentences or parts between commas; the picture and the words on screen follow. Said something in other words? Change that line in the episode file.
  Tested with the practice voice up to 1.6 times as fast: the marker is never more than 0.1 seconds off. Test: `python3 shorts/test_record.py`.
- So far the scenes are written for this one combo. For the next episode the card names, the marked lines of text and the steps should come from the episode file.
