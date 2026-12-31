"""Turns speech into words with times. Two listeners: Whisper (better, needs a model once) and PocketSphinx (small, always works)."""
import io, os, subprocess, tempfile, wave
import cards, sounds


def audio(path, out):
    r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", path, "-vn", "-ac", "1", "-ar", "16000", "-af", "highpass=f=70,loudnorm=I=-20", "-ar", "16000", out], capture_output=True, text=True)
    if r.returncode: raise SystemExit(f"I couldn't read the sound of {path}.\n{r.stderr.strip()}")


def teach(d, names, weight=1.0):
    """Gives the listener card names as words of their own, with how they sound. Then it can hear "Krenko, Mob Boss" as one thing. {word: name}"""
    lm = d.get_lm(); names = [n for n in dict.fromkeys(names) if len(sounds.say(n)) > 2]; out = {}
    for i, n in enumerate(names):
        w = f"zz{i}"; d.add_word(w, " ".join(sounds.say(n)), i == len(names) - 1); lm.add_word(w, weight); out[w] = n
    return out


def sphinx(wav, deck=()):
    from pocketsphinx import Decoder, Segmenter
    with wave.open(wav) as w: raw = w.readframes(w.getnframes())
    out = []; d = Decoder(samprate=16000, loglevel="FATAL"); taught = teach(d, cards.spoken(deck)) if deck else {}
    for seg in Segmenter(sample_rate=16000).segment(io.BytesIO(raw)):  # in pieces cut at quiet moments
        d.start_utt(); d.process_raw(seg.pcm, full_utt=True); d.end_utt()
        for s in d.seg() or ():
            t = s.word.split("(")[0]; a, b = seg.start_time + s.start_frame / 100, seg.start_time + (s.end_frame + 1) / 100
            if t[0] in "<[": continue
            ws = sounds.words(taught[t]) if t in taught else [t]; n = [max(1, len(sounds.word(w))) for w in ws]; at = a
            for w, k in zip(ws, n): e = at + (b - a) * k / sum(n); out.append((w, round(at, 2), round(e, 2), taught.get(t, ""))); at = e
    return out


MODEL = os.path.join(cards.HERE, "stock", "whisper", "small.en.pt")  # OpenAI's own file; see the README


def whisper(wav, deck=()):
    import warnings, whisper as W
    if not os.path.exists(MODEL): raise RuntimeError("the model file isn't in stock/whisper")
    hint = "A Magic: The Gathering video." + (" Cards: " + ", ".join(cards.front(c) for c in list(deck)[:45]) + "." if deck else " Cards such as Lightning Bolt, Krenko, Mob Boss and Swords to Plowshares.")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore"); r = W.load_model(MODEL).transcribe(wav, language="en", word_timestamps=True, initial_prompt=hint, condition_on_previous_text=False, fp16=False)
    return [(w["word"].strip(), round(float(w["start"]), 2), round(float(w["end"]), 2), "") for s in r["segments"] for w in s["words"]]


def listen(path, how="best", deck=()):
    """[(word, start, end, the taught card name it belongs to)] and the name of the listener that was used."""
    with tempfile.TemporaryDirectory() as t:
        wav = os.path.join(t, "a.wav"); audio(path, wav)
        if how in ("best", "whisper"):
            try: return whisper(wav, deck), "Whisper"
            except Exception as e:
                if how == "whisper": raise SystemExit(f"Whisper didn't start: {e}")
        return sphinx(wav, deck), "PocketSphinx"
