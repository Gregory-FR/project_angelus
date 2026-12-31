"""python3 studio/tests/test_studio.py   Needs numpy and Pillow; the parts with a voice need pocketsphinx and the practice voice (skipped without)."""
import json, os, subprocess, sys, tempfile, unittest
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); sys.path.insert(0, ROOT)
import layout
from PIL import Image, ImageDraw, ImageFont


def node(code): return json.loads(subprocess.run(["node", "--input-type=module", "-e", code], capture_output=True, text=True, check=True, cwd=ROOT).stdout)


class Layout(unittest.TestCase):
    TEXT = "Whenever you gain life, target opponent\nloses that much life. Then draw a card for\neach creature you control."

    def card(self, colour, paper):
        """A made-up card of which we know where every word is"""
        im = Image.new("RGB", (745, 1040), paper); d = ImageDraw.Draw(im); f = ImageFont.truetype(ROOT + "/fonts/AlegreyaSans-Bold.ttf", 33); big = ImageFont.truetype(ROOT + "/fonts/Grenze-Bold.ttf", 40); true = []
        d.text((65, 60), "Test Card", font=big, fill=colour)
        for k, line in enumerate(self.TEXT.split("\n")):
            x = 65
            for w in line.split(): true.append((w, x, x + f.getlength(w))); d.text((x, 670 + 36 * k), w, font=f, fill=colour); x += f.getlength(w + " ")
        p = tempfile.mktemp(suffix=".png"); im.save(p); self.addCleanup(os.unlink, p); return p, true

    def check(self, *look):
        p, true = self.card(*look); got = [w for l in layout.read(p, "Test Card", self.TEXT.replace("\n", " "))["text"] for w in l["words"]]
        self.assertEqual([w[0] for w in got], [w[0] for w in true])
        for (w, a, b), (_, x, y) in zip(got, true): self.assertLess(max(abs(a - x), abs(b - y)), 6, w)
    def test_every_word_is_found(self): self.check("#111", "#e8e4d8")
    def test_light_words_on_a_dark_card(self): self.check("#f4f4f4", "#22252b")
    def test_older_wordings(self): self.assertIn("When Dockside Extortionist enters the battlefield, draw.", layout.older("Dockside Extortionist", "When this creature enters, draw."))


class Reader(unittest.TestCase):
    def pair(self, printed, said): return node(f"import {{pair}} from './reader.js'; console.log(JSON.stringify(pair({json.dumps(printed)},{json.dumps(said)})))")
    def test_numbers_and_symbols_are_said_as_words(self): self.assertEqual(self.pair(["a", "2/2", "{2}{G}:"], [["a", 0, 1], ["two", 1, 2], ["two", 2, 3], ["two", 3, 4], ["green", 4, 5]]), [[0, 1], [1, 3], [3, 5]])
    def test_a_part_left_out_gets_no_time(self): self.assertEqual(self.pair(["Sacrifice", "Boromir,", "Warden", "of", "the", "Tower:", "Draw"], [["Sacrifice", 0, 1], ["Boromir", 1, 2], ["Draw", 2, 3]]), [[0, 1], [1, 2], None, None, None, None, [2, 3]])
    def test_words_marked_left_out_dont_count(self): self.assertEqual(self.pair(["Flying", "Haste"], [["Flying", 0, 0, "left out"], ["Haste", 0, 1]]), [None, [0, 1]])


class Camera(unittest.TestCase):
    def test_show_fills_the_window(self): self.assertEqual(node("import {show} from './camera.js'; console.log(JSON.stringify(show([100,100,200,100],[0,0,1000,1000])))"), [200, 150, 500, 500, 5, 0, 1])
    def test_a_route_starts_and_ends_where_it_says(self): self.assertEqual(node("import {route,pose} from './camera.js'; const a=pose(0,0,0,0,1),b=pose(0,0,10,0,2); console.log(JSON.stringify([route(0,[[0,0,a],[1,1,b]]),route(2,[[0,0,a],[1,1,b]])].map(p=>[p[2],p[4]])))"), [[0, 1], [10, 2]])


if __name__ == "__main__": unittest.main()
