"""Your own voice instead of the computer's: python3 shorts/record.py EPISODE.json recording.m4a out/voice.wav out/times.json
Read the lines in order (python3 shorts/record.py EPISODE.json prints them), in one go. Pauses and tempo are up to you: the picture follows. Needs pocketsphinx and numpy."""
import json, os, re, subprocess, sys, tempfile, wave
import voice as V
RATE = 48000


def main(ep, rec, wav, times):
    ep = json.load(open(ep)); d = tempfile.mkdtemp(); lines = ep["lines"]; words = [(l["id"], w) for l in lines for w in l["text"].split()]
    # a plain copy to listen to, and the good one: rumble away, even loudness, nothing else changed
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", rec, "-ar", "16000", "-ac", "1", "-af", "highpass=f=80,dynaudnorm=f=200:g=11", d + "/ear.wav"], check=True)
    got = V.align([(d + "/ear.wav", [w for _, w in words])])[0]
    if not got: sys.exit("I couldn't follow the recording. Is every line in it, in order, without repeats? Cut out retakes first.")
    before = max(0, got[0][0] - .3); end = got[-1][1] + 1.6; T = {}
    for (i, w), (a, b) in zip(words, got): L = T.setdefault(i, {"start": round(a - before, 3), "end": 0, "words": []}); L["words"].append([w, round(a - before, 3), round(b - before, 3)]); L["end"] = round(b - before, 3)
    # a word that takes very long or no time at all was probably said differently
    odd = [f"{w} ({a - before:.1f} s)" for (_, w), (a, b) in zip(words, got) if b - a > 1.6 or b - a < .04]
    T["total"] = round(end - before, 2)
    loud = lambda f: float(re.findall(r"I:\s+(-?[\d.]+) LUFS", subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", f, "-af", "ebur128=framelog=quiet", "-f", "null", "-"], capture_output=True, text=True).stderr)[-1])
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-ss", f"{before:.3f}", "-i", rec, "-af", f"highpass=f=70,acompressor=threshold=-22dB:ratio=2.2:attack=12:release=160:knee=6:makeup=2,apad,atrim=end={T['total']}", "-ar", str(RATE), "-ac", "1", d + "/a.wav"], check=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", d + "/a.wav", "-af", f"volume={-16 - loud(d + '/a.wav'):.2f}dB,alimiter=limit=0.8:level=false:attack=4:release=80", "-ar", str(RATE), "-ac", "1", wav], check=True)
    json.dump(T, open(times, "w"), indent=1); print(f"{T['total']} s, {len(words)} words found." + (" Listen here: " + ", ".join(odd) if odd else ""))


if __name__ == "__main__":
    if len(sys.argv) == 2: print("\n\n".join(l["text"].replace("two two", "2/2 (say: two two)") for l in json.load(open(sys.argv[1]))["lines"]))
    else: main(*sys.argv[1:5])
