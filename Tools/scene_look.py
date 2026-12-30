# -*- coding: utf-8 -*-
"""What a scene shows of the photo and how fast it moves, measured in its own picture (27.12.2026).

"By now very, very many scenes show more or less exactly the original photo and only wobble it a little": that is
measured here, scene by scene, on ONE photo with strong drawing, and written into the two tables the program reads:

    Engine/photo_worlds.tsv   the scenes that show the photo as it is get one of its worlds instead (Source/LiveChamber.h)
    Engine/pace.tsv           how fast the music's clock runs for a scene, so that none stands still (EffectShader::M_Drive)

    python Tools/scene_look.py --film TAG [--names A,B,...] [--part 0/4]   films the 2D scenes, 8 s each (graphics card)
    python Tools/scene_look.py --measure TAG                               share and speed of a film's scenes (processor)
    python Tools/scene_look.py --tables TAG [TAG ...]                      writes the tables
    python Tools/scene_look.py --kicks TAG                                 how much faster the picture moves after a kick
                                                                           (a film of 30 frames a second: --fps 30)

A film needs a few minutes for a hundred scenes: --part films a share of them, so that it can be split.  The films and
the measured numbers lie in the folder KALEIDO_LOOK_DIR (default: Release/scene_look).

The share of the photo: the frame and its quarters are looked for in the photo, mirrored at its edges as the scenes see it,
at 24 sizes, stretched over the frame or not; the best place is bent by a smooth flow, and a field of 16 x 9 counts where
the local contrast of both agrees (correlation above 0.5).  The speed: the mean optical flow in % of the height a second.
Needs numpy and OpenCV.  --film takes the scenes themselves, without the photo's worlds and the music's clock, for the
tables; with --show as they are in the show.
"""
import argparse
import io
import os
import re
import subprocess
import sys
import wave
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("KALEIDO_LOOK_DIR", os.path.join(ROOT, "Release", "scene_look"))
W, H = 320, 180
SCENE = re.compile(r"[ \t]*<TextureShader\b.*?</TextureShader>", re.S)


def entries(preset):
    """The scenes of a preset: name -> its entry."""
    text = io.open(os.path.join(ROOT, "Presets", preset + ".xml"), encoding="utf-8").read()
    found = {}
    for m in SCENE.finditer(text):
        n = re.search(r'Scene[23]D[\\/]+(\w+)\.frag"', m.group(0).split(">", 1)[0])
        if n:
            found.setdefault(n.group(1), m.group(0))
    return text, found


