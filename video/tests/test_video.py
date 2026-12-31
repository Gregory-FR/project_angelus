"""python3 -m unittest discover -s video/tests   (needs FFmpeg; no internet)"""
import os, subprocess, sys, tempfile, unittest
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import angelus, cards, effects, overlay, render, script
try: import finder, sounds; finder.english(); LISTEN = True
except Exception: LISTEN = False
HEAD = "video: t.mp4\nusual: pop right medium for 3s\napproved: no\n"


class Base(unittest.TestCase):
    def setUp(self): self.t = tempfile.TemporaryDirectory(); self.p = os.path.join(self.t.name, "s.txt"); self.addCleanup(self.t.cleanup)
    def put(self, body, head=HEAD): render.save(self.p, head + body); return self.p
    def plan(self, body, long=60, w=1920, h=1080): return render.plan(script.read(self.put(body)), {"long": long, "video": True, "w": w, "h": h, "fps": 30})


class Script(Base):
    def test_directions(self):
        d = script.directions('Slide top left, big for 2.5s x5 early 0.3s tilt text "Pop left!"'); self.assertEqual((d["move"], d["at"], d["size"], d["long"], d["copies"], d["shift"], d["tilt"], d["text"]), ("slide", (.2, .27), .65, 2.5, 5, -.3, True, "Pop left!"))
        self.assertEqual(script.directions("until next")["until"], "next"); self.assertEqual(script.directions("until 1:02.5")["until"], 62.5)
    def test_mistakes_name_their_line(self):
        with self.assertRaises(script.Mistake) as e: script.read(self.put("0:01 | Lightnin Bolt | show\n0:02 | Lightning Bolt | explode\nabc | Shock | show\nwhat is this\n"))
        m = str(e.exception); [self.assertIn(x, m) for x in ('Line 4: There is no card called "Lightnin Bolt"', 'Line 5: I don\'t know the direction "explode"', 'Line 6: "abc"', "Line 7: I can't read")]
    def test_a_skipped_wrong_name_is_fine(self): self.assertEqual(len(script.read(self.put("0:01 | Nonsense | skip\n"))["cues"]), 1)
    def test_times(self): self.assertEqual(script.seconds("1:02:03.5"), 3723.5); self.assertEqual(script.seconds(script.clock(3723.5)), 3723.5); self.assertEqual(script.seconds(script.clock(59.96)), 60.0)
    def test_listening_again_keeps_directions(self):
        c = lambda t, n: {"start": t, "card": n, "do": "show", "heard": "x", "unsure": False, "others": []}; script.write(self.p, "t.mp4", [c(1, "Shock")]); old = angelus.slurp(self.p).replace("| show ", "| huge ").replace("approved: no", "approved: yes")
        script.write(self.p, "t.mp4", [c(1.4, "Shock"), c(9, "Opt")], keep=old); new = angelus.slurp(self.p); self.assertIn("huge", new); self.assertEqual(new.count("Shock"), 1); self.assertIn("Opt", new); self.assertIn("approved: no", new)
    def test_fingerprint_follows_the_screen_only(self):
        f = lambda b, h=HEAD: script.fingerprint(script.read(self.put(b, h))); a = f("0:01 | Shock | show\n"); self.assertEqual(a, f("# note\n0:01.0 | Shock | show | heard\n0:09 | Opt | skip\n", HEAD.replace("no", "yes"))); self.assertNotEqual(a, f("0:01 | Shock | big\n")); self.assertNotEqual(a, f("0:01 | Shock | show\n", HEAD.replace("right", "left")))


class Plan(Base):
    def test_named_places_stay_on_screen(self):
        for shape in ((1920, 1080), (1080, 1920)):
            for where in ("top left huge", "bottom right huge", "top", "left big"):
                o = self.plan(f"0:01 | Shock | {where}\n", w=shape[0], h=shape[1])[0]; self.assertGreaterEqual(o["x"] - o["w"] / 2, 0); self.assertLessEqual(o["x"] + o["w"] / 2, 1); self.assertGreaterEqual(o["y"] - o["h"] / 2, 0); self.assertLessEqual(o["y"] + o["h"] / 2, 1)
    def test_a_card_makes_room_for_the_next(self):
        a, b = self.plan("0:01 | Shock | show\n0:02 | Opt | show\n"); self.assertAlmostEqual(a["to"], 2.1); self.assertEqual(b["to"], 5); a, b = self.plan("0:01 | Shock | left\n0:02 | Opt | right\n"); self.assertEqual(a["to"], 4)
    def test_a_row_shares_the_screen_and_the_ending(self):
        o = self.plan("0:01 | Shock | row big\n0:02 | Opt | row big\n0:03 | Fear | row big\n", w=1080, h=1920); self.assertEqual({x["to"] for x in o}, {6}); self.assertTrue(all(p["x"] + p["w"] / 2 <= q["x"] - q["w"] / 2 + .001 for p, q in zip(o, o[1:]))); self.assertGreaterEqual(o[0]["x"] - o[0]["w"] / 2, 0)
    def test_cascade(self):
        for n in (2, 5, 13, 40): o = self.plan(f"0:01 | Goblin token | cascade x{n} for 4s\n"); self.assertEqual(len(o), n); self.assertTrue(all(0 <= x["x"] - x["w"] / 2 and x["x"] + x["w"] / 2 <= 1 for x in o)); self.assertLess(o[-1]["from"], 3)
    def test_until_beats_the_usual_length(self): self.assertEqual(self.plan("0:01 | Shock | until 0:09\n")[0]["to"], 9); self.assertEqual(self.plan("0:01 | Shock | until next left\n0:07 | Opt | show\n")[0]["to"], 7)


