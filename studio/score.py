"""Sounds for any film made with the combo scene, placed by its lines and words: python3 studio/score.py FILM.json times.json voice.wav mix.wav   (a film may name its own: "score": "../sound.py")"""
import json, math, sys
import numpy as np
import sfx
EP, T = json.load(open(sys.argv[1], encoding="utf-8")), json.load(open(sys.argv[2])); at = lambda i: T[i]["start"]; plain = lambda s: "".join(c for c in s.lower() if c.isalnum())
word = lambda i, w: next((x[1] for x in T[i]["words"] if plain(x[0]).startswith(plain(w))), at(i))
voice = sfx.load(sys.argv[3]); N = sfx.start(max(T["total"], len(voice) / sfx.R)); voice = np.pad(voice, (0, N - len(voice))); fx, far = sfx.bus(), sfx.bus()
from sfx import bell, boom, breath, hall, heart, pad, put, rise, sweep, thud, tick
def both(s, t, g, pan=0, room=-9): put(fx, s, max(0, t), g, pan); put(far, s, max(0, t), g + room, pan)
L = EP["lines"]; both(sweep(.75, .4), .05, -10, room=-12); put(fx, heart(42), .2, -8); drain = next((l for l in L if l.get("drain")), None); stop = at(drain["id"]) if drain else T["total"] - .5; acts, seen = [], None
for l in L:
    if l.get("read") and l["read"] != seen: both(sweep(.75, .4, back=len(acts) % 2), at(l["id"]) - .55, -11, room=-12); seen = l["read"]
    elif l.get("read") and not l.get("name"): both(sweep(.8, .55, 200, 1500), at(l["id"]) - .62, -13, room=-12)
    for k, s in enumerate(l.get("step", ())): t = word(l["id"], s["at"]) if s.get("at") else at(l["id"]) + k * (T[l["id"]]["end"] - at(l["id"])) / len(l["step"]); acts.append(t); n = 69 + 5 * (len(acts) % 2); both(bell(n, 2.4), t, -16); both(thud(), t, -14, room=-14)
    if l.get("round"):
        t, d, k = at(l["id"]) + .2, .8, 0
        while t < stop: both(tick(64 + min(k, 20), 32), t, -15, .4 * (-1) ** k, -10); t += d; d = max(.16, d * .88); k += 1
if drain:
    foes = [p["life"] for p in EP.get("players", []) if not p.get("me")]; many = max(1, sum(foes) if EP.get("hits") == "one" else max(foes or [1])); a, z = at(drain["id"]) + .15, word(drain["id"], drain["drain"])
    for k in range(1, many + 1): both(tick(69 + 12 * k / many, 45), a + (z - a) * math.log(1 + 6 * k / many) / math.log(7), -17 + 4 * k / many, .25 * (-1) ** k, -10)
    both(boom(), z, -2, room=-12)
music = pad((38, 50, 57, 64), N / sfx.R - .6)[:, :N]; bed = sfx.bus(); put(bed, music, .1, -10); fx += hall(far, 2.6, 5000)
done, least, _, _ = sfx.mix(voice, bed, fx, stop, .5); sfx.save(done, sys.argv[4]); print(f"{N / sfx.R:.2f} s, {sfx.lufs(done):.1f} LUFS")
