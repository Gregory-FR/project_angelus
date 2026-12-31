"""Turns speech into words with times. Two listeners: Whisper (better, needs a model once) and PocketSphinx (small, always works)."""
import json, os, subprocess, tempfile, wave


def audio(path, out):
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", path, "-vn", "-ac", "1", "-ar", "16000", "-af", "highpass=f=70,loudnorm=I=-20", "-ar", "16000", out], capture_output=True, text=True)
    if r.returncode: raise SystemExit(f"I couldn't read the sound of {path}.\n{r.stderr.strip()}")


def sphinx(wav, deck=()):
    from pocketsphinx import Decoder
    with wave.open(wav) as w: raw = w.readframes(w.getnframes())
    out, step, base = [], 0, 0.0  # in pieces cut at quiet moments, so that one bad patch doesn't spoil the rest
    from pocketsphinx import Segmenter
    d = Decoder(samprate=16000, loglevel="FATAL")
    import io
    for seg in Segmenter(sample_rate=16000).segment(io.BytesIO(raw)):
        d.start_utt(); d.process_raw(seg.pcm, full_utt=True); d.end_utt()
        for s in d.seg() or ():
            t = s.word.split("(")[0]
            if t[0] not in "<[": out.append((t, round(seg.start_time + s.start_frame / 100, 2), round(seg.start_time + (s.end_frame + 1) / 100, 2)))
    return out


def whisper(wav, deck=(), size="small.en"):
    from faster_whisper import WhisperModel
    hint = "A Magic: The Gathering video about " + ", ".join(list(deck)[:40]) + "." if deck else "A Magic: The Gathering video about cards such as Lightning Bolt, Krenko, Mob Boss and Swords to Plowshares."
    segs, _ = WhisperModel(size, device="auto", compute_type="int8").transcribe(wav, word_timestamps=True, initial_prompt=hint, language="en", vad_filter=True)
    return [(w.word.strip(), round(w.start, 2), round(w.end, 2)) for s in segs for w in s.words]


def listen(path, how="best", deck=()):
    """[(word, start, end)] and the name of the listener that was used."""
    with tempfile.TemporaryDirectory() as t:
        wav = os.path.join(t, "a.wav"); audio(path, wav)
        if how in ("best", "whisper"):
            try: return whisper(wav, deck), "Whisper"
            except Exception as e:
                if how == "whisper": raise SystemExit(f"Whisper didn't start: {e}")
        return sphinx(wav, deck), "PocketSphinx"
