"""Your own voice instead of the computer's: python3 shorts/record.py EPISODE.json recording.m4a out/voice.wav out/times.json
Read the lines in order (python3 shorts/record.py EPISODE.json prints them), in one go. Pauses and tempo are up to you: the picture follows. You may leave out whole sentences, or parts between commas. Needs pocketsphinx and numpy."""
import difflib, json, math, os, re, subprocess, sys, tempfile, wave
import voice as V
RATE = 48000


def heard(f, words):
    """Which words were really said: every part between commas or full stops may be left out. True or False for each word."""
    from pocketsphinx import Decoder
    d = Decoder(lm=None, loglevel="FATAL"); clean = lambda w: re.sub(r"[^a-z']", "", w.lower())
    for n, p in V.NAMES.items():
        if n != "Cutthroat": d.add_word(clean(n), p[1], True)
    ws = [clean(w) for _, w in words]; lost = sorted({w for w in ws if not d.lookup_word(w)})
    if lost: sys.exit(f"I don't know how to say {', '.join(lost)}. Add it to NAMES in voice.py.")
    part, k = [], 0  # the number of the part each word is in
    for n, (line, w) in enumerate(words): part.append(k); k += w[-1] in ".,:;!?" or n + 1 < len(words) and words[n + 1][0] != line
    # a tiny language model of the script itself: a word is followed by the next one, or, less likely, by the start of any other part
    one, two = {}, {}
    for n, w in enumerate(ws):
        one[w] = one.get(w, 0) + 1; new = n == 0 or part[n] != part[n - 1]
        if n: two[ws[n - 1], w] = two.get((ws[n - 1], w), 0) + 1
        if new: two["<s>", w] = two.get(("<s>", w), 0) + 1
    total = sum(one.values()); ends = sum(v for (a, b), v in two.items() if a == "<s>"); after = {}
    for (a, b), v in two.items(): after[a] = after.get(a, 0) + v
    lg = lambda x: f"{math.log10(x):.4f}"
    with open(f + ".lm", "w") as o:
        o.write(f"\\data\\\nngram 1={len(one) + 2}\nngram 2={len(two) + len(one)}\n\n\\1-grams:\n-99 <s> {lg(.1)}\n{lg(.02)} </s> 0\n" + "".join(f"{lg(.98 * v / total)} {w} {lg(.1)}\n" for w, v in one.items()))
        o.write("\n\\2-grams:\n" + "".join(f"{lg(.88 * v / after[a])} {a} {b}\n" for (a, b), v in sorted(two.items())) + "".join(f"{lg(.02)} {w} </s>\n" for w in sorted(one)) + "\n\\end\\\n")
    d.add_lm("script", d_lm(f + ".lm", d)); d.activate_search("script"); d.start_utt(); d.process_raw(open(f, "rb").read()[44:], full_utt=True); d.end_utt()
    got = [re.sub(r"\(\d+\)$", "", s.word) for s in d.seg() if s.word[0] not in "<["]
    # line up what was heard with the script; a part counts as said when at least half of it is there
    hit = [False] * len(ws)
    for m in difflib.SequenceMatcher(None, ws, got, autojunk=False).get_matching_blocks():
        for n in range(m.a, m.a + m.size): hit[n] = True
    share = {}
    for p, h in zip(part, hit): share.setdefault(p, []).append(h)
    return [sum(share[p]) * 2 >= len(share[p]) for p in part]


def d_lm(path, d):
    from pocketsphinx import NGramModel
    return NGramModel(d.config, d.logmath, path)


def main(ep, rec, wav, times):
    ep = json.load(open(ep)); d = tempfile.mkdtemp(); lines = ep["lines"]; words = [(l["id"], w) for l in lines for w in l["text"].split()]
    # a plain copy to listen to, and the good one: rumble away, even loudness, nothing else changed
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", rec, "-ar", "16000", "-ac", "1", "-af", "highpass=f=80,dynaudnorm=f=200:g=11", d + "/ear.wav"], check=True)
    said = heard(d + "/ear.wav", words); got = V.align([(d + "/ear.wav", [w for (_, w), s in zip(words, said) if s])])[0]
    if got and not all(said):  # a word that was left out gets no time at all, where the next one begins; the picture then walks past it
        it = iter(got); all_ = [list(next(it)) if s else None for s in said]; t = got[-1][1]
        for n in range(len(all_) - 1, -1, -1): all_[n] = all_[n] or [t, t]; t = all_[n][0]
        got = all_
    if not got: sys.exit("I couldn't follow the recording. Is every line in it, in order, without repeats? Cut out retakes first.")
    before = max(0, got[said.index(True)][0] - .3); end = got[-1][1] + 1.6; T = {}
    for (i, w), (a, b), s in zip(words, got, said): L = T.setdefault(i, {"start": round(a - before, 3), "end": 0, "words": []}); L["words"].append([w, round(a - before, 3), round(b - before, 3), *([] if s else ["left out"])]); L["end"] = round(b - before, 3)
    # a word that takes very long or no time at all was probably said differently
    odd = [f"{w} ({a - before:.1f} s)" for (_, w), (a, b), s in zip(words, got, said) if s and (b - a > 1.6 or b - a < .04 and len(w) > 3)]
    T["total"] = round(end - before, 2)
    loud = lambda f: float(re.findall(r"I:\s+(-?[\d.]+) LUFS", subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", f, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr)[-1])
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{before:.3f}", "-i", rec, "-af", f"highpass=f=70,acompressor=threshold=-22dB:ratio=2.2:attack=12:release=160:knee=6:makeup=2,apad,atrim=end={T['total']}", "-ar", str(RATE), "-ac", "1", d + "/a.wav"], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", d + "/a.wav", "-af", f"volume={-16 - loud(d + '/a.wav'):.2f}dB,alimiter=limit=0.8:level=false:attack=4:release=80", "-ar", str(RATE), "-ac", "1", wav], check=True)
    json.dump(T, open(times, "w"), indent=1); print(f"{T['total']} s, {sum(said)} of {len(words)} words found." + ("\nLeft out: " + " ".join(w for (_, w), s in zip(words, said) if not s) if not all(said) else "") + (" Listen here: " + ", ".join(odd) if odd else ""))


if __name__ == "__main__":
    if len(sys.argv) == 2: print("\n\n".join(l["text"].replace("two two", "2/2 (say: two two)") for l in json.load(open(sys.argv[1]))["lines"]))
    else: main(*sys.argv[1:5])