class Effects(Base):
    def test_bells_climb_and_losses_thump(self):
        c = script.read(self.put("0:01 | life | Ana +1, Ben +1\n0:02 | life | Ana +1\n0:03 | life | Ben -4\n0:09 | life | Ana +1\n", HEAD + "players: Ana, Ben\n"))["cues"]
        self.assertEqual(effects.heard(c), [(1, "bell", 0), (2, "bell", 1), (3, "thump", 4), (9, "bell", 0)])
    def test_zoom(self):
        s = script.read(self.put("0:05 | zoom | 1.4 bottom left for 5s\n0:08 | zoom | 2\n")); self.assertEqual([c["do"]["zoom"] for c in s["cues"]], [(1.4, .2, .73, 5), (2, .5, .5, 4)]); f = render.camera(s, 25); self.assertIn("perspective", f); self.assertIn("between(on/25,5.000,8.000)", f); self.assertEqual(render.camera({"cues": []}, 25), "")
        for bad in ("", "0.5", "1.3 pop", "9"): self.assertTrue(script.read(self.put(f"0:05 | zoom | {bad}\n"), False)["mistakes"], bad)
    def test_look(self):
        s = script.read(self.put("players: Ben red, Cal blue, Ana gold, Dee green\n0:05 | look | Ben for 2s\n0:08 | look | dee and Ana\n")); self.assertEqual([c["do"]["look"] for c in s["cues"]], [((0,), 2), ((3, 2), 2.5)])
        for bad in ("", "Zed", "Ben Dee"): self.assertTrue(script.read(self.put(f"players: Ben red, Dee green\n0:05 | look | {bad}\n"), False)["mistakes"], bad)
    def test_a_clip_makes_the_game_wait(self):
        ff = lambda *c: subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *c], check=True); d = self.t.name
        ff("-f", "lavfi", "-i", "color=blue:s=320x180:r=15:d=4", "-f", "lavfi", "-i", "sine=300:d=4", "-c:v", "libx264", "-c:a", "aac", "-shortest", d + "/game.mp4"); ff("-f", "lavfi", "-i", "color=red:s=320x180:r=15:d=2", "-f", "lavfi", "-i", "sine=900:d=2", "-c:v", "libx264", "-c:a", "aac", d + "/combo.mp4")
        with open(self.p, "w") as f: f.write("video: game.mp4\napproved: no\n0:01 | clip | combo.mp4 pause\n0:02 | | text \"later\" for 1s\n")
        s = script.read(self.p); before = script.fingerprint(s); render.make(s, d + "/o.mp4", height=180, fps=15); self.assertAlmostEqual(render.probe(d + "/o.mp4")["long"], 6, delta=.15)
        moved = render.spread(s, d, 15)["cues"]; self.assertEqual([round(c["time"], 1) for c in moved], [1.0, 4.0]); self.assertEqual(s["cues"][1]["time"], 2.0)
        def colour(t): return subprocess.run(["ffmpeg", "-v", "error", "-ss", str(t), "-i", d + "/o.mp4", "-frames:v", "1", "-vf", "scale=1:1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        self.assertGreater(colour(2)[0], 180); self.assertGreater(colour(.5)[2], 180); self.assertGreater(colour(3.5)[2], 180)
        ff("-f", "lavfi", "-i", "color=green:s=320x180:r=15:d=3", d + "/combo.mp4"); self.assertNotEqual(before, script.fingerprint(script.read(self.p)))  # another clip needs another approval
        with self.assertRaises(script.Mistake): script.clip("nothing.mov", d)
    def test_the_director_looks_at_who_is_talked_about(self):
        sys.path.insert(0, os.path.join(os.path.dirname(script.HERE), "films")); import direct
        film = {"players": ["Ana", "Ben", "Cal"], "frames": [{"t": 0}, {"t": 9}], "lines": [{"from": 0, "to": 6, "text": "Ben has three creatures. That is a lot. I have no creatures."}, {"from": 8.7, "to": 10, "text": "Cal draws a card."}, {"from": 20, "to": 24, "text": "Nobody knows what happens."}]}
        self.assertEqual([w.split()[0] for t, w in direct.looks(film)], ["Ben", "Ana"]); self.assertEqual(direct.looks(film, [(0, 6)]), [])
    def test_the_director_zooms_in_on_a_held_up_spell_and_on_a_loser(self):
        import sys; sys.path.insert(0, os.path.join(script.HERE, "..", "films")); import direct; f = lambda t, life, stack=(): {"t": t, "life": life, "stack": [{"id": 1, "card": True}] if stack else [], "cards": [{"who": 0}, {"who": 1}]}
        z = direct.zooms({"players": ["Ana", "Ben"], "lines": [{"to": 40}], "frames": [f(0, [20, 5]), f(10, [20, 5], 1), f(14, [20, 5], 1), f(20, [20, -1])]}); self.assertEqual([round(t, 1) for t, w in z], [11.2, 19.2]); self.assertIn("50% 26%", z[1][1])
    def test_words_count_along(self): self.assertEqual([overlay.grow("Ana loses 4 life", i, 4) for i in (1, 2, 4)], ["Ana loses 1 life", "Ana loses 2 life", "Ana loses 4 life"]); self.assertEqual(overlay.grow("Ben makes 3 tokens", 1, 2), "Ben makes 3 tokens")
    def test_a_light_flies_only_where_the_bar_says(self):
        s = script.read(self.put('0:05 | Shock | bar top left text "Ana loses 2 life"\n0:05 | life | Ana -2, Ben -1\n', HEAD + "frame: full\nplayers: Ana gold 20, Ben red 20\n")); fly = [x for x in render.game(s, {"long": 20, "video": True}, 960, 540)[0] if x["move"] == "fly"]; self.assertEqual(len(fly), 1)


class Video(Base):
    def test_only_an_approved_and_tested_script_becomes_final(self):
        os.makedirs(os.path.join(self.t.name, "own"), exist_ok=True); subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:d=3:r=15", "-f", "lavfi", "-i", "sine=d=3", "-pix_fmt", "yuv420p", os.path.join(self.t.name, "t.mp4")], check=True)
        body = "0:00.5 | Zombie token | cascade x3 for 2s\n0:01 | | text \"It's 100% me: ok, \\ fine\" bottom |\n"; go = lambda c: angelus.main([c, self.p]); final = os.path.join(self.t.name, "out", "s final.mp4")
        self.put(body); self.assertEqual(go("final"), 1); self.assertEqual(go("test"), 0); self.assertEqual(go("final"), 1); yes = HEAD.replace("approved: no", "approved: yes"); self.put(body + "0:02 | Zombie token | left\n", yes); self.assertEqual(go("final"), 1); self.assertFalse(os.path.exists(final))
        self.put(body, yes); self.assertEqual(go("final"), 0); i = render.probe(final); self.assertEqual((i["w"], i["h"], i["sound"]), (320, 180, True)); self.assertAlmostEqual(i["long"], 3, delta=.15)


@unittest.skipUnless(LISTEN, "PocketSphinx isn't here")
class Hearing(Base):
    def say(self, text): return [(w, i * .4, i * .4 + .35) for i, w in enumerate(text.split())]
    def cues(self, text, deck=()): return angelus.cues(self.say(text), deck)
    def names(self, text, deck=()): return [c["card"] for c in self.cues(text, deck) if c["do"] != "skip"]
    def test_plain_talk_has_no_cards(self): self.assertEqual(self.names("welcome back to the channel today we have something fun for you and that is why i love this game"), [])
    def test_exact(self): self.assertEqual(self.names("we run four copies of lightning bolt and i would never cut it"), ["Lightning Bolt"])
    def test_mangled_with_a_deck(self): self.assertEqual(self.names("the best card here is cranked up my boss and he makes a lot of goblins", ("Krenko, Mob Boss", "Goblin Guide")), ["Krenko, Mob Boss"])
    def test_tokens(self): c = self.cues("you tap him and you make five goblin tokens every turn")[0]; self.assertEqual((c["card"], c["do"]), ("Goblin token", "cascade x5"))
    def test_short_name_follows_the_deck(self): self.assertEqual(self.names("then you play krenko and win", ("Krenko, Tin Street Kingpin",)), ["Krenko, Tin Street Kingpin"])


if __name__ == "__main__": unittest.main()
