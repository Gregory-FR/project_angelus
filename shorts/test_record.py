"""Does the picture still follow a voice that is faster, or that leaves parts out? python3 shorts/test_record.py   (needs out/voice.wav and out/times.json from voice.py)"""
import json, os, subprocess, sys, tempfile, unittest, wave
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = HERE + "/out/"; EP = HERE + "/episodes/ratadrabik-boromir.json"


def again(speed, cuts=()):
    """The practice voice made faster, without the words [(line, from, to)], put through record.py. Gives (what was wrongly in or out, the timing errors)."""
    d = tempfile.mkdtemp(); T = json.load(open(OUT + "times.json")); ids = [k for k in T if k != "total"]
    with wave.open(OUT + "voice.wav") as w: R = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), "<i2")
    keep = np.ones(len(x), bool)
    for l, a, b in cuts: W = T[l]["words"]; e = W[b][1] if b < len(W) else T[ids[ids.index(l) + 1]]["words"][0][1]; keep[int((W[a][1] - .02) * R):int((e - .02) * R)] = False
    with wave.open(d + "/a.wav", "wb") as o: o.setnchannels(1); o.setsampwidth(2); o.setframerate(R); o.writeframes(x[keep].tobytes())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", d + "/a.wav", "-af", f"atempo={speed}", d + "/b.wav"], check=True)
    subprocess.run([sys.executable, HERE + "/../studio/record.py", EP, d + "/b.wav", d + "/v.wav", d + "/t.json"], check=True, capture_output=True)
    G = json.load(open(d + "/t.json")); at = np.cumsum(keep); wrong, off = [], []
    for l in ids:
        for i, (w, a, *_) in enumerate(T[l]["words"]):
            out = any(l == c[0] and c[1] <= i < c[2] for c in cuts); h = G[l]["words"][i]
            if out != (len(h) > 3): wrong.append((l, w))
            elif not out: off.append(h[1] - at[int(a * R)] / R / speed)
    return wrong, np.abs(np.array(off) - np.median(off))


@unittest.skipUnless(os.path.exists(OUT + "voice.wav"), "make the practice voice first")
class Follow(unittest.TestCase):
    def test_a_much_faster_voice(self): wrong, off = again(1.5); self.assertEqual(wrong, []); self.assertLess(off.max(), .13)
    def test_parts_left_out(self): wrong, off = again(1.25, [("tip", 0, 11), ("tip", 16, 19)]); self.assertEqual(wrong, []); self.assertLess(off.max(), .13)
    def test_a_whole_line_left_out(self): wrong, off = again(1.25, [("b-vig", 0, 1), ("results", 0, 6)]); self.assertEqual(wrong, []); self.assertLess(off.max(), .13)


if __name__ == "__main__": unittest.main()