def film(tag, args):
    """Films every scene once with the export and notes when each one begins."""
    text, known = entries("Komplett")
    names = args.names.split(",") if args.names else [x for x in known if "Scene2D" in known[x].split(">", 1)[0]]
    k, n = (int(x) for x in args.part.split("/"))
    names = [x for x in names if x in known][k::n]
    os.makedirs(OUT, exist_ok=True)
    preset = "Sweep" + tag
    head = re.sub(r'ConfigurationName="[^"]*"', 'ConfigurationName="%s" hidden="true"' % preset,
                  re.sub(r'\shidden="[^"]*"', "", re.search(r"<configuration\b[^>]*>", text).group(0)))

    def bare(block):
        first, rest = block.split(">", 1)
        return re.sub(r'\s(probability|minTimeSolo|maxTimeSolo)="[^"]*"', "", first) \
            + ' probability="1.0" minTimeSolo="100" maxTimeSolo="120">' + rest

    fx = ('  <CombineShader file="..\\\\FX\\\\FxPlain.frag" type="normal" probability="1.0" complexity="1" minTimeSolo="100" '
          'maxTimeSolo="120" minTimeInterpolation="20" maxTimeInterpolation="30">\n  </CombineShader>\n')
    path = os.path.join(ROOT, "Presets", preset + ".xml")
    io.open(path, "w", encoding="utf-8", newline="\n").write(
        '<?xml version="1.0" encoding="utf-8" ?>\n' + head + "\n" + "\n".join(bare(known[x]) for x in [names[0]] + names)
        + "\n" + fx + "</configuration>\n")
    env = dict(os.environ, KALEIDO_NO_ACTIVATE="1", KALEIDO_NO_MIDI="1", KALEIDO_SEED=os.environ.get("KALEIDO_LOOK_SEED", "7"), KALEIDO_FIXED_PHOTO=args.photo,
               KALEIDO_SCENE_SWEEP=str(args.secs), KALEIDO_LIVE_CHAMBER="0", KALEIDO_SONG_MEMORY="0",
               KALEIDO_PHOTO_WORLDS="1" if args.show else "0", KALEIDO_MUSIC_CLOCK="1" if args.show else "0",
               KALEIDO_SETTINGS=os.path.join(OUT, tag + ".ini"))
    wav, mp4, log = (os.path.join(OUT, tag + e) for e in (".wav", ".mp4", ".log"))
    try:
        subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-stream_loop", "-1", "-i", args.music, "-t",
                        str(args.secs * (len(names) + 1)), wav], check=True, stdin=subprocess.DEVNULL)
        with open(log, "wb") as f:
            subprocess.run([os.path.join(ROOT, "Release", "Kaleidoscope.exe"), "-e", wav, "-c", preset, "-g", args.size,
                            "-p", str(args.fps), "-d", mp4, "-l"], cwd=os.path.join(ROOT, "Release"), env=env,
                           stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.STDOUT, timeout=3600)
        said = io.open(log, encoding="utf-8", errors="replace").read()
        own = os.path.join(ROOT, "Release", "kaleidoscope.log")
        if "[sweep]" not in said and os.path.exists(own):
            said = io.open(own, encoding="utf-8", errors="replace").read()
            io.open(log, "w", encoding="utf-8").write(said)
    finally:
        os.unlink(path)
    if "Configuration '%s' not found" % preset in said:
        sys.exit("%s: the program did not take the preset, the film shows another one (see %s)" % (tag, log))
    rows = re.findall(r"^\[sweep\]\s+(\d+)/\d+\s+t=([\d.]+)s\s+(\S+)", said, re.M)
    io.open(os.path.join(OUT, tag + ".tsv"), "w", encoding="utf-8", newline="\n").write("".join(
        "%s\t%s\n" % (re.sub(r"\.\w+$", "", re.split(r"[\\/]+", r[2])[-1]), r[1]) for r in rows if r[0] != "0"))
    print(tag, len(rows) - 1, "scenes filmed")


def begins(tag):
    """A film's scenes and the seconds they begin at."""
    return [(l.split("\t")[0], float(l.split("\t")[1])) for l in io.open(os.path.join(OUT, tag + ".tsv"), encoding="utf-8")]


