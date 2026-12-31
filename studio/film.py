"""One command from a film's file to the finished film:
python3 studio/film.py FILM.json                    pictures, practice voice, sounds, film
python3 studio/film.py FILM.json --voice me.m4a     with your own recording (read the lines in order; print them with --lines)
python3 studio/film.py FILM.json --small            half the size and half the pictures: quick to look at
A film with "clear": true becomes a .mov to lay over another video, with  0:21 | clip | that.mov pause  in a video script."""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))


def main(a):
    film = os.path.abspath(a[0])
    with open(film, encoding="utf-8") as f: ep = json.load(f)
    if "--lines" in a: return subprocess.run([sys.executable, HERE + "/record.py", film]).returncode
    name = os.path.splitext(os.path.basename(film))[0]; work = os.path.normpath(os.path.join(os.path.dirname(film), ep["work"])) if ep.get("work") else f"{HERE}/out/{name}"; os.makedirs(work, exist_ok=True); w = lambda f: f"{work}/{f}"
    run = lambda *c: subprocess.run([str(x) for x in c], check=True); py = sys.executable; mine = a[a.index("--voice") + 1] if "--voice" in a else None; out = w(name + (" small" if "--small" in a else "") + (".mov" if ep.get("clear") else ".mp4"))
    run(py, HERE + "/pictures.py", film)
    if mine: run(py, HERE + "/record.py", film, mine, w("voice.wav"), w("times.json"))
    else: run(py, HERE + "/voice.py", film, w("voice.wav"), w("times.json"))
    if ep.get("score"): run(py, os.path.normpath(os.path.join(os.path.dirname(film), ep["score"])), w("times.json"), w("voice.wav"), w("mix.wav"))
    else: run(py, HERE + "/score.py", film, w("times.json"), w("voice.wav"), w("mix.wav"))
    run("node", HERE + "/make.cjs", film, out, *(["--small"] if "--small" in a else [])); print(out); return 0


if __name__ == "__main__": raise SystemExit(main(sys.argv[1:]) if len(sys.argv) > 1 else print(__doc__))