def frames(tag, at, count, w=W, h=H):
    """Grey frames of a film from a moment on."""
    import numpy as np
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-threads", "1", "-ss", "%.3f" % at, "-i",
                        os.path.join(OUT, tag + ".mp4"), "-frames:v", str(count), "-vf", "scale=%d:%d:flags=area" % (w, h),
                        "-f", "rawvideo", "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE, stdin=subprocess.DEVNULL)
    f = np.frombuffer(r.stdout, np.uint8)
    return f[:len(f) // (w * h) * w * h].reshape(-1, h, w)


class PhotoFinder:
    """Finds the photo in a frame."""

    def __init__(self, photo):
        import cv2
        import numpy as np
        self.cv, self.np = cv2, np
        cv2.setNumThreads(1)
        self.photo = cv2.imdecode(np.fromfile(photo, np.uint8), cv2.IMREAD_GRAYSCALE)
        # how many of the photo's heights the screen shows; 16/9: stretched over the frame
        self.sizes = [(k, 1.0) for k in (0.35, 0.42, 0.5, 0.6, 0.7, 0.78, 0.85, 0.92, 1.0, 1.1, 1.25, 1.45, 1.7, 2.0)]
        self.sizes += [(k, 16 / 9.0) for k in (0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.12, 1.3, 1.6, 2.0)]
        self.small = {k: self.local(self.mosaic(int(round(90 / k[0])), k[1]), 5.0) for k in self.sizes}
        self.large = {k: self.mosaic(int(round(H / k[0])), k[1]) for k in self.sizes}

    def local(self, g, s):
        """The local contrast: light and gain taken out."""
        blur = self.cv.GaussianBlur
        g = g.astype(self.np.float32)
        d = g - blur(g, (0, 0), s)
        return d / (self.np.sqrt(blur(d * d, (0, 0), s)) + 2.0)

    def mosaic(self, h, stretch):
        """The photo, mirrored at its edges."""
        np = self.np
        a = self.cv.resize(self.photo, (int(round(h * stretch)), h), interpolation=self.cv.INTER_AREA)
        r = np.hstack([a[:, ::-1], a, a[:, ::-1]])
        return np.vstack([r[::-1], r, r[::-1]])

    def agree(self, a, b, t=20):
        """The share of the fields in which two pictures show the same."""
        np = self.np
        a, b, n = self.local(a, 6.0), self.local(b, 6.0), 0
        for y in range(H // t):
            for x in range(W // t):
                u = a[y * t:(y + 1) * t, x * t:(x + 1) * t].ravel()
                v = b[y * t:(y + 1) * t, x * t:(x + 1) * t].ravel()
                u, v = u - u.mean(), v - v.mean()
                n += (u @ v) / (np.sqrt((u @ u) * (v @ v)) + 20.0) > 0.5
        return n / float((H // t) * (W // t))

    def share(self, g):
        """(the share of the frame that is the photo, how it is looked at)."""
        cv, np = self.cv, self.np
        if g.std() < 2.0:
            return 0.0, (1.0, 1.0)
        s = self.local(cv.resize(g, (160, 90), interpolation=cv.INTER_AREA), 5.0)
        places = []
        for k in self.sizes:
            m = self.small[k]
            for x, y, w, h in ((0, 0, 160, 90), (0, 0, 80, 45), (80, 0, 80, 45), (0, 45, 80, 45), (80, 45, 80, 45), (40, 22, 80, 45)):
                if m.shape[0] >= h + 2 and m.shape[1] >= w + 2:
                    _, v, _, q = cv.minMaxLoc(cv.matchTemplate(m, s[y:y + h, x:x + w], cv.TM_CCOEFF_NORMED))
                    places.append((v * (1.25 if w == 160 else 1.0), k, q[0] - x, q[1] - y))
        places.sort(reverse=True)
        best = (0.0, (1.0, 1.0))
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        for _, k, x, y in places[:3]:
            at = np.float32([[1, 0, 2 * x], [0, 1, 2 * y]])
            seen = cv.warpAffine(self.large[k], at, (W, H), flags=cv.INTER_LINEAR | cv.WARP_INVERSE_MAP, borderMode=cv.BORDER_REFLECT)

            def even(q):
                return np.clip(self.local(q, 12.0) * 45 + 128, 0, 255).astype(np.uint8)

            dis = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
            dis.setVariationalRefinementAlpha(40.0)
            fl = cv.GaussianBlur(dis.calc(even(g), even(seen), None), (0, 0), 14)
            bent = cv.remap(seen, xx + fl[..., 0], yy + fl[..., 1], cv.INTER_LINEAR, borderMode=cv.BORDER_REFLECT)
            best = max(best, (max(self.agree(g, seen), self.agree(g, bent)), k))
        return best


def flow(cv2, np, f):
    """The mean optical flow from frame to frame (share of the height) and the mean change of the picture."""
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_FAST)
    g = [np.clip((a.astype(np.float32) - a.mean()) / (a.std() + 4) * 45 + 110, 0, 255).astype(np.uint8) for a in f]
    fl, di = [], []
    for a, b in zip(g[:-1], g[1:]):
        v = dis.calc(a, b, None)
        fl.append(np.hypot(v[..., 0], v[..., 1]).mean() / H)
        di.append(np.abs(a.astype(np.int16) - b).mean() / 45)
    return np.array(fl), np.array(di)


def measure(tag, args):
    """Share and speed of every scene of a film: TAG.look."""
    import numpy as np
    finder, rows = PhotoFinder(args.photo), begins(tag)
    secs = rows[1][1] - rows[0][1] if len(rows) > 1 else float(args.secs)

    def one(row):
        name, t = row
        f = frames(tag, t + 2.6, int((secs - 3.0) * args.fps))
        if len(f) < 5:
            return name, 0.0, 1.0, 1.0, 0.0, 0.0
        share, k = finder.share(f[min(int(3.9 * args.fps), len(f) - 1)])
        fl, di = flow(finder.cv, np, f)
        return name, share, k[0], k[1], fl.mean() * args.fps * 100, di.mean() * args.fps

    with ThreadPoolExecutor(3) as pool:
        out = list(pool.map(one, rows))
    io.open(os.path.join(OUT, tag + ".look"), "w", encoding="utf-8", newline="\n").write(
        "".join("%s\t%.2f\t%.2f\t%.2f\t%.2f\t%.3f\n" % r for r in out))
    a = np.array([r[1:] for r in out])
    print("%s: %d scenes; the photo on over 60 %% of the frame: %d, 30 %%: %d; speed (%%/s) at 10/25/50/75/90 of 100: %s"
          % (tag, len(out), (a[:, 0] > 0.6).sum(), (a[:, 0] >= args.least).sum(), np.percentile(a[:, 3], [10, 25, 50, 75, 90]).round(1)))


def tables(tags, args):
    """Engine/photo_worlds.tsv and Engine/pace.tsv from the films' numbers."""
    look = {}
    for tag in tags:
        for l in io.open(os.path.join(OUT, tag + ".look"), encoding="utf-8"):
            c = l.rstrip("\n").split("\t")
            look[c[0]] = [float(x) for x in c[1:]]
    worlds, pace, own = [], [], set()
    quiet = set()  # the scenes that wear the world as the skin of their things keep their mark (the fifth column)
    for l in io.open(os.path.join(ROOT, "Engine", "photo_worlds.tsv"), encoding="utf-8"):
        c = l.rstrip("\n").split("\t")
        if len(c) > 4 and c[4].strip() == "1":
            quiet.add(c[0])
    eye = {}  # picked by eye: the photo stands behind something, in tiles or in other colours
    for l in io.open(os.path.join(ROOT, "Tools", "photo_worlds_by_eye.tsv"), encoding="utf-8"):
        if l.strip() and l[0] != "#":
            c = l.split()
            eye[c[0]] = [float(x) for x in c[1:]]
    keep = {n[1:] for n in eye if n[0] == "-"}  # mirrors of their own: a world behind them would be one too many
    eye = {n: v for n, v in eye.items() if n[0] != "-"}
    for name, (share, shown, stretch, speed, change) in sorted(look.items()):
        path = os.path.join(ROOT, "Scene2D", name + ".frag")
        if not os.path.exists(path):
            continue
        src = io.open(path, encoding="utf-8", errors="replace").read()
        lab = re.search(r"\blabActs\s*\(|\bchain\s*\(", src)
        if name in eye and share < args.least:
            # a scale found in a trace of the photo is a guess: kept near one
            if share < 0.1:
                shown = min(max(shown, 0.5), 1.0) if shown > 0 else 0.7
            stretch = stretch if share >= 0.06 else 1.0
        size = eye.get(name, [])
        if len(size) > 1:
            shown, stretch = size[0], 2.0 * size[1]
        if name in eye or share >= args.least and name not in keep and not lab and not re.search(r"\bmirrorWay\s*\(", src):
            worlds.append("%s\t%.2f\t%d\t%d\n" % (name, shown, stretch > 1.5, size[2] if len(size) > 2 else "texPhotoB0" in src))
            own.add(name)
        if lab:
            continue  # a lab walks through its worlds at its own pace
        # toward five hundredths of the height a second; what flickers already is not driven on
        k = min(max((5.0 / max(speed, 0.05)) ** 0.7, 0.8), 4.0)
        if speed > 40.0:  # a tunnel that races: loud music would drive it to a flicker
            k = max(0.8 * (40.0 / speed) ** 0.6, 0.4)
        if k > 1.0:
            k = max(min(k, 1.6 / max(change, 0.01)), 1.0)
        if name in own and share >= 0.3:  # small things on a photo at rest: the mean is low, they are not; and its world moves by itself
            k = min(k, 1.6)
        if abs(k - 1.0) > 0.07:
            pace.append("Scene2D/%s\t%.2f\n" % (name, k))
    for name, size in eye.items():
        path = os.path.join(ROOT, "Scene3D", name + ".frag")
        if name not in own and len(size) == 2 and os.path.exists(path):
            src = io.open(path, encoding="utf-8", errors="replace").read()
            worlds.append("%s\t%.2f\t%d\t%d\n" % (name, size[0], size[1], "texPhotoB0" in src))
            own.add(name)
    print("picked by eye but not found:", sorted(set(eye) - own))
    worlds = sorted(l.rstrip("\n") + "\t1\n" if l.split("\t")[0] in quiet else l for l in worlds)
    io.open(os.path.join(ROOT, "Engine", "photo_worlds.tsv"), "w", encoding="utf-8", newline="\n").write(
        "# The scenes that show the photo for the most part as it is: they get one of its worlds instead\n"
        "# (Source/LiveChamber.h, Engine/PhotoWorlds.frag).  Written by Tools/scene_look.py from their pictures and from\n"
        "# Tools/photo_worlds_by_eye.tsv.\n"
        "# scene, how many of the photo's heights the screen shows, 1: stretched over the frame, 1: reads the second photo too, 2: a world only there, 1: worn as the\n"
        "# skin of things: no drum makes it swell or twist\n"
        + "".join(worlds))
    io.open(os.path.join(ROOT, "Engine", "pace.tsv"), "w", encoding="utf-8", newline="\n").write(
        "# How fast the music's clock runs for a 2D scene (EffectShader::setUniforms(), placeprobe::tempo()): one that hardly\n"
        "# moved runs faster, one that rushed a little slower.  Written by Tools/scene_look.py from the flow in its picture.\n"
        "# scene, factor\n" + "".join(pace))
    print("%d scenes look at one of the photo's worlds, %d have a pace of their own" % (len(worlds), len(pace)))


def kicks(tag, args):
    """How much faster the picture moves in the fifth of a second after a kick than in the fifth before it."""
    import cv2
    import numpy as np
    cv2.setNumThreads(1)
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-i", args.music, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"],
                       stdout=subprocess.PIPE, stdin=subprocess.DEVNULL)
    x = np.frombuffer(r.stdout, np.int16).astype(np.float32)
    spec = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, 512)[::80] * np.hanning(512), axis=1))
    low = np.log1p(spec[:, 2:8].sum(1) / 1e4)
    rise = np.maximum(low[3:] - low[:-3], 0)
    at = [i for i in range(20, len(rise) - 40) if rise[i] == rise[i - 15:i + 16].max() and rise[i] > 0.45 * np.percentile(rise, 98)]
    beats, length = np.array(at) * 0.01 + 0.03, len(x) / 8000.0

    def one(row):
        name, t = row
        f = frames(tag, t + 2.0, int((args.secs - 2.3) * args.fps))
        if len(f) < 20:
            return name, 0.0, 0.0
        v = flow(cv2, np, f)[0] * args.fps * 100
        when = t + 2.0 + (np.arange(len(v)) + 1) / args.fps
        after, before = [], []
        for b in np.concatenate([beats + k * length for k in range(int(when[-1] // length) + 1)]):
            p, q = (when > b + 0.02) & (when < b + 0.22), (when > b - 0.18) & (when < b)
            if p.sum() > 3 and q.sum() > 3:
                after.append(v[p].mean())
                before.append(v[q].mean())
        return name, v.mean(), (np.mean(after) - np.mean(before)) / (v.mean() + 0.05) if after else 0.0

    with ThreadPoolExecutor(3) as pool:
        out = sorted(pool.map(one, begins(tag)), key=lambda o: -o[2])
    for o in out:
        print("  %-36s speed %5.1f %%/s  faster after a kick by %5.2f" % o)
    print("%s: median speed %.1f %%/s, faster by %.2f; over 0.3 in %d of %d"
          % (tag, np.median([o[1] for o in out]), np.median([o[2] for o in out]), sum(o[2] > 0.3 for o in out), len(out)))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--film", metavar="TAG")
    ap.add_argument("--measure", metavar="TAG")
    ap.add_argument("--kicks", metavar="TAG")
    ap.add_argument("--tables", metavar="TAG", nargs="+")
    ap.add_argument("--names", help="only these scenes, separated by commas")
    ap.add_argument("--part", default="0/1", help="film the scenes K, K+N, ... of N parts")
    ap.add_argument("--secs", type=int, default=8)
    ap.add_argument("--fps", type=int, default=10)
    ap.add_argument("--size", default="480x270")
    ap.add_argument("--music", default=os.path.join(ROOT, "Release", "scene_look", "music.wav"))
    ap.add_argument("--photo", default=os.path.join(ROOT, "Images", "treibholzhaufen-orange-amethyst.jpg"))
    ap.add_argument("--show", action="store_true", help="as in the show: with the photo's worlds and the music's clock")
    ap.add_argument("--least", type=float, default=0.15, help="from this share on a scene gets a world")
    args = ap.parse_args()
    if args.film:
        film(args.film, args)
    if args.measure:
        measure(args.measure, args)
    if args.kicks:
        kicks(args.kicks, args)
    if args.tables:
        tables(args.tables, args)
    if not (args.film or args.measure or args.kicks or args.tables):
        ap.print_help()
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
